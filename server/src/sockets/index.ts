import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket, Namespace } from 'socket.io';
import jwt from 'jsonwebtoken';
import {
  WS_EVENTS,
  LiveQuestionPayload,
  PresentationStateSyncPayload,
  QuestionChangedPayload,
  QuestionType,
  QuizTimerState,
  SessionStatus,
} from '@pulsevote/shared';
import { ENV, getAllowedOrigins } from '../config/env.js';
import { prisma } from '../models/prisma.js';
import { hashParticipantToken, isValidStatusTransition } from '../utils/sessionUtils.js';
import {
  goToQuestionPayloadSchema,
  presenterControlPayloadSchema,
  qnaModeratePayloadSchema,
  qnaUpvotePayloadSchema,
  responseSubmitPayloadSchema,
  setLeaderboardVisibilityPayloadSchema,
  setResultsVisibilityPayloadSchema,
} from '../validation/socketEvents.js';
import {
  getParticipantQuestionStatus,
  getQuestionResponseSummary,
  isQuizQuestion,
  parseQuestionSettings,
  ResponseValidationError,
  submitQuestionResponse,
  SubmitResponseResult,
} from '../services/responseService.js';
import {
  getSessionLeaderboard,
  moderateQnaQuestion,
  QnaModerationResult,
  QnaUpvoteResult,
  updateLeaderboardVisibility,
  updateSessionVisibility,
  upvoteQnaQuestion,
} from '../services/analyticsService.js';

export interface SocketManagerStats {
  activeSockets: number;
  activeSessions: number;
}

interface SessionConnectionState {
  presenterSockets: Set<string>;
  participantSockets: Map<string, Set<string>>;
}

interface SocketRateBucket {
  count: number;
  resetAt: number;
}

function getSessionRoom(sessionId: string): string {
  return `session:${sessionId}`;
}

export class SocketManager {
  private static instance: SocketManager;
  private io: SocketIOServer | null = null;
  private liveNs: Namespace | null = null;
  private activeSocketsCount = 0;
  private sessionConnections = new Map<string, SessionConnectionState>();
  private socketRateLimits = new Map<string, SocketRateBucket>();
  private sessionTimers = new Map<string, NodeJS.Timeout>();

  private constructor() {}

  public static getInstance(): SocketManager {
    if (!SocketManager.instance) {
      SocketManager.instance = new SocketManager();
    }
    return SocketManager.instance;
  }

  public init(httpServer: HttpServer, clientUrl: string): SocketIOServer {
    this.sessionConnections.clear();
    this.socketRateLimits.clear();
    for (const timer of this.sessionTimers.values()) {
      clearTimeout(timer);
    }
    this.sessionTimers.clear();
    this.activeSocketsCount = 0;

    this.io = new SocketIOServer(httpServer, {
      cors: {
        origin: getAllowedOrigins(clientUrl),
        methods: ['GET', 'POST'],
        credentials: true,
      },
      pingTimeout: 30000,
      pingInterval: 25000,
      maxHttpBufferSize: 16 * 1024, // 16 KB payload limit
    });

    this.setupRootListeners();
    this.setupLiveNamespace();
    return this.io;
  }

  private setupRootListeners(): void {
    if (!this.io) return;

    this.io.on('connection', (socket: Socket) => {
      this.activeSocketsCount++;

      // Heartbeat ping-pong
      socket.on(WS_EVENTS.PING, () => {
        socket.emit(WS_EVENTS.PONG, {
          timestamp: new Date().toISOString(),
          clientId: socket.id,
        });
      });

      socket.on('disconnect', () => {
        this.activeSocketsCount = Math.max(0, this.activeSocketsCount - 1);
      });
    });
  }

