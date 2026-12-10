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
  PresentationStateSyncPayload,
  QuestionChangedPayload,
  ResultsUpdatedPayload,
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

function waitForEvent<T>(socket: Socket, event: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout waiting for ${event}`)), timeoutMs);
    socket.once(event, (payload: T) => {
      clearTimeout(t);
      resolve(payload);
    });
  });
}

describe('PulseVote v0.7 End-to-End Real-Time & Feature Regression Tests', () => {
  let server: http.Server;
  let serverUrl: string;

  let presenterAToken = '';
  let presenterAId = '';
  let presenterBToken = '';
  let presenterBId = '';

  let presAId = '';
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
      name: 'E2E Presenter A',
      email: `e2e-a-${ts}@pulsevote.dev`,
      password: 'Password123!',
    });
    presenterAToken = regA.body.token;
    presenterAId = regA.body.user.id;

    const regB = await request(server).post('/api/auth/register').send({
      name: 'E2E Presenter B',
      email: `e2e-b-${ts}@pulsevote.dev`,
      password: 'Password123!',
    });
    presenterBToken = regB.body.token;
    presenterBId = regB.body.user.id;
  });

  afterAll(async () => {
    for (const pid of createdPresIds) {
      await prisma.presentation.delete({ where: { id: pid } }).catch(() => {});
    }
    if (presenterAId) await prisma.user.delete({ where: { id: presenterAId } }).catch(() => {});
    if (presenterBId) await prisma.user.delete({ where: { id: presenterBId } }).catch(() => {});
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('1. Full Presentation & Question Authoring Regression (create, edit, reorder, delete, reload)', async () => {
    const createPres = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({ title: 'E2E Master Deck', description: 'Initial' });
    expect(createPres.status).toBe(201);
    presAId = createPres.body.presentation.id;
    createdPresIds.push(presAId);

    const editPres = await request(server)
      .put(`/api/presentations/${presAId}`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({ title: 'E2E Master Deck Updated' });
    expect(editPres.status).toBe(200);

    const qTypes = [
      { type: 'MULTIPLE_CHOICE', questionText: 'MC Q', options: [{ text: 'A' }, { text: 'B' }] },
      { type: 'WORD_CLOUD', questionText: 'WC Q' },
      { type: 'OPEN_TEXT', questionText: 'Open Q' },
      { type: 'TRUE_FALSE', questionText: 'TF Q', options: [{ text: 'True' }, { text: 'False' }] },
      { type: 'RATING', questionText: 'Rate Q', settings: { scaleMax: 5 } },
      { type: 'Q_AND_A', questionText: 'QnA Q' },
      { type: 'POLL', questionText: 'Temp Poll', options: [{ text: 'X' }, { text: 'Y' }] },
    ];

    const qIds: string[] = [];
    for (const q of qTypes) {
      const r = await request(server)
        .post(`/api/presentations/${presAId}/questions`)
        .set('Authorization', `Bearer ${presenterAToken}`)
        .send(q);
      expect(r.status).toBe(201);
      qIds.push(r.body.question.id);
    }

    // Delete the temp poll (last item) and reorder remaining
    const delRes = await request(server)
      .delete(`/api/presentations/${presAId}/questions/${qIds[6]}`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(delRes.status).toBe(200);

    const reorderedIds = [qIds[1], qIds[0], qIds[2], qIds[3], qIds[4], qIds[5]];
    const reorderRes = await request(server)
      .put(`/api/presentations/${presAId}/questions/reorder`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({ questionIds: reorderedIds });
    expect(reorderRes.status).toBe(200);

    const reloadRes = await request(server)
      .get(`/api/presentations/${presAId}/questions`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(reloadRes.status).toBe(200);
    expect(reloadRes.body.questions.map((q: { id: string }) => q.id)).toEqual(reorderedIds);
  });

  it('2. Full Live Session E2E: QR, multi-join, disconnect/reconnect, pause/resume, session isolation, end & export', async () => {
    clearAllRateLimits();
    // Create Session A (from presAId) and Session B (for isolation check)
    const pB = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${presenterBToken}`)
      .send({ title: 'Isolated Deck B' });
    presBId = pB.body.presentation.id;
    createdPresIds.push(presBId);

    await request(server)
      .post(`/api/presentations/${presBId}/questions`)
      .set('Authorization', `Bearer ${presenterBToken}`)
      .send({ type: 'POLL', questionText: 'Deck B Poll', options: [{ text: '1' }, { text: '2' }] });

    const startA = await request(server)
      .post(`/api/presentations/${presAId}/sessions/start`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({ startImmediately: false });
    expect(startA.status).toBe(201);
    const sessionAId = startA.body.session.id;
    const codeA = startA.body.session.sessionCode;
    expect(startA.body.session.qrCodeDataUrl).toContain('data:image/png;base64');

    const startB = await request(server)
      .post(`/api/presentations/${presBId}/sessions/start`)
      .set('Authorization', `Bearer ${presenterBToken}`)
      .send({ startImmediately: true });
    const sessionBId = startB.body.session.id;
    const codeB = startB.body.session.sessionCode;

    // QR lookup
    const qrLookup = await request(server).get(`/api/sessions/code/${codeA}`);
    expect(qrLookup.status).toBe(200);
    expect(qrLookup.body.session.sessionCode).toBe(codeA);

    // Simultaneous join of 3 participants into A + 1 into B
    const [j1, j2, j3, jB] = await Promise.all([
      request(server).post('/api/sessions/join').send({ sessionCode: codeA, displayName: 'Alice' }),
      request(server).post('/api/sessions/join').send({ sessionCode: codeA, displayName: 'Bob' }),
      request(server).post('/api/sessions/join').send({ sessionCode: codeA, displayName: 'Carol' }),
      request(server).post('/api/sessions/join').send({ sessionCode: codeB, displayName: 'DaveB' }),
    ]);

    let presASocket = await connectLive(serverUrl, {
      role: 'PRESENTER',
      token: presenterAToken,
      sessionId: sessionAId,
    });
    const presBSocket = await connectLive(serverUrl, {
      role: 'PRESENTER',
      token: presenterBToken,
      sessionId: sessionBId,
    });

    let p1Socket = await connectLive(serverUrl, {
      role: 'PARTICIPANT',
      participantToken: j1.body.participantToken,
      sessionCode: codeA,
    });
    const p2Socket = await connectLive(serverUrl, {
      role: 'PARTICIPANT',
      participantToken: j2.body.participantToken,
      sessionCode: codeA,
    });
    const p3Socket = await connectLive(serverUrl, {
      role: 'PARTICIPANT',
      participantToken: j3.body.participantToken,
      sessionCode: codeA,
    });
    const pBSocket = await connectLive(serverUrl, {
      role: 'PARTICIPANT',
      participantToken: jB.body.participantToken,
      sessionCode: codeB,
    });

    // Ensure Session B does NOT receive Session A events
    let leakedToB = false;
    pBSocket.on(WS_EVENTS.SESSION_STARTED, () => {
      leakedToB = true;
    });
    presBSocket.on(WS_EVENTS.RESULTS_UPDATED, () => {
      leakedToB = true;
    });

    // Activate Session A
    const startedProm = waitForEvent(p1Socket, WS_EVENTS.SESSION_STARTED);
    presASocket.emit(WS_EVENTS.START_PRESENTATION, { sessionId: sessionAId });
    await startedProm;

    // Fetch current question (Q0 = Word Cloud)
    const syncProm = waitForEvent<PresentationStateSyncPayload>(
      presASocket,
      WS_EVENTS.PRESENTATION_STATE_SYNC
    );
    presASocket.emit(WS_EVENTS.REQUEST_STATE_SYNC);
    const syncState = await syncProm;
    const wcQId = syncState.currentQuestion!.id;

    // Simultaneous Word Cloud submissions
    const ack1 = waitForEvent<ResponseAckPayload>(p1Socket, WS_EVENTS.RESPONSE_ACK);
    const ack2 = waitForEvent<ResponseAckPayload>(p2Socket, WS_EVENTS.RESPONSE_ACK);
    const ack3 = waitForEvent<ResponseAckPayload>(p3Socket, WS_EVENTS.RESPONSE_ACK);
    p1Socket.emit(WS_EVENTS.RESPONSE_SUBMIT, { sessionId: sessionAId, questionId: wcQId, textResponse: 'Fast' });
    p2Socket.emit(WS_EVENTS.RESPONSE_SUBMIT, { sessionId: sessionAId, questionId: wcQId, textResponse: 'fast!' });
    p3Socket.emit(WS_EVENTS.RESPONSE_SUBMIT, { sessionId: sessionAId, questionId: wcQId, textResponse: 'Reliable' });
    await Promise.all([ack1, ack2, ack3]);

    // Duplicate submission rejected
    const dupErrProm = waitForEvent<{ error: string }>(p1Socket, WS_EVENTS.RESPONSE_ERROR);
    p1Socket.emit(WS_EVENTS.RESPONSE_SUBMIT, { sessionId: sessionAId, questionId: wcQId, textResponse: 'Again' });
    const dupErr = await dupErrProm;
    expect(dupErr.error).toContain('already submitted');

    // Participant disconnect & reconnect
    p1Socket.disconnect();
    await new Promise((r) => setTimeout(r, 80));
    p1Socket = await connectLive(serverUrl, {
      role: 'PARTICIPANT',
      participantToken: j1.body.participantToken,
      sessionCode: codeA,
    });
    const p1ResyncProm = waitForEvent<PresentationStateSyncPayload>(
      p1Socket,
      WS_EVENTS.PRESENTATION_STATE_SYNC
    );
    p1Socket.emit(WS_EVENTS.REQUEST_STATE_SYNC);
    const p1Resync = await p1ResyncProm;
    expect(p1Resync.status).toBe('ACTIVE');
    expect(p1Resync.connectedParticipants).toBe(3);

    // Presenter disconnect & reconnect
    presASocket.disconnect();
    await new Promise((r) => setTimeout(r, 80));
    presASocket = await connectLive(serverUrl, {
      role: 'PRESENTER',
      token: presenterAToken,
      sessionId: sessionAId,
    });
    const presResyncProm = waitForEvent<PresentationStateSyncPayload>(
      presASocket,
      WS_EVENTS.PRESENTATION_STATE_SYNC
    );
    presASocket.emit(WS_EVENTS.REQUEST_STATE_SYNC);
    const presResync = await presResyncProm;
    expect(presResync.presenterConnected).toBe(true);

    // Pause -> reject submission -> Resume -> accept submission on Q1 (MC)
    const pauseProm = waitForEvent(p1Socket, WS_EVENTS.SESSION_PAUSED);
    presASocket.emit(WS_EVENTS.PAUSE_SESSION, { sessionId: sessionAId });
    await pauseProm;

    const nextProm = waitForEvent<QuestionChangedPayload>(presASocket, WS_EVENTS.QUESTION_CHANGED);
    presASocket.emit(WS_EVENTS.NEXT_QUESTION, { sessionId: sessionAId });
    const nextQ = await nextProm;
    const mcQId = nextQ.currentQuestion!.id;
    const mcOpt1 = nextQ.currentQuestion!.options[0].id;

    const pausedErrProm = waitForEvent<{ error: string }>(p1Socket, WS_EVENTS.RESPONSE_ERROR);
    p1Socket.emit(WS_EVENTS.RESPONSE_SUBMIT, { sessionId: sessionAId, questionId: mcQId, optionIds: [mcOpt1] });
    const pausedErr = await pausedErrProm;
    expect(pausedErr.error).toContain('paused');

    const resumeProm = waitForEvent(p1Socket, WS_EVENTS.SESSION_RESUMED);
    presASocket.emit(WS_EVENTS.RESUME_SESSION, { sessionId: sessionAId });
    await resumeProm;

    const resUpdatedProm = waitForEvent<ResultsUpdatedPayload>(presASocket, WS_EVENTS.RESULTS_UPDATED);
    p1Socket.emit(WS_EVENTS.RESPONSE_SUBMIT, { sessionId: sessionAId, questionId: mcQId, optionIds: [mcOpt1] });
    const mcResult = await resUpdatedProm;
    expect(mcResult.summary.totalResponses).toBe(1);

    // End Session A -> post-termination submission rejected
    const endedProm = waitForEvent(p1Socket, WS_EVENTS.SESSION_ENDED);
    presASocket.emit(WS_EVENTS.END_SESSION, { sessionId: sessionAId });
    await endedProm;

    const postEndHttp = await request(server)
      .post(`/api/sessions/${sessionAId}/responses`)
      .set('x-participant-token', j2.body.participantToken)
      .send({ questionId: mcQId, optionIds: [mcOpt1] });
    expect(postEndHttp.status).toBe(409);

    // Verify historical results & CSV/JSON exports
    const histRes = await request(server)
      .get(`/api/sessions/${sessionAId}/results`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.session.totalResponses).toBe(4);

    const csvRes = await request(server)
      .get(`/api/sessions/${sessionAId}/export?format=csv`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('E2E Master Deck Updated');

    const jsonRes = await request(server)
      .get(`/api/sessions/${sessionAId}/export?format=json`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(jsonRes.status).toBe(200);

    expect(leakedToB).toBe(false);

    presASocket.disconnect();
    presBSocket.disconnect();
    p1Socket.disconnect();
    p2Socket.disconnect();
    p3Socket.disconnect();
    pBSocket.disconnect();
  });
});
