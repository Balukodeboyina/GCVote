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

describe('PulseVote v0.8 Phase 5 – 2x2 Grid Questions Tests', () => {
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
      name: 'Grid Presenter',
      email: `grid-${Date.now()}@pulsevote.dev`,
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

  it('1. Validates 2x2 Grid coordinates, aggregates quadrants & centroid, and exports CSV', async () => {
    const deck = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: '2x2 Grid Deck' });
    presId = deck.body.presentation.id;

    const qRes = await request(server)
      .post(`/api/presentations/${presId}/questions`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'GRID_2X2',
        questionText: 'Evaluate Effort vs Impact',
        settings: {
          xAxisLabel: 'Effort',
          yAxisLabel: 'Impact',
          xLowLabel: 'Low Effort',
          xHighLabel: 'High Effort',
          yLowLabel: 'Low Impact',
          yHighLabel: 'High Impact',
        },
      });
    expect(qRes.status).toBe(201);
    const qId = qRes.body.question.id;

    const startRes = await request(server)
      .post(`/api/presentations/${presId}/sessions/start`)
      .set('Authorization', `Bearer ${token}`)
      .send({ startImmediately: true });
    const sessionId = startRes.body.session.id;
    const sessionCode = startRes.body.session.sessionCode;

    const [j1, j2, j3] = await Promise.all([
      request(server).post('/api/sessions/join').send({ sessionCode, displayName: 'G1' }),
      request(server).post('/api/sessions/join').send({ sessionCode, displayName: 'G2' }),
      request(server).post('/api/sessions/join').send({ sessionCode, displayName: 'G3' }),
    ]);

    const presSocket = await connectLive(serverUrl, {
      role: 'PRESENTER',
      token,
      sessionId,
    });

    // Reject out-of-range coordinates
    const badCoord = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', j1.body.participantToken)
      .send({ questionId: qId, gridPoint: { x: 120, y: -5 } });
    expect(badCoord.status).toBe(400);

    // Valid submissions: (20,80)=TL, (80,90)=TR, (60,20)=BR
    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', j1.body.participantToken)
      .send({ questionId: qId, gridPoint: { x: 20, y: 80 } });

    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', j2.body.participantToken)
      .send({ questionId: qId, gridPoint: { x: 80, y: 90 } });

    const resProm = waitForEvent<ResultsUpdatedPayload>(presSocket, WS_EVENTS.RESULTS_UPDATED);
    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', j3.body.participantToken)
      .send({ questionId: qId, gridPoint: { x: 60, y: 20 } });
    const updated = await resProm;

    expect(updated.summary.grid2x2?.quadrants).toEqual({
      topLeft: 1,
      topRight: 1,
      bottomLeft: 0,
      bottomRight: 1,
    });
    expect(updated.summary.grid2x2?.avgX).toBeCloseTo(53.33, 1);
    expect(updated.summary.grid2x2?.avgY).toBeCloseTo(63.33, 1);

    const csvRes = await request(server)
      .get(`/api/sessions/${sessionId}/export?format=csv`)
      .set('Authorization', `Bearer ${token}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('Top-Left Quadrant');

    presSocket.disconnect();
  });
});