  private setupLiveNamespace(): void {
    if (!this.io) return;

    this.liveNs = this.io.of('/live');

    // Authentication & Session Membership Verification Middleware
    this.liveNs.use(async (socket, next) => {
      try {
        const auth = socket.handshake.auth || {};
        const role = auth.role;

        if (role === 'PRESENTER') {
          const token = typeof auth.token === 'string' ? auth.token : '';
          const sessionId = typeof auth.sessionId === 'string' ? auth.sessionId : '';
          const sessionCode =
            typeof auth.sessionCode === 'string' ? auth.sessionCode.trim().toUpperCase() : '';

          if (!token || (!sessionId && !sessionCode)) {
            return next(new Error('Unauthorized: Missing presenter credentials or session identifier.'));
          }

          let decoded: { userId: string; email: string };
          try {
            decoded = jwt.verify(token, ENV.JWT_SECRET) as { userId: string; email: string };
          } catch {
            return next(new Error('Unauthorized: Invalid or expired authentication token.'));
          }

          const user = await prisma.user.findUnique({
            where: { id: decoded.userId },
            select: { id: true, name: true, email: true },
          });

          if (!user) {
            return next(new Error('Unauthorized: Presenter account not found.'));
          }

          const session = await prisma.liveSession.findFirst({
            where: sessionId ? { id: sessionId } : { sessionCode },
            include: {
              presentation: { select: { id: true, title: true, ownerId: true } },
            },
          });

          if (!session) {
            return next(new Error('Unauthorized: Live session not found.'));
          }

          if (session.presenterId !== user.id || session.presentation.ownerId !== user.id) {
            return next(new Error('Forbidden: You do not own this live session.'));
          }

          if (session.status === 'ENDED') {
            return next(new Error('SessionEnded: Cannot connect to an ended session.'));
          }

          socket.data = {
            role: 'PRESENTER',
            userId: user.id,
            userName: user.name,
            sessionId: session.id,
            sessionCode: session.sessionCode,
            presentationId: session.presentationId,
          };

          return next();
        }

        if (role === 'PARTICIPANT') {
          const participantToken =
            typeof auth.participantToken === 'string' ? auth.participantToken : '';
          const sessionCode =
            typeof auth.sessionCode === 'string' ? auth.sessionCode.trim().toUpperCase() : '';
          const sessionId = typeof auth.sessionId === 'string' ? auth.sessionId : '';

          if (!participantToken || (!sessionCode && !sessionId)) {
            return next(new Error('Unauthorized: Missing participant token or session code.'));
          }

          const session = await prisma.liveSession.findFirst({
            where: sessionId ? { id: sessionId } : { sessionCode },
            include: {
              presentation: { select: { id: true, title: true } },
            },
          });

          if (!session) {
            return next(new Error('Unauthorized: Live session not found.'));
          }

          if (session.status === 'ENDED') {
            return next(new Error('SessionEnded: This live session has ended.'));
          }

          const tokenHash = hashParticipantToken(participantToken);
          const participant = await prisma.sessionParticipant.findFirst({
            where: {
              sessionId: session.id,
              participantTokenHash: tokenHash,
            },
            select: { id: true, displayName: true },
          });

          if (!participant) {
            return next(new Error('Unauthorized: Invalid participant identity for this session.'));
          }

          await prisma.sessionParticipant.update({
            where: { id: participant.id },
            data: { lastSeenAt: new Date() },
          });

          socket.data = {
            role: 'PARTICIPANT',
            participantId: participant.id,
            displayName: participant.displayName,
            sessionId: session.id,
            sessionCode: session.sessionCode,
            presentationId: session.presentationId,
          };

          return next();
        }

        return next(new Error('Unauthorized: Invalid connection role.'));
      } catch (err) {
        console.error('[Socket Auth Error]:', err instanceof Error ? err.message : 'Unknown error');
        return next(new Error('Unauthorized: Authentication verification failed.'));
      }
    });

    this.liveNs.on('connection', (socket: Socket) => {
      this.activeSocketsCount++;
      const { sessionId, role } = socket.data;
      const roomName = getSessionRoom(sessionId);

      // Join room synchronously (default adapter) so room broadcasts and event listeners are ready immediately
      void socket.join(roomName);
      const tracker = this.getOrCreateTracker(sessionId);

      if (role === 'PRESENTER') {
        const wasConnected = tracker.presenterSockets.size > 0;
        tracker.presenterSockets.add(socket.id);
        if (!wasConnected) {
          this.liveNs?.to(roomName).emit(WS_EVENTS.PRESENTER_CONNECTED, {
            sessionId,
            presenterId: socket.data.userId,
            presenterName: socket.data.userName,
            timestamp: new Date().toISOString(),
          });
        }
      } else if (role === 'PARTICIPANT') {
        const participantId = socket.data.participantId as string;
        let socketsForParticipant = tracker.participantSockets.get(participantId);
        const isFirstSocket = !socketsForParticipant || socketsForParticipant.size === 0;
        if (!socketsForParticipant) {
          socketsForParticipant = new Set<string>();
          tracker.participantSockets.set(participantId, socketsForParticipant);
        }
        socketsForParticipant.add(socket.id);

        if (isFirstSocket) {
          const connectedCount = tracker.participantSockets.size;
          this.liveNs?.to(roomName).emit(WS_EVENTS.PARTICIPANT_CONNECTED, {
            sessionId,
            participantId,
            displayName: socket.data.displayName,
            connectedParticipants: connectedCount,
            timestamp: new Date().toISOString(),
          });
          this.liveNs?.to(roomName).emit(WS_EVENTS.PARTICIPANT_COUNT_UPDATED, {
            sessionId,
            connectedParticipants: connectedCount,
            timestamp: new Date().toISOString(),
          });
        }
      }

      // Heartbeat ping-pong
      socket.on(WS_EVENTS.PING, async () => {
        if (!this.checkSocketRateLimit(socket)) return;
        if (socket.data.role === 'PARTICIPANT' && socket.data.participantId) {
          prisma.sessionParticipant
            .update({
              where: { id: socket.data.participantId },
              data: { lastSeenAt: new Date() },
            })
            .catch(() => {});
        }
        socket.emit(WS_EVENTS.PONG, {
          timestamp: new Date().toISOString(),
          clientId: socket.id,
        });
      });

      // Explicit state sync request (e.g. after client reconnect)
      socket.on(WS_EVENTS.REQUEST_STATE_SYNC, async () => {
        if (!this.checkSocketRateLimit(socket)) return;
        const syncPayload = await this.buildStateSyncPayload(sessionId);
        if (syncPayload) {
          socket.emit(WS_EVENTS.PRESENTATION_STATE_SYNC, syncPayload);
          if (
            role === 'PARTICIPANT' &&
            socket.data.participantId &&
            syncPayload.currentQuestion
          ) {
            try {
              const pStatus = await getParticipantQuestionStatus(
                sessionId,
                syncPayload.currentQuestion.id,
                socket.data.participantId
              );
              socket.emit(WS_EVENTS.QUESTION_RESPONSE_STATUS, pStatus);
            } catch {
              // ignore
            }
          }
          if (
            syncPayload.currentQuestion &&
            (role === 'PRESENTER' || syncPayload.resultsVisible)
          ) {
            try {
              const summary = await getQuestionResponseSummary(
                sessionId,
                syncPayload.currentQuestion.id,
                syncPayload.connectedParticipants,
                {
                  includeHidden: role === 'PRESENTER',
                  participantId: role === 'PARTICIPANT' ? socket.data.participantId : undefined,
                }
              );
              socket.emit(WS_EVENTS.RESULTS_UPDATED, {
                sessionId,
                questionId: syncPayload.currentQuestion.id,
                questionType: syncPayload.currentQuestion.type,
                summary,
                sequence: summary.sequence ?? 1,
                timestamp: new Date().toISOString(),
              });
            } catch {
              // ignore
            }
          }
        }
      });

      // Presenter-only lifecycle events
      socket.on(WS_EVENTS.START_PRESENTATION, async (rawPayload: unknown) => {
        if (!this.checkSocketRateLimit(socket)) return;
        if (!this.ensurePresenterControl(socket, rawPayload)) return;
        await this.handleStatusTransition(socket, sessionId, 'ACTIVE', WS_EVENTS.SESSION_STARTED);
      });

      socket.on(WS_EVENTS.PAUSE_SESSION, async (rawPayload: unknown) => {
        if (!this.checkSocketRateLimit(socket)) return;
        if (!this.ensurePresenterControl(socket, rawPayload)) return;
        await this.handleStatusTransition(socket, sessionId, 'PAUSED', WS_EVENTS.SESSION_PAUSED);
      });

      socket.on(WS_EVENTS.RESUME_SESSION, async (rawPayload: unknown) => {
        if (!this.checkSocketRateLimit(socket)) return;
        if (!this.ensurePresenterControl(socket, rawPayload)) return;
        await this.handleStatusTransition(socket, sessionId, 'ACTIVE', WS_EVENTS.SESSION_RESUMED);
      });

      socket.on(WS_EVENTS.END_SESSION, async (rawPayload: unknown) => {
        if (!this.checkSocketRateLimit(socket)) return;
        if (!this.ensurePresenterControl(socket, rawPayload)) return;
        await this.handleStatusTransition(socket, sessionId, 'ENDED', WS_EVENTS.SESSION_ENDED);
      });

      // Presenter-only question navigation events
      socket.on(WS_EVENTS.NEXT_QUESTION, async (rawPayload: unknown) => {
        if (!this.checkSocketRateLimit(socket)) return;
        if (!this.ensurePresenterControl(socket, rawPayload)) return;
        await this.handleStepQuestion(socket, sessionId, 1);
      });

      socket.on(WS_EVENTS.PREVIOUS_QUESTION, async (rawPayload: unknown) => {
        if (!this.checkSocketRateLimit(socket)) return;
        if (!this.ensurePresenterControl(socket, rawPayload)) return;
        await this.handleStepQuestion(socket, sessionId, -1);
      });

      socket.on(WS_EVENTS.GO_TO_QUESTION, async (rawPayload: unknown) => {
        if (!this.checkSocketRateLimit(socket)) return;
        if (socket.data.role !== 'PRESENTER') {
          this.emitSocketError(socket, 'Forbidden: Only presenters can change questions.');
          return;
        }
        const parsed = goToQuestionPayloadSchema.safeParse(rawPayload);
        if (!parsed.success) {
          this.emitSocketError(socket, parsed.error.errors[0]?.message || 'Invalid payload.');
          return;
        }
        if (parsed.data.sessionId && parsed.data.sessionId !== sessionId) {
          this.emitSocketError(socket, 'Forbidden: Session ID mismatch.');
          return;
        }
        await this.handleSetQuestionIndex(socket, sessionId, parsed.data.questionIndex);
      });

      // Response Collection & Live Voting (v0.5)
      socket.on(WS_EVENTS.RESPONSE_SUBMIT, async (rawPayload: unknown) => {
        if (!this.checkSocketRateLimit(socket)) return;
        if (socket.data.role !== 'PARTICIPANT' || !socket.data.participantId) {
          socket.emit(WS_EVENTS.RESPONSE_ERROR, {
            error: 'Only participants can submit responses.',
            timestamp: new Date().toISOString(),
          });
          return;
        }

        const parsed = responseSubmitPayloadSchema.safeParse(rawPayload);
        if (!parsed.success) {
          socket.emit(WS_EVENTS.RESPONSE_ERROR, {
            error: parsed.error.errors[0]?.message || 'Invalid response payload.',
            timestamp: new Date().toISOString(),
          });
          return;
        }

        try {
          const connectedParticipants = this.getConnectedParticipantCount(sessionId);
          const result = await submitQuestionResponse({
            sessionId,
            participantId: socket.data.participantId as string,
            payload: parsed.data,
            connectedParticipants,
          });

          socket.emit(WS_EVENTS.RESPONSE_ACK, {
            success: true,
            responseId: result.responseId,
            sessionId,
            questionId: result.questionId,
            timestamp: new Date().toISOString(),
            message: 'Response submitted successfully.',
            participantStatus: result.participantStatus,
            quizFeedback: result.quizFeedback ?? null,
          });

          if (result.quizFeedback) {
            const pSockets = this.sessionConnections
              .get(sessionId)
              ?.participantSockets.get(socket.data.participantId as string);
            const feedbackPayload = {
              sessionId,
              ...result.quizFeedback,
              timestamp: new Date().toISOString(),
            };
            if (pSockets) {
              for (const sid of pSockets) {
                this.liveNs?.to(sid).emit(WS_EVENTS.QUIZ_ANSWER_RESULT, feedbackPayload);
              }
            }
          }

          await this.broadcastResponseResult(result, socket.data.participantId as string);
        } catch (err) {
          if (err instanceof ResponseValidationError) {
            socket.emit(WS_EVENTS.RESPONSE_ERROR, {
              error: err.message,
              timestamp: new Date().toISOString(),
            });
            return;
          }
          console.error('[Socket Response Error]:', err);
          socket.emit(WS_EVENTS.RESPONSE_ERROR, {
            error: 'Failed to submit response.',
            timestamp: new Date().toISOString(),
          });
        }
      });

      // v0.6 Q&A Upvote (Participant)
      socket.on(WS_EVENTS.QNA_UPVOTE, async (rawPayload: unknown) => {
        if (!this.checkSocketRateLimit(socket)) return;
        if (socket.data.role !== 'PARTICIPANT' || !socket.data.participantId) {
          this.emitSocketError(socket, 'Only participants can upvote Q&A questions.');
          return;
        }
        const parsed = qnaUpvotePayloadSchema.safeParse(rawPayload);
        if (!parsed.success) {
          this.emitSocketError(socket, parsed.error.errors[0]?.message || 'Invalid upvote payload.');
          return;
        }
        try {
          const result = await upvoteQnaQuestion({
            sessionId,
            responseId: parsed.data.responseId,
            participantId: socket.data.participantId as string,
          });
          this.broadcastQnaUpvote(result);
        } catch (err) {
          if (err instanceof ResponseValidationError) {
            this.emitSocketError(socket, err.message);
            return;
          }
          this.emitSocketError(socket, 'Failed to upvote Q&A question.');
        }
      });

      // v0.6 Q&A Moderation (Presenter)
      socket.on(WS_EVENTS.QNA_MODERATE, async (rawPayload: unknown) => {
        if (!this.checkSocketRateLimit(socket)) return;
        if (socket.data.role !== 'PRESENTER' || !socket.data.userId) {
          this.emitSocketError(socket, 'Forbidden: Only presenters can moderate Q&A.');
          return;
        }
        const parsed = qnaModeratePayloadSchema.safeParse(rawPayload);
        if (!parsed.success) {
          this.emitSocketError(socket, parsed.error.errors[0]?.message || 'Invalid moderation payload.');
          return;
        }
        try {
          const result = await moderateQnaQuestion({
            sessionId,
            responseId: parsed.data.responseId,
            presenterId: socket.data.userId as string,
            isAnswered: parsed.data.isAnswered,
            isHidden: parsed.data.isHidden,
          });
          this.broadcastQnaStatus(result);
        } catch (err) {
          if (err instanceof ResponseValidationError) {
            this.emitSocketError(socket, err.message);
            return;
          }
          this.emitSocketError(socket, 'Failed to moderate Q&A question.');
        }
      });

      // v0.6 Presenter Result Visibility Control
      socket.on(WS_EVENTS.SET_RESULTS_VISIBILITY, async (rawPayload: unknown) => {
        if (!this.checkSocketRateLimit(socket)) return;
        if (socket.data.role !== 'PRESENTER' || !socket.data.userId) {
          this.emitSocketError(socket, 'Forbidden: Only presenters can control result visibility.');
          return;
        }
        const parsed = setResultsVisibilityPayloadSchema.safeParse(rawPayload);
        if (!parsed.success) {
          this.emitSocketError(socket, parsed.error.errors[0]?.message || 'Invalid visibility payload.');
          return;
        }
        try {
          const updated = await updateSessionVisibility({
            sessionId,
            presenterId: socket.data.userId as string,
            resultsVisible: parsed.data.resultsVisible,
            revealAfterVote: parsed.data.revealAfterVote,
          });
          this.broadcastResultsVisibility(sessionId, updated);
        } catch (err) {
          if (err instanceof ResponseValidationError) {
            this.emitSocketError(socket, err.message);
            return;
          }
          this.emitSocketError(socket, 'Failed to update result visibility.');
        }
      });

      // v0.8 Presenter Leaderboard Visibility Control
      socket.on(WS_EVENTS.SET_LEADERBOARD_VISIBILITY, async (rawPayload: unknown) => {
        if (!this.checkSocketRateLimit(socket)) return;
        if (socket.data.role !== 'PRESENTER' || !socket.data.userId) {
          this.emitSocketError(socket, 'Forbidden: Only presenters can control leaderboard visibility.');
          return;
        }
        const parsed = setLeaderboardVisibilityPayloadSchema.safeParse(rawPayload);
        if (!parsed.success) {
          this.emitSocketError(
            socket,
            parsed.error.errors[0]?.message || 'Invalid leaderboard visibility payload.'
          );
          return;
        }
        try {
          const updated = await updateLeaderboardVisibility({
            sessionId,
            presenterId: socket.data.userId as string,
            leaderboardVisible: parsed.data.leaderboardVisible,
          });
          await this.broadcastLeaderboardVisibility(sessionId, updated.leaderboardVisible);
        } catch (err) {
          if (err instanceof ResponseValidationError) {
            this.emitSocketError(socket, err.message);
            return;
          }
          this.emitSocketError(socket, 'Failed to update leaderboard visibility.');
        }
      });

      // v0.8 Quiz Engine: Presenter Timer & Close Controls
      socket.on(WS_EVENTS.START_QUESTION_TIMER, async (rawPayload: unknown) => {
        if (!this.checkSocketRateLimit(socket)) return;
        if (!this.ensurePresenterControl(socket, rawPayload)) return;
        await this.startCurrentQuestionTimer(sessionId);
      });

      socket.on(WS_EVENTS.CLOSE_QUESTION, async (rawPayload: unknown) => {
        if (!this.checkSocketRateLimit(socket)) return;
        if (!this.ensurePresenterControl(socket, rawPayload)) return;
        await this.closeCurrentQuestion(sessionId, 'PRESENTER_CLOSED');
      });

      // Disconnect cleanup
      socket.on('disconnect', () => {
        this.activeSocketsCount = Math.max(0, this.activeSocketsCount - 1);
        this.socketRateLimits.delete(socket.id);

        const currentTracker = this.sessionConnections.get(sessionId);
        if (!currentTracker) return;

        if (role === 'PRESENTER') {
          currentTracker.presenterSockets.delete(socket.id);
          if (currentTracker.presenterSockets.size === 0) {
            this.liveNs?.to(roomName).emit(WS_EVENTS.PRESENTER_DISCONNECTED, {
              sessionId,
              presenterId: socket.data.userId,
              presenterName: socket.data.userName,
              timestamp: new Date().toISOString(),
            });
          }
        } else if (role === 'PARTICIPANT') {
          const participantId = socket.data.participantId as string;
          const set = currentTracker.participantSockets.get(participantId);
          if (set) {
            set.delete(socket.id);
            if (set.size === 0) {
              currentTracker.participantSockets.delete(participantId);
              const connectedCount = currentTracker.participantSockets.size;
              this.liveNs?.to(roomName).emit(WS_EVENTS.PARTICIPANT_DISCONNECTED, {
                sessionId,
                participantId,
                displayName: socket.data.displayName,
                connectedParticipants: connectedCount,
                timestamp: new Date().toISOString(),
              });
              this.liveNs?.to(roomName).emit(WS_EVENTS.PARTICIPANT_COUNT_UPDATED, {
                sessionId,
                connectedParticipants: connectedCount,
                timestamp: new Date().toISOString(),
              });
            }
          }
        }

        if (
          currentTracker.presenterSockets.size === 0 &&
          currentTracker.participantSockets.size === 0
        ) {
          this.sessionConnections.delete(sessionId);
        }
      });

      // Send authoritative initial state sync asynchronously after all listeners are bound
      void (async () => {
        try {
          const syncPayload = await this.buildStateSyncPayload(sessionId);
          if (syncPayload) {
            socket.emit(WS_EVENTS.PRESENTATION_STATE_SYNC, syncPayload);
            if (
              role === 'PARTICIPANT' &&
              socket.data.participantId &&
              syncPayload.currentQuestion
            ) {
              const pStatus = await getParticipantQuestionStatus(
                sessionId,
                syncPayload.currentQuestion.id,
                socket.data.participantId
              );
              socket.emit(WS_EVENTS.QUESTION_RESPONSE_STATUS, pStatus);
            }
            if (
              syncPayload.currentQuestion &&
              (role === 'PRESENTER' || syncPayload.resultsVisible)
            ) {
              const summary = await getQuestionResponseSummary(
                sessionId,
                syncPayload.currentQuestion.id,
                syncPayload.connectedParticipants,
                {
                  includeHidden: role === 'PRESENTER',
                  participantId: role === 'PARTICIPANT' ? socket.data.participantId : undefined,
                }
              );
              socket.emit(WS_EVENTS.RESULTS_UPDATED, {
                sessionId,
                questionId: syncPayload.currentQuestion.id,
                questionType: syncPayload.currentQuestion.type,
                summary,
                sequence: summary.sequence ?? 1,
                timestamp: new Date().toISOString(),
              });
            }
            if (role === 'PRESENTER' || syncPayload.leaderboardVisible) {
              const lb = await getSessionLeaderboard(sessionId);
              if (lb.entries.some((e) => e.totalScore > 0 || e.totalAnswered > 0)) {
                socket.emit(WS_EVENTS.LEADERBOARD_UPDATED, lb);
              }
            }
          }
        } catch (err) {
          console.error('[Socket Initial Sync Error]:', err instanceof Error ? err.message : 'Error');
        }
      })();
    });
  }

