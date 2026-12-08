import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket, Namespace } from 'socket.io';
import jwt from 'jsonwebtoken';
import {
  WS_EVENTS,
  LiveQuestionPayload,
  PresentationStateSyncPayload,
  QuestionChangedPayload,
  SessionStatus,
} from '@pulsevote/shared';
import { ENV } from '../config/env.js';
import { prisma } from '../models/prisma.js';
import { hashParticipantToken, isValidStatusTransition } from '../utils/sessionUtils.js';
import {
  goToQuestionPayloadSchema,
  presenterControlPayloadSchema,
  responseSubmitPayloadSchema,
} from '../validation/socketEvents.js';
import {
  getParticipantQuestionStatus,
  getQuestionResponseSummary,
  ResponseValidationError,
  submitQuestionResponse,
  SubmitResponseResult,
} from '../services/responseService.js';
import {
  moderateQnaQuestion,
  QnaModerationResult,
  QnaUpvoteResult,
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
    this.activeSocketsCount = 0;

    this.io = new SocketIOServer(httpServer, {
      cors: {
        origin: [clientUrl, 'http://localhost:5173', 'http://127.0.0.1:5173'],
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

    this.liveNs.on('connection', async (socket: Socket) => {
      this.activeSocketsCount++;
      const { sessionId, role } = socket.data;
      const roomName = getSessionRoom(sessionId);

      await socket.join(roomName);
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

      // Send authoritative initial state sync to the connecting/reconnecting client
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
        }
      } catch (err) {
        console.error('[Socket Initial Sync Error]:', err instanceof Error ? err.message : 'Error');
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
          });

          this.broadcastResponseResult(result, socket.data.participantId as string);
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
        const responseId =
          typeof (rawPayload as { responseId?: unknown })?.responseId === 'string'
            ? (rawPayload as { responseId: string }).responseId
            : '';
        if (!responseId) {
          this.emitSocketError(socket, 'responseId is required.');
          return;
        }
        try {
          const result = await upvoteQnaQuestion({
            sessionId,
            responseId,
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
        const body = (rawPayload || {}) as {
          responseId?: string;
          isAnswered?: boolean;
          isHidden?: boolean;
        };
        if (typeof body.responseId !== 'string') {
          this.emitSocketError(socket, 'responseId is required.');
          return;
        }
        try {
          const result = await moderateQnaQuestion({
            sessionId,
            responseId: body.responseId,
            presenterId: socket.data.userId as string,
            isAnswered: body.isAnswered,
            isHidden: body.isHidden,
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
        const body = (rawPayload || {}) as {
          resultsVisible?: boolean;
          revealAfterVote?: boolean;
        };
        try {
          const updated = await updateSessionVisibility({
            sessionId,
            presenterId: socket.data.userId as string,
            resultsVisible: body.resultsVisible,
            revealAfterVote: body.revealAfterVote,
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

    const activeQ = questions[targetIndex];
    const formattedQuestion = this.formatLiveQuestion(activeQ);
    const roomName = getSessionRoom(sessionId);

    const changedPayload: QuestionChangedPayload = {
      sessionId,
      currentQuestionIndex: targetIndex,
      totalQuestions: questions.length,
      currentQuestion: formattedQuestion,
      timestamp: new Date().toISOString(),
    };

    this.liveNs?.to(roomName).emit(WS_EVENTS.QUESTION_CHANGED, changedPayload);

    const syncPayload = await this.buildStateSyncPayload(sessionId);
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
                  select: { id: true, text: true, orderIndex: true },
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
    const currentQ = questions.length > 0 ? this.formatLiveQuestion(questions[boundedIndex]) : null;
    const tracker = this.sessionConnections.get(sessionId);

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
  }

  public scheduleSessionCleanup(sessionId: string): void {
    const roomName = getSessionRoom(sessionId);
    setTimeout(() => {
      this.liveNs?.in(roomName).disconnectSockets(true);
      this.sessionConnections.delete(sessionId);
    }, 150);
  }

  public broadcastResponseResult(result: SubmitResponseResult, participantId?: string): void {
    if (!this.liveNs) return;
    const roomName = getSessionRoom(result.sessionId);
    const timestamp = new Date().toISOString();

    this.liveNs.to(roomName).emit(WS_EVENTS.RESPONSE_SUBMITTED, {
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

    this.liveNs.to(roomName).emit(WS_EVENTS.RESPONSE_COUNT_UPDATED, {
      sessionId: result.sessionId,
      questionId: result.questionId,
      totalResponses: result.summary.totalResponses,
      uniqueRespondents: result.summary.uniqueRespondents,
      connectedParticipants: result.summary.connectedParticipants,
      participationPercentage: result.summary.participationPercentage,
      timestamp,
    });

    const resultsPayload = {
      sessionId: result.sessionId,
      questionId: result.questionId,
      questionType: result.questionType,
      summary: result.summary,
      sequence: result.summary.sequence ?? 1,
      timestamp,
    };

    this.liveNs.to(roomName).emit(WS_EVENTS.RESULTS_UPDATED, resultsPayload);

    if (
      result.questionType === 'MULTIPLE_CHOICE' ||
      result.questionType === 'POLL' ||
      result.questionType === 'TRUE_FALSE'
    ) {
      this.liveNs.to(roomName).emit(WS_EVENTS.CHART_DATA_UPDATED, resultsPayload);
    } else if (result.questionType === 'RATING') {
      this.liveNs.to(roomName).emit(WS_EVENTS.RATING_RESULTS_UPDATED, resultsPayload);
    } else if (result.questionType === 'WORD_CLOUD') {
      this.liveNs.to(roomName).emit(WS_EVENTS.WORD_CLOUD_UPDATED, resultsPayload);
    } else if (result.questionType === 'Q_AND_A') {
      this.liveNs.to(roomName).emit(WS_EVENTS.QNA_QUESTION_UPDATED, resultsPayload);
    }

    if (result.questionType === 'WORD_CLOUD' && result.wordCloudWord) {
      this.liveNs.to(roomName).emit(WS_EVENTS.WORD_CLOUD_RESPONSE_RECEIVED, {
        sessionId: result.sessionId,
        questionId: result.questionId,
        word: result.wordCloudWord,
        totalResponses: result.summary.totalResponses,
        timestamp,
      });
    }

    if (result.questionType === 'Q_AND_A' && result.qnaItem) {
      this.liveNs.to(roomName).emit(WS_EVENTS.QNA_QUESTION_RECEIVED, {
        sessionId: result.sessionId,
        questionId: result.questionId,
        item: result.qnaItem,
        totalResponses: result.summary.totalResponses,
        timestamp,
      });
    }

    if (participantId) {
      const tracker = this.sessionConnections.get(result.sessionId);
      const pSockets = tracker?.participantSockets.get(participantId);
      if (pSockets) {
        for (const sid of pSockets) {
          this.liveNs.to(sid).emit(WS_EVENTS.QUESTION_RESPONSE_STATUS, result.participantStatus);
        }
      }
    }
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
