import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import http from 'http';
import { io as ioc, Socket } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { SocketManager } from '../src/sockets/index.js';
import { prisma } from '../src/models/prisma.js';
import { clearAllRateLimits } from '../src/middleware/rateLimit.js';
import {
  WS_EVENTS,
  LeaderboardPayload,
  LeaderboardVisibilityUpdatedPayload,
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

describe('PulseVote v0.8 Phase 2 – Leaderboard Tests', () => {
  let server: http.Server;
  let serverUrl: string;
  let presAToken = '';
  let presAId = '';
  let presBToken = '';
  let presBId = '';
  const createdPresIds: string[] = [];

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

    const ts = Date.now();
    const regA = await request(server).post('/api/auth/register').send({
      name: 'LB Presenter A',
      email: `lb-a-${ts}@pulsevote.dev`,
      password: 'Password123!',
    });
    presAToken = regA.body.token;
    presAId = regA.body.user.id;

    const regB = await request(server).post('/api/auth/register').send({
      name: 'LB Presenter B',
      email: `lb-b-${ts}@pulsevote.dev`,
      password: 'Password123!',
    });
    presBToken = regB.body.token;
    presBId = regB.body.user.id;
  });

  afterAll(async () => {
    for (const pid of createdPresIds) {
      await prisma.presentation.delete({ where: { id: pid } }).catch(() => {});
    }
    if (presAId) await prisma.user.delete({ where: { id: presAId } }).catch(() => {});
    if (presBId) await prisma.user.delete({ where: { id: presBId } }).catch(() => {});
    SocketManager.getInstance().getIO()?.close();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }, 15000);

  it('1. Tracks live rankings, tie handling (1, 1, 3), visibility toggle, isolation & final leaderboard', async () => {
    // Deck A with FIXED 1000-pt quiz so ties are deterministic
    const deckA = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${presAToken}`)
      .send({ title: 'Leaderboard Deck A' });
    createdPresIds.push(deckA.body.presentation.id);

    const qA = await request(server)
      .post(`/api/presentations/${deckA.body.presentation.id}/questions`)
      .set('Authorization', `Bearer ${presAToken}`)
      .send({
        type: 'MULTIPLE_CHOICE',
        questionText: 'Capital of France?',
        settings: { isQuiz: true, hasCorrectAnswer: true, points: 1000, scoringRule: 'FIXED' },
        options: [
          { text: 'Paris', isCorrect: true },
          { text: 'London', isCorrect: false },
        ],
      });
    const qAId = qA.body.question.id;
    const optRight = qA.body.question.options[0].id;
    const optWrong = qA.body.question.options[1].id;

    // Deck B for isolation check
    const deckB = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${presBToken}`)
      .send({ title: 'Leaderboard Deck B' });
    createdPresIds.push(deckB.body.presentation.id);

    const startA = await request(server)
      .post(`/api/presentations/${deckA.body.presentation.id}/sessions/start`)
      .set('Authorization', `Bearer ${presAToken}`)
      .send({ startImmediately: true });
    const sessionAId = startA.body.session.id;
    const codeA = startA.body.session.sessionCode;

    const startB = await request(server)
      .post(`/api/presentations/${deckB.body.presentation.id}/sessions/start`)
      .set('Authorization', `Bearer ${presBToken}`)
      .send({ startImmediately: true });
    const codeB = startB.body.session.sessionCode;

    const [j1, j2, j3, jB] = await Promise.all([
      request(server).post('/api/sessions/join').send({ sessionCode: codeA, displayName: 'Alice' }),
      request(server).post('/api/sessions/join').send({ sessionCode: codeA, displayName: 'Bob' }),
      request(server).post('/api/sessions/join').send({ sessionCode: codeA, displayName: 'Carol' }),
      request(server).post('/api/sessions/join').send({ sessionCode: codeB, displayName: 'OutsiderB' }),
    ]);

    const presASocket = await connectLive(serverUrl, {
      role: 'PRESENTER',
      token: presAToken,
      sessionId: sessionAId,
    });
    const p1Socket = await connectLive(serverUrl, {
      role: 'PARTICIPANT',
      participantToken: j1.body.participantToken,
      sessionCode: codeA,
    });

    // Alice & Bob answer correctly (tie at 1000 pts), Carol answers wrong (0 pts)
    await request(server)
      .post(`/api/sessions/${sessionAId}/responses`)
      .set('x-participant-token', j1.body.participantToken)
      .send({ questionId: qAId, optionIds: [optRight] });

    await request(server)
      .post(`/api/sessions/${sessionAId}/responses`)
      .set('x-participant-token', j2.body.participantToken)
      .send({ questionId: qAId, optionIds: [optRight] });

    const lbBroadcastProm = waitForEvent<LeaderboardPayload>(presASocket, WS_EVENTS.LEADERBOARD_UPDATED);
    await request(server)
      .post(`/api/sessions/${sessionAId}/responses`)
      .set('x-participant-token', j3.body.participantToken)
      .send({ questionId: qAId, optionIds: [optWrong] });
    const lbLive = await lbBroadcastProm;

    expect(lbLive.entries.length).toBe(3);
    const mapped = lbLive.entries.map((e) => [e.displayName, e.rank, e.totalScore]);
    expect(mapped.slice(0, 2)).toContainEqual(['Alice', 1, 1000]);
    expect(mapped.slice(0, 2)).toContainEqual(['Bob', 1, 1000]);
    expect(mapped[2]).toEqual(['Carol', 3, 0]);
    // OutsiderB from Session B is not in Session A leaderboard
    expect(lbLive.entries.some((e) => e.displayName === 'OutsiderB')).toBe(false);

    // Presenter B cannot access Session A leaderboard
    const unauthLb = await request(server)
      .get(`/api/sessions/${sessionAId}/leaderboard`)
      .set('Authorization', `Bearer ${presBToken}`);
    expect(unauthLb.status).toBe(403);

    // Participant B token cannot read Session A public leaderboard
    const unauthPub = await request(server)
      .get(`/api/sessions/${sessionAId}/public-leaderboard`)
      .set('x-participant-token', jB.body.participantToken);
    expect(unauthPub.status).toBe(403);

    // Presenter hides leaderboard via WS -> public-leaderboard returns visible: false
    const visProm = waitForEvent<LeaderboardVisibilityUpdatedPayload>(
      p1Socket,
      WS_EVENTS.LEADERBOARD_VISIBILITY_UPDATED
    );
    presASocket.emit(WS_EVENTS.SET_LEADERBOARD_VISIBILITY, { leaderboardVisible: false });
    const visEvt = await visProm;
    expect(visEvt.leaderboardVisible).toBe(false);

    const hiddenPub = await request(server)
      .get(`/api/sessions/${sessionAId}/public-leaderboard`)
      .set('x-participant-token', j1.body.participantToken);
    expect(hiddenPub.status).toBe(200);
    expect(hiddenPub.body.visible).toBe(false);
    expect(hiddenPub.body.leaderboard).toBeNull();

    // End session -> final leaderboard is available and isFinal === true
    const finalLbProm = waitForEvent<LeaderboardPayload>(p1Socket, WS_EVENTS.LEADERBOARD_UPDATED);
    await request(server)
      .post(`/api/sessions/${sessionAId}/end`)
      .set('Authorization', `Bearer ${presAToken}`);
    const finalLb = await finalLbProm;
    expect(finalLb.isFinal).toBe(true);
    expect(finalLb.entries[0].rank).toBe(1);

    const finalPub = await request(server)
      .get(`/api/sessions/${sessionAId}/public-leaderboard`)
      .set('x-participant-token', j1.body.participantToken);
    expect(finalPub.status).toBe(200);
    expect(finalPub.body.visible).toBe(true);
    expect(finalPub.body.leaderboard.isFinal).toBe(true);

    p1Socket.disconnect();
    presASocket.disconnect();
  });
});
