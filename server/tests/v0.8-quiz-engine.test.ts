import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import http from 'http';
import { io as ioc, Socket } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { SocketManager } from '../src/sockets/index.js';
import { prisma } from '../src/models/prisma.js';
import { computeQuizScore } from '../src/services/responseService.js';
import { clearAllRateLimits } from '../src/middleware/rateLimit.js';
import {
  WS_EVENTS,
  PresentationStateSyncPayload,
  QuestionClosedPayload,
  QuestionChangedPayload,
  ResponseAckPayload,
} from '@pulsevote/shared';

function connectLive(url: string, auth: Record<string, unknown>): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = ioc(`${url}/live`, {
      auth,
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    const t = setTimeout(() => {
      s.disconnect();
      reject(new Error('Socket connect timeout'));
    }, 5000);
    s.on('connect', () => {
      clearTimeout(t);
      resolve(s);
    });
    s.on('connect_error', (err) => {
      clearTimeout(t);
      s.disconnect();
      reject(err);
    });
  });
}

function waitForEvent<T>(socket: Socket, event: string, timeoutMs = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout waiting for ${event}`)), timeoutMs);
    socket.once(event, (payload: T) => {
      clearTimeout(t);
      resolve(payload);
    });
  });
}

describe('PulseVote v0.8 Phase 1 – Quiz Engine Tests', () => {
  let server: http.Server;
  let serverUrl: string;
  let presenterToken = '';
  let presenterId = '';
  let presId = '';

  beforeAll(async () => {
    clearAllRateLimits();
    const app = createApp();
    server = http.createServer(app);
    SocketManager.getInstance().init(server, 'http://localhost:5173');

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        serverUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });

    const reg = await request(server).post('/api/auth/register').send({
      name: 'Quiz Presenter',
      email: `quiz-${Date.now()}@pulsevote.dev`,
      password: 'Password123!',
    });
    presenterToken = reg.body.token;
    presenterId = reg.body.user.id;
  });

  afterAll(async () => {
    if (presId) await prisma.presentation.delete({ where: { id: presId } }).catch(() => {});
    if (presenterId) await prisma.user.delete({ where: { id: presenterId } }).catch(() => {});
    SocketManager.getInstance().getIO()?.close();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }, 15000);

  it('1. Unit: computeQuizScore calculates SPEED_BONUS, FIXED, and 0 for incorrect', () => {
    expect(
      computeQuizScore({
        isCorrect: false,
        settings: { points: 1000, scoringRule: 'SPEED_BONUS', timeLimitSeconds: 10 },
        responseTimeMs: 1000,
      })
    ).toBe(0);

    expect(
      computeQuizScore({
        isCorrect: true,
        settings: { points: 1000, scoringRule: 'FIXED', timeLimitSeconds: 10 },
        responseTimeMs: 8000,
      })
    ).toBe(1000);

    // At 50% time elapsed (5000ms of 10000ms), speed bonus = 1000 * (0.5 + 0.5 * 0.5) = 750
    expect(
      computeQuizScore({
        isCorrect: true,
        settings: { points: 1000, scoringRule: 'SPEED_BONUS', timeLimitSeconds: 10 },
        responseTimeMs: 5000,
      })
    ).toBe(750);
  });

  it('2. E2E Quiz Flow: timer sync, scoring, auto-close, late rejection, reconnect, manual close', async () => {
    const pRes = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({ title: 'v0.8 Quiz Deck' });
    presId = pRes.body.presentation.id;

    // Q1: Timed MC Quiz (2 seconds, 1000 pts, SPEED_BONUS)
    const q1Res = await request(server)
      .post(`/api/presentations/${presId}/questions`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({
        type: 'MULTIPLE_CHOICE',
        questionText: 'What is 2 + 2?',
        settings: { isQuiz: true, hasCorrectAnswer: true, timeLimitSeconds: 2, points: 1000, scoringRule: 'SPEED_BONUS' },
        options: [
          { text: '3', isCorrect: false },
          { text: '4', isCorrect: true },
        ],
      });
    const q1Id = q1Res.body.question.id;
    const q1WrongOpt = q1Res.body.question.options[0].id;
    const q1RightOpt = q1Res.body.question.options[1].id;

    // Q2: Fixed-score True/False Quiz (500 pts, no timer)
    const q2Res = await request(server)
      .post(`/api/presentations/${presId}/questions`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({
        type: 'TRUE_FALSE',
        questionText: 'The Earth orbits the Sun.',
        settings: { isQuiz: true, hasCorrectAnswer: true, points: 500, scoringRule: 'FIXED' },
        options: [
          { text: 'True', isCorrect: true },
          { text: 'False', isCorrect: false },
        ],
      });
    const q2Id = q2Res.body.question.id;
    const q2TrueOpt = q2Res.body.question.options[0].id;
    const q2FalseOpt = q2Res.body.question.options[1].id;

    // Start session in WAITING
    const startRes = await request(server)
      .post(`/api/presentations/${presId}/sessions/start`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({ startImmediately: false });
    const sessionId = startRes.body.session.id;
    const sessionCode = startRes.body.session.sessionCode;

    const [j1, j2] = await Promise.all([
      request(server).post('/api/sessions/join').send({ sessionCode, displayName: 'QuizPlayer1' }),
      request(server).post('/api/sessions/join').send({ sessionCode, displayName: 'QuizPlayer2' }),
    ]);
    const p1Id = j1.body.participant.id;
    const p1Token = j1.body.participantToken;
    const p2Token = j2.body.participantToken;

    const presSocket = await connectLive(serverUrl, {
      role: 'PRESENTER',
      token: presenterToken,
      sessionId,
    });
    let p1Socket = await connectLive(serverUrl, {
      role: 'PARTICIPANT',
      participantToken: p1Token,
      sessionCode,
    });

    // Activate session -> wait for SESSION_STARTED + QUESTION_TIMER_STARTED so DB is ACTIVE
    const startedProm = waitForEvent(p1Socket, WS_EVENTS.SESSION_STARTED);
    const timerProm = waitForEvent<{ timer: { timeLimitSeconds: number | null; isClosed: boolean } }>(
      p1Socket,
      WS_EVENTS.QUESTION_TIMER_STARTED
    );
    presSocket.emit(WS_EVENTS.START_PRESENTATION, { sessionId });
    await startedProm;
    const timerEvt = await timerProm;
    expect(timerEvt.timer.timeLimitSeconds).toBe(2);
    expect(timerEvt.timer.isClosed).toBe(false);

    // P1 answers Q1 correctly
    const ackProm = waitForEvent<ResponseAckPayload>(p1Socket, WS_EVENTS.RESPONSE_ACK);
    const closedProm = waitForEvent<QuestionClosedPayload>(p1Socket, WS_EVENTS.QUESTION_CLOSED, 4000);
    p1Socket.emit(WS_EVENTS.RESPONSE_SUBMIT, {
      sessionId,
      questionId: q1Id,
      optionIds: [q1RightOpt],
    });
    const ack1 = await ackProm;
    expect(ack1.quizFeedback?.isCorrect).toBe(true);
    expect(ack1.quizFeedback?.pointsAwarded).toBeGreaterThanOrEqual(500);
    expect(ack1.quizFeedback?.pointsAwarded).toBeLessThanOrEqual(1000);
    const q1Score = ack1.quizFeedback!.pointsAwarded;

    // Duplicate submission rejected
    const dupErrProm = waitForEvent<{ error: string }>(p1Socket, WS_EVENTS.RESPONSE_ERROR);
    p1Socket.emit(WS_EVENTS.RESPONSE_SUBMIT, {
      sessionId,
      questionId: q1Id,
      optionIds: [q1WrongOpt],
    });
    const dupErr = await dupErrProm;
    expect(dupErr.error).toContain('already submitted');

    // Wait for 2s timer expiration -> QUESTION_CLOSED
    const closedEvt = await closedProm;
    expect(closedEvt.questionId).toBe(q1Id);
    expect(closedEvt.reason).toBe('TIMER_EXPIRED');
    expect(closedEvt.correctOptionIds).toEqual([q1RightOpt]);

    // P2 attempts late submission via HTTP -> 409 rejected
    const lateRes = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p2Token)
      .send({ questionId: q1Id, optionIds: [q1RightOpt] });
    expect(lateRes.status).toBe(409);
    expect(lateRes.body.error).toContain('Time has expired');

    // P1 disconnects & reconnects -> quiz state & score preserved
    p1Socket.disconnect();
    await new Promise((r) => setTimeout(r, 60));
    p1Socket = await connectLive(serverUrl, {
      role: 'PARTICIPANT',
      participantToken: p1Token,
      sessionCode,
    });
    const statusRes = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${q1Id}/my-status`)
      .set('x-participant-token', p1Token);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.status.quizFeedback?.isCorrect).toBe(true);
    expect(statusRes.body.status.quizFeedback?.totalScore).toBe(q1Score);

    // DB persistence check
    const dbParticipant = await prisma.sessionParticipant.findUnique({ where: { id: p1Id } });
    expect(dbParticipant?.totalScore).toBe(q1Score);

    // Advance to Q2 (True/False FIXED 500 pts)
    const nextProm = waitForEvent<QuestionChangedPayload>(p1Socket, WS_EVENTS.QUESTION_CHANGED);
    presSocket.emit(WS_EVENTS.NEXT_QUESTION, { sessionId });
    const nextQ = await nextProm;
    expect(nextQ.currentQuestion?.id).toBe(q2Id);

    // P1 answers Q2 incorrectly -> +0 pts, totalScore stays q1Score
    const ack2Prom = waitForEvent<ResponseAckPayload>(p1Socket, WS_EVENTS.RESPONSE_ACK);
    p1Socket.emit(WS_EVENTS.RESPONSE_SUBMIT, {
      sessionId,
      questionId: q2Id,
      optionIds: [q2FalseOpt],
    });
    const ack2 = await ack2Prom;
    expect(ack2.quizFeedback?.isCorrect).toBe(false);
    expect(ack2.quizFeedback?.pointsAwarded).toBe(0);
    expect(ack2.quizFeedback?.totalScore).toBe(q1Score);

    // P2 answers Q2 correctly via HTTP -> +500 pts
    const p2Q2Res = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p2Token)
      .send({ questionId: q2Id, optionIds: [q2TrueOpt] });
    expect(p2Q2Res.status).toBe(201);
    expect(p2Q2Res.body.quizFeedback?.pointsAwarded).toBe(500);

    // Presenter manually closes Q2
    const manualCloseProm = waitForEvent<QuestionClosedPayload>(p1Socket, WS_EVENTS.QUESTION_CLOSED);
    presSocket.emit(WS_EVENTS.CLOSE_QUESTION, { sessionId });
    const manualClose = await manualCloseProm;
    expect(manualClose.reason).toBe('PRESENTER_CLOSED');
    expect(manualClose.correctOptionIds).toEqual([q2TrueOpt]);

    p1Socket.disconnect();
    presSocket.disconnect();
  }, 15000);
});