  private getOrCreateTracker(sessionId: string): SessionConnectionState {
    let tracker = this.sessionConnections.get(sessionId);
    if (!tracker) {
      tracker = {
        presenterSockets: new Set<string>(),
        participantSockets: new Map<string, Set<string>>(),
      };
      this.sessionConnections.set(sessionId, tracker);
    }
    return tracker;
  }

  private checkSocketRateLimit(socket: Socket): boolean {
    const now = Date.now();
    const bucket = this.socketRateLimits.get(socket.id);
    if (!bucket || now > bucket.resetAt) {
      this.socketRateLimits.set(socket.id, { count: 1, resetAt: now + 10_000 });
      return true;
    }
    if (bucket.count >= 40) {
      this.emitSocketError(socket, 'Rate limit exceeded. Slow down event requests.');
      return false;
    }
    bucket.count += 1;
    return true;
  }

  private ensurePresenterControl(socket: Socket, rawPayload: unknown): boolean {
    if (socket.data.role !== 'PRESENTER') {
      this.emitSocketError(socket, 'Forbidden: Only presenters can perform this action.');
      return false;
    }
    const parsed = presenterControlPayloadSchema.safeParse(rawPayload);
    if (!parsed.success) {
      this.emitSocketError(socket, 'Invalid event payload.');
      return false;
    }
    if (parsed.data?.sessionId && parsed.data.sessionId !== socket.data.sessionId) {
      this.emitSocketError(socket, 'Forbidden: Session ID mismatch.');
      return false;
    }
    return true;
  }

