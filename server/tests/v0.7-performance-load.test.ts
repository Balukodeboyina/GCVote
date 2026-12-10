import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import http from 'http';
import { io as ioc, Socket } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { SocketManager } from '../src/sockets/index.js';
import { prisma } from '../src/models/prisma.js';
import { clearAllRateLimits } from '../src/middleware/rateLimit.js';
import { WS_EVENTS, ResponseAckPayload, ResultsUpdatedPayload } from '@pulsevote/shared';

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
    }, 10000);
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

describe('PulseVote v0.7 Performance & Load Benchmarks', () => {
  let server: http.Server;
  let serverUrl: string;
  let presenterToken = '';
  let presenterId = '';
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

    const reg = await request(server).post('/api/auth/register').send({
      name: 'Load Presenter',
      email: `load-${Date.now()}@pulsevote.dev`,
      password: 'Password123!',
    });
    presenterToken = reg.body.token;
    presenterId = reg.body.user.id;
  });

  afterAll(async () => {
    for (const pid of createdPresIds) {
      await prisma.presentation.delete({ where: { id: pid } }).catch(() => {});
    }
    if (presenterId) await prisma.user.delete({ where: { id: presenterId } }).catch(() => {});
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }, 25000);

  async function runLoadTier(participantCount: number) {
    clearAllRateLimits();
    const pRes = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({ title: `Load Tier ${participantCount}` });
    const presId = pRes.body.presentation.id as string;
    createdPresIds.push(presId);

    const qRes = await request(server)
      .post(`/api/presentations/${presId}/questions`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({
        type: 'POLL',
        questionText: `Tier ${participantCount} Poll`,
        options: [{ text: 'Option A' }, { text: 'Option B' }, { text: 'Option C' }],
      });
    const questionId = qRes.body.question.id as string;
    const optionIds = (qRes.body.question.options as Array<{ id: string }>).map((o) => o.id);

    const sessRes = await request(server)
      .post(`/api/presentations/${presId}/sessions/start`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({ startImmediately: true });
    const sessionId = sessRes.body.session.id as string;
    const sessionCode = sessRes.body.session.sessionCode as string;

    const presenterSocket = await connectLive(serverUrl, {
      role: 'PRESENTER',
      token: presenterToken,
      sessionId,
    });

    // 1. Measure concurrent HTTP join time (batched by 25 to simulate distinct client IPs under 30/min/IP limit)
    const joinStart = performance.now();
    const joinResults: request.Response[] = [];
    for (let offset = 0; offset < participantCount; offset += 25) {
      clearAllRateLimits();
      const batchSize = Math.min(25, participantCount - offset);
      const batch = await Promise.all(
        Array.from({ length: batchSize }, (_, i) =>
          request(server).post('/api/sessions/join').send({
            sessionCode,
            displayName: `LoadUser_${offset + i}`,
          })
        )
      );
      joinResults.push(...batch);
    }
    const joinDurationMs = performance.now() - joinStart;
    const joinErrors = joinResults.filter((r) => r.status !== 201).length;
    expect(joinErrors).toBe(0);

    // 2. Measure concurrent WebSocket connections
    const wsConnectStart = performance.now();
    const sockets = await Promise.all(
      joinResults.map((r) =>
        connectLive(serverUrl, {
          role: 'PARTICIPANT',
          participantToken: r.body.participantToken,
          sessionCode,
        })
      )
    );
    const wsConnectMs = performance.now() - wsConnectStart;

    // 3. Measure concurrent vote submissions + presenter live results
    let presenterResultCount = 0;
    const allResultsReceived = new Promise<void>((resolve) => {
      presenterSocket.on(WS_EVENTS.RESULTS_UPDATED, (payload: ResultsUpdatedPayload) => {
        if (payload.questionId === questionId) {
          presenterResultCount++;
          if (payload.summary.totalResponses === participantCount) {
            resolve();
          }
        }
      });
    });

    const cpuBefore = process.cpuUsage();
    const voteStart = performance.now();
    const ackResults = await Promise.all(
      sockets.map(
        (s, idx) =>
          new Promise<boolean>((resolve) => {
            s.once(WS_EVENTS.RESPONSE_ACK, (ack: ResponseAckPayload) => resolve(ack.success));
            s.once(WS_EVENTS.RESPONSE_ERROR, () => resolve(false));
            s.emit(WS_EVENTS.RESPONSE_SUBMIT, {
              sessionId,
              questionId,
              optionIds: [optionIds[idx % optionIds.length]],
            });
          })
      )
    );
    await allResultsReceived;
    const voteDurationMs = performance.now() - voteStart;
    const cpuDelta = process.cpuUsage(cpuBefore);
    const voteErrors = ackResults.filter((ok) => !ok).length;
    const mem = process.memoryUsage();

    console.log(
      `[PERF v0.7][N=${participantCount}] Join=${joinDurationMs.toFixed(1)}ms | WSConnect=${wsConnectMs.toFixed(1)}ms | Vote+DB+Broadcast=${voteDurationMs.toFixed(1)}ms | PresenterUpdates=${presenterResultCount} | Errors=${voteErrors} | CPU=${((cpuDelta.user + cpuDelta.system) / 1000).toFixed(1)}ms | RSS=${(mem.rss / 1024 / 1024).toFixed(1)}MB | Heap=${(mem.heapUsed / 1024 / 1024).toFixed(1)}MB`
    );

    expect(voteErrors).toBe(0);
    for (const s of sockets) s.disconnect();
    presenterSocket.disconnect();
  }

  it('1. Benchmark: 10 simultaneous participants', async () => {
    await runLoadTier(10);
  }, 15000);

  it('2. Benchmark: 50 simultaneous participants', async () => {
    await runLoadTier(50);
  }, 25000);

  it('3. Benchmark: 100 simultaneous participants', async () => {
    await runLoadTier(100);
  }, 40000);

  it('4. Benchmark: 3 simultaneous independent sessions (20 participants each = 60 total)', async () => {
    clearAllRateLimits();
    const sessionInfos = await Promise.all(
      [1, 2, 3].map(async (idx) => {
        const pRes = await request(server)
          .post('/api/presentations')
          .set('Authorization', `Bearer ${presenterToken}`)
          .send({ title: `MultiSession ${idx}` });
        const presId = pRes.body.presentation.id as string;
        createdPresIds.push(presId);

        const qRes = await request(server)
          .post(`/api/presentations/${presId}/questions`)
          .set('Authorization', `Bearer ${presenterToken}`)
          .send({
            type: 'TRUE_FALSE',
            questionText: `MS ${idx} Q`,
            options: [{ text: 'True' }, { text: 'False' }],
          });
        const questionId = qRes.body.question.id as string;
        const optId = qRes.body.question.options[0].id as string;

        const sessRes = await request(server)
          .post(`/api/presentations/${presId}/sessions/start`)
          .set('Authorization', `Bearer ${presenterToken}`)
          .send({ startImmediately: true });
        return {
          sessionId: sessRes.body.session.id as string,
          sessionCode: sessRes.body.session.sessionCode as string,
          questionId,
          optId,
        };
      })
    );

    const start = performance.now();
    // Join 20 participants per session (with rate-limit reset per simulated session IP group)
    const sessionJoins = [];
    for (const info of sessionInfos) {
      clearAllRateLimits();
      const joins = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          request(server).post('/api/sessions/join').send({
            sessionCode: info.sessionCode,
            displayName: `MSUser_${i}`,
          })
        )
      );
      sessionJoins.push({ info, joins });
    }

    const perSessionTotals = await Promise.all(
      sessionJoins.map(async ({ info, joins }) => {
        const sockets = await Promise.all(
          joins.map((r) =>
            connectLive(serverUrl, {
              role: 'PARTICIPANT',
              participantToken: r.body.participantToken,
              sessionCode: info.sessionCode,
            })
          )
        );
        const acks = await Promise.all(
          sockets.map(
            (s) =>
              new Promise<boolean>((resolve) => {
                s.once(WS_EVENTS.RESPONSE_ACK, (a: ResponseAckPayload) => resolve(a.success));
                s.once(WS_EVENTS.RESPONSE_ERROR, () => resolve(false));
                s.emit(WS_EVENTS.RESPONSE_SUBMIT, {
                  sessionId: info.sessionId,
                  questionId: info.questionId,
                  optionIds: [info.optId],
                });
              })
          )
        );
        for (const s of sockets) s.disconnect();
        return acks.filter(Boolean).length;
      })
    );
    const totalMs = performance.now() - start;
    console.log(
      `[PERF v0.7][3 Concurrent Sessions x 20] Completed in ${totalMs.toFixed(1)}ms | AckCounts=${perSessionTotals.join(',')}`
    );
    expect(perSessionTotals).toEqual([20, 20, 20]);
  }, 40000);
});
