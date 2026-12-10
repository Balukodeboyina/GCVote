import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import http from 'http';
import { io as ioc, Socket } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { SocketManager } from '../src/sockets/index.js';
import { prisma } from '../src/models/prisma.js';
import { clearAllRateLimits } from '../src/middleware/rateLimit.js';
import { WS_EVENTS, QuestionChangedPayload } from '@pulsevote/shared';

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

describe('PulseVote v0.8 Phase 3 – Content Slides Tests', () => {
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
      name: 'Content Presenter',
      email: `content-${Date.now()}@pulsevote.dev`,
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

  it('1. Creates CONTENT_SLIDE, navigates between content and interactive slides, and blocks votes on content slides', async () => {
    const deck = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Content + Poll Deck' });
    presId = deck.body.presentation.id;

    const cSlide = await request(server)
      .post(`/api/presentations/${presId}/questions`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'CONTENT_SLIDE',
        questionText: 'Welcome to Q4 Town Hall',
        settings: {
          bodyText: 'Agenda:\n- Company milestones\n- Product roadmap',
          imageUrl: 'https://example.com/banner.png',
          layout: 'IMAGE_TOP',
        },
      });
    expect(cSlide.status).toBe(201);
    const cSlideId = cSlide.body.question.id;

    const pSlide = await request(server)
      .post(`/api/presentations/${presId}/questions`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'POLL',
        questionText: 'How excited are you?',
        options: [{ text: 'Very' }, { text: 'Extremely' }],
      });
    expect(pSlide.status).toBe(201);

    const startRes = await request(server)
      .post(`/api/presentations/${presId}/sessions/start`)
      .set('Authorization', `Bearer ${token}`)
      .send({ startImmediately: true });
    const sessionId = startRes.body.session.id;
    const sessionCode = startRes.body.session.sessionCode;

    const joinRes = await request(server).post('/api/sessions/join').send({
      sessionCode,
      displayName: 'Attendee',
    });
    const pToken = joinRes.body.participantToken;

    const presSocket = await connectLive(serverUrl, {
      role: 'PRESENTER',
      token,
      sessionId,
    });
    const pSocket = await connectLive(serverUrl, {
      role: 'PARTICIPANT',
      participantToken: pToken,
      sessionCode,
    });

    // Reject response submission to CONTENT_SLIDE
    const badSubmit = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', pToken)
      .send({ questionId: cSlideId, textResponse: 'Trying to vote on info slide' });
    expect(badSubmit.status).toBe(400);
    expect(badSubmit.body.error).toContain('informational only');

    // Navigate forward to POLL and back to CONTENT_SLIDE
    const nextProm = waitForEvent<QuestionChangedPayload>(pSocket, WS_EVENTS.QUESTION_CHANGED);
    presSocket.emit(WS_EVENTS.NEXT_QUESTION, { sessionId });
    const nextEvt = await nextProm;
    expect(nextEvt.currentQuestion?.type).toBe('POLL');

    const prevProm = waitForEvent<QuestionChangedPayload>(pSocket, WS_EVENTS.QUESTION_CHANGED);
    presSocket.emit(WS_EVENTS.PREVIOUS_QUESTION, { sessionId });
    const prevEvt = await prevProm;
    expect(prevEvt.currentQuestion?.type).toBe('CONTENT_SLIDE');
    expect(prevEvt.currentQuestion?.settings.bodyText).toContain('Company milestones');
    expect(prevEvt.currentQuestion?.settings.imageUrl).toBe('https://example.com/banner.png');

    pSocket.disconnect();
    presSocket.disconnect();
  });
});