  private emitSocketError(socket: Socket, message: string): void {
    socket.emit(WS_EVENTS.EVENT_ERROR, {
      error: message,
      timestamp: new Date().toISOString(),
    });
  }

  private async handleStatusTransition(
    socket: Socket,
    sessionId: string,
    targetStatus: SessionStatus,
    eventName: string
  ): Promise<void> {
    const session = await prisma.liveSession.findUnique({
      where: { id: sessionId },
      select: { id: true, sessionCode: true, status: true, startedAt: true },
    });

    if (!session) {
      this.emitSocketError(socket, 'Session not found.');
      return;
    }

    if (!isValidStatusTransition(session.status, targetStatus)) {
      this.emitSocketError(
        socket,
        `Cannot transition session from ${session.status} to ${targetStatus}.`
      );
      return;
    }

    const updateData: { status: SessionStatus; startedAt?: Date; endedAt?: Date } = {
      status: targetStatus,
    };
    if (targetStatus === 'ACTIVE' && !session.startedAt) {
      updateData.startedAt = new Date();
    }
    if (targetStatus === 'ENDED') {
      updateData.endedAt = new Date();
    }

    const updated = await prisma.liveSession.update({
      where: { id: sessionId },
      data: updateData,
      select: { id: true, sessionCode: true, status: true },
    });

    if (targetStatus === 'PAUSED' || targetStatus === 'ENDED') {
      this.clearSessionTimer(sessionId);
    } else if (targetStatus === 'ACTIVE' && session.status === 'WAITING') {
      await this.startCurrentQuestionTimer(sessionId);
    }

    await this.broadcastSessionLifecycle(
      updated.id,
      eventName,
      updated.sessionCode,
      updated.status as SessionStatus
    );

    if (targetStatus === 'ENDED') {
      this.scheduleSessionCleanup(sessionId);
    }
  }

