import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import http from 'http';
import jwt from 'jsonwebtoken';
import { io as ioc, Socket } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { SocketManager } from '../src/sockets/index.js';
import { prisma } from '../src/models/prisma.js';
import { ENV } from '../src/config/env.js';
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

describe('PulseVote v0.7 Security, Auth & Authorization Tests', () => {
  let server: http.Server;
  let serverUrl: string;

  let userAToken = '';
  let userAId = '';
  let userBToken = '';
  let userBId = '';

  let presAId = '';
  let mcQId = '';
  let optA1 = '';
  let optA2 = '';
  let qnaQId = '';
  let openQId = '';
  let sessionId = '';
  let sessionCode = '';

  let p1Token = '';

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
      name: 'Sec Presenter A',
      email: `sec-a-${ts}@pulsevote.dev`,
      password: 'Password123!',
    });
    userAToken = regA.body.token;
    userAId = regA.body.user.id;

    const regB = await request(server).post('/api/auth/register').send({
      name: 'Sec Presenter B',
      email: `sec-b-${ts}@pulsevote.dev`,
      password: 'Password123!',
    });
    userBToken = regB.body.token;
    userBId = regB.body.user.id;

    const pRes = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: 'Security Audit Deck' });
    presAId = pRes.body.presentation.id;

    const mcRes = await request(server)
      .post(`/api/presentations/${presAId}/questions`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        type: 'MULTIPLE_CHOICE',
        questionText: 'Pick one',
        options: [{ text: 'Alpha' }, { text: 'Beta' }],
      });
    mcQId = mcRes.body.question.id;
    optA1 = mcRes.body.question.options[0].id;
    optA2 = mcRes.body.question.options[1].id;

    const qnaRes = await request(server)
      .post(`/api/presentations/${presAId}/questions`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ type: 'Q_AND_A', questionText: 'Ask anything' });
    qnaQId = qnaRes.body.question.id;

    const openRes = await request(server)
      .post(`/api/presentations/${presAId}/questions`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ type: 'OPEN_TEXT', questionText: 'Comments' });
    openQId = openRes.body.question.id;

    const sessRes = await request(server)
      .post(`/api/presentations/${presAId}/sessions/start`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ startImmediately: true });
    sessionId = sessRes.body.session.id;
    sessionCode = sessRes.body.session.sessionCode;

    const joinRes = await request(server).post('/api/sessions/join').send({
      sessionCode,
      displayName: 'Participant One',
    });
    p1Token = joinRes.body.participantToken;
  });

  afterAll(async () => {
    if (presAId) {
      await prisma.presentation.delete({ where: { id: presAId } }).catch(() => {});
    }
    if (userAId) await prisma.user.delete({ where: { id: userAId } }).catch(() => {});
    if (userBId) await prisma.user.delete({ where: { id: userBId } }).catch(() => {});
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('1. Sets HTTP security headers and disables X-Powered-By', async () => {
    const res = await request(server).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=()');
  });

  it('2. Handles malformed JSON and oversized payloads without stack traces', async () => {
    const badJson = await request(server)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "broken"');
    expect(badJson.status).toBe(400);
    expect(badJson.body.error).toBe('Malformed JSON request body.');
    expect(JSON.stringify(badJson.body)).not.toContain('SyntaxError');

    const huge = 'x'.repeat(120 * 1024);
    const bigRes = await request(server)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: huge });
    expect(bigRes.status).toBe(413);
    expect(bigRes.body.error).toBe('Request payload too large.');
  });

  it('3. Rejects missing, tampered, and expired JWTs', async () => {
    const noJwt = await request(server).get('/api/presentations');
    expect(noJwt.status).toBe(401);

    const badJwt = await request(server)
      .get('/api/presentations')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(badJwt.status).toBe(401);

    const expiredJwt = jwt.sign({ userId: userAId, email: 'x@y.com' }, ENV.JWT_SECRET, {
      expiresIn: '-10s',
    });
    const expRes = await request(server)
      .get('/api/presentations')
      .set('Authorization', `Bearer ${expiredJwt}`);
    expect(expRes.status).toBe(401);
  });

  it('4. Enforces strict cross-user ownership isolation across presentations, sessions & analytics', async () => {
    const r1 = await request(server)
      .get(`/api/presentations/${presAId}`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(r1.status).toBe(403);

    const r2 = await request(server)
      .put(`/api/presentations/${presAId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ title: 'Hijacked' });
    expect(r2.status).toBe(403);

    const r3 = await request(server)
      .delete(`/api/presentations/${presAId}`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(r3.status).toBe(403);

    const r4 = await request(server)
      .get(`/api/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(r4.status).toBe(403);

    const r5 = await request(server)
      .post(`/api/sessions/${sessionId}/pause`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(r5.status).toBe(403);

    const r6 = await request(server)
      .get(`/api/sessions/${sessionId}/export?format=csv`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(r6.status).toBe(403);
  });

  it('5. Rejects participant attempting presenter REST endpoints', async () => {
    const res1 = await request(server)
      .post(`/api/sessions/${sessionId}/end`)
      .set('Authorization', `Bearer ${p1Token}`);
    expect(res1.status).toBe(401);

    const res2 = await request(server)
      .patch(`/api/sessions/${sessionId}/visibility`)
      .set('x-participant-token', p1Token)
      .send({ resultsVisible: false });
    expect(res2.status).toBe(401);
  });

  it('6. Validates participant join, invalid code, rejoin, and forged token', async () => {
    const inv = await request(server).post('/api/sessions/join').send({
      sessionCode: 'ZZZZ99',
      displayName: 'Bob',
    });
    expect(inv.status).toBe(404);

    const rejoinOk = await request(server).post('/api/sessions/join').send({
      sessionCode,
      displayName: 'Participant One Renamed',
      participantToken: p1Token,
    });
    expect(rejoinOk.status).toBe(200);
    expect(rejoinOk.body.rejoined).toBe(true);

    const rejoinBad = await request(server).post('/api/sessions/join').send({
      sessionCode,
      displayName: 'Spoofer',
      participantToken: 'a'.repeat(32),
    });
    expect(rejoinBad.status).toBe(401);
  });

  it('7. Neutralizes SQLi search payloads and strips XSS payloads', async () => {
    const xssRes = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({
        questionId: openQId,
        textResponse: '<script>alert("xss")</script>Hello <b>World</b>',
      });
    expect(xssRes.status).toBe(201);

    const searchRes = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${openQId}/open-text?search=${encodeURIComponent("' OR 1=1 --")}`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.items.length).toBe(0);

    const allRes = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${openQId}/open-text`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(allRes.status).toBe(200);
    expect(allRes.body.items[0].text).toBe('Hello World');
  });

  it('8. Prevents WS result leakage when resultsVisible=false & excludes hidden Q&A from participants', async () => {
    const presenterSocket = await connectLive(serverUrl, {
      role: 'PRESENTER',
      token: userAToken,
      sessionId,
    });
    const p1Socket = await connectLive(serverUrl, {
      role: 'PARTICIPANT',
      participantToken: p1Token,
      sessionCode,
    });

    // Hide results and wait for visibility broadcast before attaching listener
    const visProm = new Promise<void>((resolve) => {
      p1Socket.once(WS_EVENTS.RESULTS_VISIBILITY_UPDATED, () => resolve());
    });
    await request(server)
      .patch(`/api/sessions/${sessionId}/visibility`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ resultsVisible: false, revealAfterVote: false });
    await visProm;
    await new Promise((r) => setTimeout(r, 50));

    let p1ReceivedResults = false;
    p1Socket.on(WS_EVENTS.RESULTS_UPDATED, () => {
      p1ReceivedResults = true;
    });

    const presenterResProm = new Promise<ResultsUpdatedPayload>((resolve) => {
      presenterSocket.once(WS_EVENTS.RESULTS_UPDATED, resolve);
    });

    // Submit MC vote
    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: mcQId, optionIds: [optA1] });

    const presEvt = await presenterResProm;
    expect(presEvt.summary.totalResponses).toBe(1);

    // Wait briefly to confirm participant did NOT receive RESULTS_UPDATED
    await new Promise((r) => setTimeout(r, 120));
    expect(p1ReceivedResults).toBe(false);

    // Q&A hidden item exclusion check
    const q1 = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: qnaQId, textResponse: 'Secret hidden question' });
    const hiddenId = q1.body.responseId;

    await request(server)
      .patch(`/api/sessions/${sessionId}/qna/${hiddenId}/moderate`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ isHidden: true });

    const p1QnaProm = new Promise<ResultsUpdatedPayload>((resolve) => {
      p1Socket.once(WS_EVENTS.RESULTS_UPDATED, resolve);
    });

    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: qnaQId, textResponse: 'Visible question' });

    const p1QnaEvt = await p1QnaProm;
    const texts = (p1QnaEvt.summary.qnaQuestions || []).map((q) => q.questionText);
    expect(texts).toContain('Visible question');
    expect(texts).not.toContain('Secret hidden question');

    // Invalid WS moderation payload rejected cleanly
    const errProm = new Promise<{ error: string }>((resolve) => {
      presenterSocket.once(WS_EVENTS.EVENT_ERROR, resolve);
    });
    presenterSocket.emit(WS_EVENTS.QNA_MODERATE, { responseId: 'not-a-uuid' });
    const errEvt = await errProm;
    expect(errEvt.error).toContain('Invalid');

    presenterSocket.disconnect();
    p1Socket.disconnect();

    // Verify optA2 unused warning avoided
    expect(optA2).toBeTruthy();
  });

  it('9. Enforces rate limiting (429 + Retry-After) on auth endpoints', async () => {
    clearAllRateLimits();
    let hit429 = false;
    let retryAfter = '';
    for (let i = 0; i < 65; i++) {
      const r = await request(server)
        .post('/api/auth/login')
        .send({ email: 'nobody@pulsevote.dev', password: 'wrongpassword' });
      if (r.status === 429) {
        hit429 = true;
        retryAfter = r.headers['retry-after'];
        break;
      }
    }
    expect(hit429).toBe(true);
    expect(Number(retryAfter)).toBeGreaterThanOrEqual(1);
    clearAllRateLimits();
  });
});
