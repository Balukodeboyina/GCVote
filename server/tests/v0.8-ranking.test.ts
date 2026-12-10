import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import http from 'http';
import { io as ioc, Socket } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { SocketManager } from '../src/sockets/index.js';
import { prisma } from '../src/models/prisma.js';
import { clearAllRateLimits } from '../src/middleware/rateLimit.js';
import { WS_EVENTS, ResultsUpdatedPayload } from '@pulsevote/shared';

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

describe('PulseVote v0.8 Phase 4 – Ranking Questions Tests', () => {
  let server: http.Server;
  let serverUrl: string;
  let token = '';
  let userId = '';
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
      name: 'Ranking Presenter',
      email: `rank-${Date.now()}@pulsevote.dev`,
      password: 'Password123!',
    });
    token = reg.body.token;
    userId = reg.body.user.id;
  });

  afterAll(async () => {
    if (presId) await prisma.presentation.delete({ where: { id: presId } }).catch(() => {});
    if (userId) await prisma.user.delete({ where: { id: userId } }).catch(() => {});
    SocketManager.getInstance().getIO()?.close();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }, 15000);

  it('1. Validates ranking permutations, aggregates Borda scores, respects visibility & exports CSV', async () => {
    const deck = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Ranking Deck' });
    presId = deck.body.presentation.id;

    const qRes = await request(server)
      .post(`/api/presentations/${presId}/questions`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'RANKING',
        questionText: 'Rank our top priorities',
        options: [{ text: 'Speed' }, { text: 'Reliability' }, { text: 'Design' }],
      });
    expect(qRes.status).toBe(201);
    const qId = qRes.body.question.id;
    const [optSpeed, optRel, optDes] = qRes.body.question.options.map((o: { id: string }) => o.id);

    const startRes = await request(server)
      .post(`/api/presentations/${presId}/sessions/start`)
      .set('Authorization', `Bearer ${token}`)
      .send({ startImmediately: true });
    const sessionId = startRes.body.session.id;
    const sessionCode = startRes.body.session.sessionCode;

    const [j1, j2] = await Promise.all([
      request(server).post('/api/sessions/join').send({ sessionCode, displayName: 'Rater1' }),
      request(server).post('/api/sessions/join').send({ sessionCode, displayName: 'Rater2' }),
    ]);

    const presSocket = await connectLive(serverUrl, {
      role: 'PRESENTER',
      token,
      sessionId,
    });

    // Reject duplicate / incomplete ranking
    const badDup = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', j1.body.participantToken)
      .send({ questionId: qId, rankedOptionIds: [optSpeed, optSpeed, optRel] });
    expect(badDup.status).toBe(400);

    const badShort = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', j1.body.participantToken)
      .send({ questionId: qId, rankedOptionIds: [optSpeed, optRel] });
    expect(badShort.status).toBe(400);

    // Valid submissions
    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', j1.body.participantToken)
      .send({ questionId: qId, rankedOptionIds: [optRel, optSpeed, optDes] });

    const resProm = waitForEvent<ResultsUpdatedPayload>(presSocket, WS_EVENTS.RESULTS_UPDATED);
    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', j2.body.participantToken)
      .send({ questionId: qId, rankedOptionIds: [optRel, optDes, optSpeed] });
    const updated = await resProm;

    expect(updated.summary.ranking?.[0]).toMatchObject({
      text: 'Reliability',
      score: 6,
      averageRank: 1,
      firstPlaceCount: 2,
    });

    // Visibility control check
    await request(server)
      .patch(`/api/sessions/${sessionId}/visibility`)
      .set('Authorization', `Bearer ${token}`)
      .send({ resultsVisible: false });
    const hiddenPub = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${qId}/public-results`)
      .set('x-participant-token', j1.body.participantToken);
    expect(hiddenPub.body.visible).toBe(false);

    // CSV export includes ranking summary
    const csvRes = await request(server)
      .get(`/api/sessions/${sessionId}/export?format=csv`)
      .set('Authorization', `Bearer ${token}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('Reliability');
    expect(csvRes.text).toContain('Avg Rank: 1');

    presSocket.disconnect();
  });
});