  public clearSessionTimer(sessionId: string): void {
    const existing = this.sessionTimers.get(sessionId);
    if (existing) {
      clearTimeout(existing);
      this.sessionTimers.delete(sessionId);
    }
  }

  public async startCurrentQuestionTimer(sessionId: string): Promise<void> {
    this.clearSessionTimer(sessionId);

    const session = await prisma.liveSession.findUnique({
      where: { id: sessionId },
      include: {
        presentation: {
          select: {
            questions: {
              orderBy: { position: 'asc' },
              include: {
                options: { select: { id: true, isCorrect: true } },
              },
            },
          },
        },
      },
    });

    if (!session || session.status === 'ENDED') return;
    const questions = session.presentation.questions;
    if (questions.length === 0) return;
    const idx = Math.min(Math.max(0, session.currentQuestionIndex), questions.length - 1);
    const activeQ = questions[idx];
    const settings = parseQuestionSettings(activeQ.settings);
    const timeLimit =
      typeof settings.timeLimitSeconds === 'number' && settings.timeLimitSeconds > 0
        ? Math.min(settings.timeLimitSeconds, 600)
        : null;

    const now = new Date();
    const closesAt = timeLimit ? new Date(now.getTime() + timeLimit * 1000) : null;

    await prisma.liveSession.update({
      where: { id: sessionId },
      data: {
        questionStartedAt: now,
        questionClosesAt: closesAt,
        questionClosed: false,
      },
    });

    const isQuiz = isQuizQuestion(activeQ.type as QuestionType, settings, activeQ.options);
    const timerState: QuizTimerState = {
      questionId: activeQ.id,
      isQuiz,
      timeLimitSeconds: timeLimit,
      startedAt: now.toISOString(),
      closesAt: closesAt ? closesAt.toISOString() : null,
      isClosed: false,
      remainingSeconds: timeLimit,
    };

    const roomName = getSessionRoom(sessionId);
    this.liveNs?.to(roomName).emit(WS_EVENTS.QUESTION_TIMER_STARTED, {
      sessionId,
      timer: timerState,
      timestamp: now.toISOString(),
    });

    if (timeLimit && closesAt) {
      const handle = setTimeout(() => {
        void this.closeCurrentQuestion(sessionId, 'TIMER_EXPIRED');
      }, timeLimit * 1000);
      this.sessionTimers.set(sessionId, handle);
    }
  }

  public async closeCurrentQuestion(
    sessionId: string,
    reason: 'TIMER_EXPIRED' | 'PRESENTER_CLOSED'
  ): Promise<void> {
    this.clearSessionTimer(sessionId);

    const session = await prisma.liveSession.findUnique({
      where: { id: sessionId },
      include: {
        presentation: {
          select: {
            questions: {
              orderBy: { position: 'asc' },
              include: {
                options: { select: { id: true, isCorrect: true } },
              },
            },
          },
        },
      },
    });

    if (!session || session.status === 'ENDED') return;
    const questions = session.presentation.questions;
    if (questions.length === 0) return;
    const idx = Math.min(Math.max(0, session.currentQuestionIndex), questions.length - 1);
    const activeQ = questions[idx];
    const settings = parseQuestionSettings(activeQ.settings);

    await prisma.liveSession.update({
      where: { id: sessionId },
      data: { questionClosed: true },
    });

    const isQuiz = isQuizQuestion(activeQ.type as QuestionType, settings, activeQ.options);
    const correctOptionIds = isQuiz
      ? activeQ.options.filter((o) => o.isCorrect).map((o) => o.id)
      : undefined;

    const roomName = getSessionRoom(sessionId);
    this.liveNs?.to(roomName).emit(WS_EVENTS.QUESTION_CLOSED, {
      sessionId,
      questionId: activeQ.id,
      reason,
      ...(correctOptionIds ? { correctOptionIds } : {}),
      timestamp: new Date().toISOString(),
    });

    const syncPayload = await this.buildStateSyncPayload(sessionId);
    if (syncPayload) {
      this.liveNs?.to(roomName).emit(WS_EVENTS.PRESENTATION_STATE_SYNC, syncPayload);
    }
    if (isQuiz) {
      await this.broadcastLeaderboard(sessionId);
    }
  }

  private async handleStepQuestion(
    socket: Socket,
    sessionId: string,
    delta: 1 | -1
  ): Promise<void> {
    const session = await prisma.liveSession.findUnique({
      where: { id: sessionId },
      select: { id: true, currentQuestionIndex: true, status: true, presentationId: true },
    });

    if (!session || session.status === 'ENDED') {
      this.emitSocketError(socket, 'Cannot change question on an ended session.');
      return;
    }

    const totalQuestions = await prisma.question.count({
      where: { presentationId: session.presentationId },
    });

    if (totalQuestions === 0) {
      this.emitSocketError(socket, 'This presentation has no questions.');
      return;
    }

    const targetIndex = session.currentQuestionIndex + delta;
    if (targetIndex < 0) {
      this.emitSocketError(socket, 'Already at the first question.');
      return;
    }
    if (targetIndex >= totalQuestions) {
      this.emitSocketError(socket, 'Already at the last question.');
      return;
    }

    await this.handleSetQuestionIndex(socket, sessionId, targetIndex);
  }

  private async handleSetQuestionIndex(
    socket: Socket,
    sessionId: string,
    targetIndex: number
  ): Promise<void> {
    const session = await prisma.liveSession.findUnique({
      where: { id: sessionId },
      select: { id: true, status: true, presentationId: true },
    });

    if (!session || session.status === 'ENDED') {
      this.emitSocketError(socket, 'Cannot change question on an ended session.');
      return;
    }

    const questions = await prisma.question.findMany({
      where: { presentationId: session.presentationId },
      orderBy: { position: 'asc' },
      include: {
        options: {
          orderBy: { orderIndex: 'asc' },
          select: { id: true, text: true, orderIndex: true },
        },
      },
    });

    if (questions.length === 0) {
      this.emitSocketError(socket, 'This presentation has no questions.');
      return;
    }

    if (targetIndex < 0 || targetIndex >= questions.length) {
      this.emitSocketError(
        socket,
        `Question index ${targetIndex} is out of bounds (0..${questions.length - 1}).`
      );
      return;
    }

    await prisma.liveSession.update({
      where: { id: sessionId },
      data: { currentQuestionIndex: targetIndex },
    });

    await this.startCurrentQuestionTimer(sessionId);

    const activeQ = questions[targetIndex];
    const formattedQuestion = this.formatLiveQuestion(activeQ);
    const roomName = getSessionRoom(sessionId);

    const syncPayload = await this.buildStateSyncPayload(sessionId);

    const changedPayload: QuestionChangedPayload = {
      sessionId,
      currentQuestionIndex: targetIndex,
      totalQuestions: questions.length,
      currentQuestion: formattedQuestion,
      timer: syncPayload?.timer ?? null,
      timestamp: new Date().toISOString(),
    };

    this.liveNs?.to(roomName).emit(WS_EVENTS.QUESTION_CHANGED, changedPayload);

    if (syncPayload) {
      this.liveNs?.to(roomName).emit(WS_EVENTS.PRESENTATION_STATE_SYNC, syncPayload);
    }
  }

  private formatLiveQuestion(q: {
    id: string;
    presentationId: string;
    type: string;
    questionText: string;
    position: number;
    settings: string;
    options: Array<{ id: string; text: string; orderIndex: number }>;
  }): LiveQuestionPayload {
    let parsedSettings: Record<string, unknown> = {};
    try {
      parsedSettings = JSON.parse(q.settings || '{}');
    } catch {
      parsedSettings = {};
    }

    return {
      id: q.id,
      presentationId: q.presentationId,
      type: q.type as LiveQuestionPayload['type'],
      questionText: q.questionText,
      position: q.position,
      settings: parsedSettings,
      options: q.options.map((opt) => ({
        id: opt.id,
        text: opt.text,
        orderIndex: opt.orderIndex,
      })),
    };
  }

  public async buildStateSyncPayload(
    sessionId: string
  ): Promise<PresentationStateSyncPayload | null> {
    const session = await prisma.liveSession.findUnique({
      where: { id: sessionId },
      include: {
        presentation: {
          select: {
            id: true,
            title: true,
            questions: {
              orderBy: { position: 'asc' },
              include: {
                options: {
                  orderBy: { orderIndex: 'asc' },
                  select: { id: true, text: true, isCorrect: true, orderIndex: true },
                },
              },
            },
          },
        },
      },
    });

    if (!session) return null;

    const questions = session.presentation.questions;
    const boundedIndex =
      questions.length > 0
        ? Math.min(Math.max(0, session.currentQuestionIndex), questions.length - 1)
        : 0;
    const rawCurrentQ = questions.length > 0 ? questions[boundedIndex] : null;
    const currentQ = rawCurrentQ ? this.formatLiveQuestion(rawCurrentQ) : null;
    const tracker = this.sessionConnections.get(sessionId);

    let timer: QuizTimerState | null = null;
    let correctOptionIds: string[] | undefined;

    if (rawCurrentQ) {
      const settings = parseQuestionSettings(rawCurrentQ.settings);
      const isQuiz = isQuizQuestion(
        rawCurrentQ.type as QuestionType,
        settings,
        rawCurrentQ.options
      );
      const timeLimit =
        typeof settings.timeLimitSeconds === 'number' && settings.timeLimitSeconds > 0
          ? Math.min(settings.timeLimitSeconds, 600)
          : null;
      const isClosed =
        session.questionClosed ||
        Boolean(session.questionClosesAt && new Date() > session.questionClosesAt);
      const remainingSeconds =
        isClosed
          ? 0
          : session.questionClosesAt
            ? Math.max(0, Math.ceil((session.questionClosesAt.getTime() - Date.now()) / 1000))
            : timeLimit;

      timer = {
        questionId: rawCurrentQ.id,
        isQuiz,
        timeLimitSeconds: timeLimit,
        startedAt: session.questionStartedAt ? session.questionStartedAt.toISOString() : null,
        closesAt: session.questionClosesAt ? session.questionClosesAt.toISOString() : null,
        isClosed,
        remainingSeconds,
      };

      if (isQuiz && isClosed) {
        correctOptionIds = rawCurrentQ.options.filter((o) => o.isCorrect).map((o) => o.id);
      }
    }

    return {
      sessionId: session.id,
      sessionCode: session.sessionCode,
      presentationId: session.presentationId,
      presentationTitle: session.presentation.title,
      status: session.status as SessionStatus,
      currentQuestionIndex: boundedIndex,
      totalQuestions: questions.length,
      currentQuestion: currentQ,
      connectedParticipants: tracker?.participantSockets.size ?? 0,
      presenterConnected: (tracker?.presenterSockets.size ?? 0) > 0,
      resultsVisible: session.resultsVisible,
      revealAfterVote: session.revealAfterVote,
      leaderboardVisible: session.leaderboardVisible,
      timer,
      ...(correctOptionIds ? { correctOptionIds } : {}),
      timestamp: new Date().toISOString(),
    };
  }

  public async broadcastSessionLifecycle(
    sessionId: string,
    eventName: string,
    sessionCode: string,
    status: SessionStatus
  ): Promise<void> {
    if (!this.liveNs) return;
    const roomName = getSessionRoom(sessionId);

    this.liveNs.to(roomName).emit(eventName, {
      sessionId,
      sessionCode,
      status,
      timestamp: new Date().toISOString(),
    });

    const syncPayload = await this.buildStateSyncPayload(sessionId);
    if (syncPayload) {
      this.liveNs.to(roomName).emit(WS_EVENTS.PRESENTATION_STATE_SYNC, syncPayload);
    }

    if (status === 'ENDED') {
      await this.broadcastLeaderboard(sessionId);
    }
  }

  public scheduleSessionCleanup(sessionId: string): void {
    this.clearSessionTimer(sessionId);
    const roomName = getSessionRoom(sessionId);
    setTimeout(() => {
      this.liveNs?.in(roomName).disconnectSockets(true);
      this.sessionConnections.delete(sessionId);
    }, 150);
  }

  public async broadcastResponseResult(result: SubmitResponseResult, participantId?: string): Promise<void> {
    if (!this.liveNs) return;
    const roomName = getSessionRoom(result.sessionId);
    const timestamp = new Date().toISOString();
    const tracker = this.sessionConnections.get(result.sessionId);

    const sessionVis = await prisma.liveSession.findUnique({
      where: { id: result.sessionId },
      select: { resultsVisible: true, revealAfterVote: true },
    });
    const resultsVisible = sessionVis?.resultsVisible ?? true;
    const revealAfterVote = sessionVis?.revealAfterVote ?? false;

    const emitToTargets = (socketIds: Iterable<string>, event: string, payload: unknown) => {
      for (const sid of socketIds) {
        this.liveNs?.to(sid).emit(event, payload);
      }
    };

    const presenterSockets = tracker ? Array.from(tracker.presenterSockets) : [];

    // Aggregate counts are always safe to broadcast to the session room
    this.liveNs.to(roomName).emit(WS_EVENTS.RESPONSE_COUNT_UPDATED, {
      sessionId: result.sessionId,
      questionId: result.questionId,
      totalResponses: result.summary.totalResponses,
      uniqueRespondents: result.summary.uniqueRespondents,
      connectedParticipants: result.summary.connectedParticipants,
      participationPercentage: result.summary.participationPercentage,
      timestamp,
    });

    // Presenters always receive full unredacted results (including hidden Q&A items)
    if (presenterSockets.length > 0) {
      emitToTargets(presenterSockets, WS_EVENTS.RESPONSE_SUBMITTED, {
        sessionId: result.sessionId,
        questionId: result.questionId,
        questionType: result.questionType,
        totalResponses: result.summary.totalResponses,
        uniqueRespondents: result.summary.uniqueRespondents,
        connectedParticipants: result.summary.connectedParticipants,
        participationPercentage: result.summary.participationPercentage,
        summary: result.summary,
        timestamp,
      });
    }

    const presenterResultsPayload = {
      sessionId: result.sessionId,
      questionId: result.questionId,
      questionType: result.questionType,
      summary: result.summary,
      sequence: result.summary.sequence ?? 1,
      timestamp,
    };

    // Sanitized summary for participants (excludes hidden Q&A items)
    const participantSummary =
      result.summary.qnaQuestions !== undefined
        ? {
            ...result.summary,
            qnaQuestions: result.summary.qnaQuestions.filter((q) => !q.isHidden),
          }
        : result.summary;

    const participantResultsPayload = {
      sessionId: result.sessionId,
      questionId: result.questionId,
      questionType: result.questionType,
      summary: participantSummary,
      sequence: result.summary.sequence ?? 1,
      timestamp,
    };

    const typeSpecificEvent =
      result.questionType === 'MULTIPLE_CHOICE' ||
      result.questionType === 'POLL' ||
      result.questionType === 'TRUE_FALSE'
        ? WS_EVENTS.CHART_DATA_UPDATED
        : result.questionType === 'RATING'
          ? WS_EVENTS.RATING_RESULTS_UPDATED
          : result.questionType === 'WORD_CLOUD'
            ? WS_EVENTS.WORD_CLOUD_UPDATED
            : result.questionType === 'Q_AND_A'
              ? WS_EVENTS.QNA_QUESTION_UPDATED
              : null;

    if (presenterSockets.length > 0) {
      emitToTargets(presenterSockets, WS_EVENTS.RESULTS_UPDATED, presenterResultsPayload);
      if (typeSpecificEvent) {
        emitToTargets(presenterSockets, typeSpecificEvent, presenterResultsPayload);
      }
      if (result.questionType === 'WORD_CLOUD' && result.wordCloudWord) {
        emitToTargets(presenterSockets, WS_EVENTS.WORD_CLOUD_RESPONSE_RECEIVED, {
          sessionId: result.sessionId,
          questionId: result.questionId,
          word: result.wordCloudWord,
          totalResponses: result.summary.totalResponses,
          timestamp,
        });
      }
      if (result.questionType === 'Q_AND_A' && result.qnaItem) {
        emitToTargets(presenterSockets, WS_EVENTS.QNA_QUESTION_RECEIVED, {
          sessionId: result.sessionId,
          questionId: result.questionId,
          item: result.qnaItem,
          totalResponses: result.summary.totalResponses,
          timestamp,
        });
      }
    }

    // Participants receive results only when resultsVisible is true (or Q&A), or for the submitting voter if revealAfterVote is true
    if (tracker) {
      const canBroadcastToAllParticipants = resultsVisible || result.questionType === 'Q_AND_A';
      const targetParticipantSockets: string[] = [];

      if (canBroadcastToAllParticipants) {
        for (const pSet of tracker.participantSockets.values()) {
          for (const sid of pSet) targetParticipantSockets.push(sid);
        }
      } else if (revealAfterVote && participantId) {
        const pSet = tracker.participantSockets.get(participantId);
        if (pSet) {
          for (const sid of pSet) targetParticipantSockets.push(sid);
        }
      }

      if (targetParticipantSockets.length > 0) {
        emitToTargets(targetParticipantSockets, WS_EVENTS.RESULTS_UPDATED, participantResultsPayload);
        if (typeSpecificEvent) {
          emitToTargets(targetParticipantSockets, typeSpecificEvent, participantResultsPayload);
        }
        if (result.questionType === 'WORD_CLOUD' && result.wordCloudWord) {
          emitToTargets(targetParticipantSockets, WS_EVENTS.WORD_CLOUD_RESPONSE_RECEIVED, {
            sessionId: result.sessionId,
            questionId: result.questionId,
            word: result.wordCloudWord,
            totalResponses: result.summary.totalResponses,
            timestamp,
          });
        }
        if (result.questionType === 'Q_AND_A' && result.qnaItem && !result.qnaItem.isHidden) {
          emitToTargets(targetParticipantSockets, WS_EVENTS.QNA_QUESTION_RECEIVED, {
            sessionId: result.sessionId,
            questionId: result.questionId,
            item: result.qnaItem,
            totalResponses: result.summary.totalResponses,
            timestamp,
          });
        }
      }
    }

    if (participantId) {
      const pSockets = tracker?.participantSockets.get(participantId);
      if (pSockets) {
        for (const sid of pSockets) {
          this.liveNs.to(sid).emit(WS_EVENTS.QUESTION_RESPONSE_STATUS, result.participantStatus);
        }
      }
    }

    if (result.quizFeedback) {
      await this.broadcastLeaderboard(result.sessionId);
    }
  }

  public async broadcastLeaderboard(sessionId: string): Promise<void> {
    if (!this.liveNs) return;
    try {
      const leaderboard = await getSessionLeaderboard(sessionId);
      const tracker = this.sessionConnections.get(sessionId);
      if (!tracker) return;

      for (const sid of tracker.presenterSockets) {
        this.liveNs.to(sid).emit(WS_EVENTS.LEADERBOARD_UPDATED, leaderboard);
      }

      if (leaderboard.leaderboardVisible || leaderboard.isFinal) {
        for (const pSet of tracker.participantSockets.values()) {
          for (const sid of pSet) {
            this.liveNs.to(sid).emit(WS_EVENTS.LEADERBOARD_UPDATED, leaderboard);
          }
        }
      }
    } catch (err) {
      console.error('[Socket Leaderboard Error]:', err instanceof Error ? err.message : 'Error');
    }
  }

  public async broadcastLeaderboardVisibility(
    sessionId: string,
    leaderboardVisible: boolean
  ): Promise<void> {
    if (!this.liveNs) return;
    const roomName = getSessionRoom(sessionId);
    this.liveNs.to(roomName).emit(WS_EVENTS.LEADERBOARD_VISIBILITY_UPDATED, {
      sessionId,
      leaderboardVisible,
      timestamp: new Date().toISOString(),
    });
    await this.broadcastLeaderboard(sessionId);
  }

  public broadcastQnaUpvote(result: QnaUpvoteResult): void {
    if (!this.liveNs) return;
    const roomName = getSessionRoom(result.sessionId);
    const timestamp = new Date().toISOString();
    this.liveNs.to(roomName).emit(WS_EVENTS.QNA_UPVOTE_UPDATED, {
      ...result,
      timestamp,
    });
    this.liveNs.to(roomName).emit(WS_EVENTS.QNA_QUESTION_UPDATED, {
      ...result,
      timestamp,
    });
  }

  public broadcastQnaStatus(result: QnaModerationResult): void {
    if (!this.liveNs) return;
    const roomName = getSessionRoom(result.sessionId);
    const timestamp = new Date().toISOString();
    this.liveNs.to(roomName).emit(WS_EVENTS.QNA_STATUS_UPDATED, {
      ...result,
      timestamp,
    });
    this.liveNs.to(roomName).emit(WS_EVENTS.QNA_QUESTION_UPDATED, {
      ...result,
      timestamp,
    });
  }

  public broadcastResultsVisibility(
    sessionId: string,
    state: { resultsVisible: boolean; revealAfterVote: boolean }
  ): void {
    if (!this.liveNs) return;
    const roomName = getSessionRoom(sessionId);
    this.liveNs.to(roomName).emit(WS_EVENTS.RESULTS_VISIBILITY_UPDATED, {
      sessionId,
      ...state,
      timestamp: new Date().toISOString(),
    });
  }

  public getConnectedParticipantCount(sessionId: string): number {
    return this.sessionConnections.get(sessionId)?.participantSockets.size ?? 0;
  }

  public getStats(): SocketManagerStats {
    return {
      activeSockets: this.activeSocketsCount,
      activeSessions: this.sessionConnections.size,
    };
  }

  public getIO(): SocketIOServer | null {
    return this.io;
  }
}
