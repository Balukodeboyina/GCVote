import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import http from 'http';
import jwt from 'jsonwebtoken';
import { io as ClientIO, Socket as ClientSocket } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { SocketManager } from '../src/sockets/index.js';
import { prisma } from '../src/models/prisma.js';
import { ENV } from '../src/config/env.js';
import {
  WS_EVENTS,
  PresentationStateSyncPayload,
  QuestionChangedPayload,
  ParticipantPresencePayload,
  ParticipantCountPayload,
  SessionLifecyclePayload,
} from '@pulsevote/shared';

function connectLiveSocket(
  serverUrl: string,
  auth: Record<string, unknown>
): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const socket = ClientIO(`${serverUrl}/live`, {
      auth,
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error('Socket connection timed out'));
    }, 5000);

    socket.on('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on('connect_error', (err) => {
      clearTimeout(timer);
      socket.disconnect();
      reject(err);
    });
  });
}

function waitForEvent<T>(socket: ClientSocket, event: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for event "${event}"`));
    }, timeoutMs);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

describe('PulseVote v0.4 Real-Time Engine Tests', () => {
  let server: http.Server;
  let serverUrl: string;

  let presenterAToken: string;
  let presenterBToken: string;
  let presAId: string;
  let presBId: string;
  let questionIdsA: string[] = [];
  let question1OptionId: string;
  let sessionAId: string;
  let sessionACode: string;
  let sessionBId: string;
  let sessionBCode: string;

  let participant1Token: string;
  let participant2Token: string;
  let participantBToken: string;

  const userA = {
    name: 'RT Presenter Alice',
    email: `rt_alice_${Date.now()}@example.com`,
    password: 'password123',
  };
  const userB = {
    name: 'RT Presenter Bob',
    email: `rt_bob_${Date.now()}@example.com`,
    password: 'password123',
  };

  beforeAll(async () => {
    const app = createApp();
    server = http.createServer(app);
    SocketManager.getInstance().init(server, 'http://localhost:5173');

    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        const addr = server.address();
        if (addr && typeof addr !== 'string') {
          serverUrl = `http://localhost:${addr.port}`;
        }
        resolve();
      });
    });

    // Register Presenters A and B
    const regA = await request(server).post('/api/auth/register').send(userA);
    presenterAToken = regA.body.token;

    const regB = await request(server).post('/api/auth/register').send(userB);
    presenterBToken = regB.body.token;

    // Create Presentations
    const pA = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({ title: 'Realtime Architecture Keynote' });
    presAId = pA.body.presentation.id;

    const pB = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${presenterBToken}`)
      .send({ title: 'Independent Session B' });
    presBId = pB.body.presentation.id;

    // Add 3 ordered questions to Presentation A
    for (let i = 0; i < 3; i++) {
      const qRes = await request(server)
        .post(`/api/presentations/${presAId}/questions`)
        .set('Authorization', `Bearer ${presenterAToken}`)
        .send({
          type: 'MULTIPLE_CHOICE',
          questionText: `Question ${i + 1}: Live Sync Test?`,
          options: [
            { text: 'Option Alpha', isCorrect: true },
            { text: 'Option Beta', isCorrect: false },
          ],
        });
      questionIdsA.push(qRes.body.question.id);
      if (i === 1) {
        question1OptionId = qRes.body.question.options[0].id;
      }
    }

    // Start Session A (WAITING) and Session B (ACTIVE)
    const sA = await request(server)
      .post(`/api/presentations/${presAId}/sessions/start`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({ startImmediately: false });
    sessionAId = sA.body.session.id;
    sessionACode = sA.body.session.sessionCode;

    const sB = await request(server)
      .post(`/api/presentations/${presBId}/sessions/start`)
      .set('Authorization', `Bearer ${presenterBToken}`)
      .send({ startImmediately: true });
    sessionBId = sB.body.session.id;
    sessionBCode = sB.body.session.sessionCode;

    // Join Participants 1 & 2 into Session A, and Participant B into Session B
    const j1 = await request(server)
      .post('/api/sessions/join')
      .send({ sessionCode: sessionACode, displayName: 'Alice P1' });
    participant1Token = j1.body.participantToken;

    const j2 = await request(server)
      .post('/api/sessions/join')
      .send({ sessionCode: sessionACode, displayName: 'Bob P2' });
    participant2Token = j2.body.participantToken;

    const jB = await request(server)
      .post('/api/sessions/join')
      .send({ sessionCode: sessionBCode, displayName: 'Charlie Session B' });
    participantBToken = jB.body.participantToken;
  });

  afterAll(async () => {
    try {
      await prisma.user.deleteMany({
        where: { email: { in: [userA.email, userB.email] } },
      });
    } catch {
      // ignore cleanup errors
    }

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  describe('1. WebSocket Authentication & Unauthorized Connection Rejection', () => {
    it('rejects connection without auth credentials', async () => {
      await expect(connectLiveSocket(serverUrl, {})).rejects.toThrow(/Unauthorized/i);
    });

    it('rejects presenter connection with expired or invalid JWT', async () => {
      const expiredToken = jwt.sign(
        { userId: 'fake-id', email: 'fake@example.com' },
        ENV.JWT_SECRET,
        { expiresIn: -10 }
      );
      await expect(
        connectLiveSocket(serverUrl, {
          role: 'PRESENTER',
          token: expiredToken,
          sessionId: sessionAId,
        })
      ).rejects.toThrow(/Unauthorized/i);
    });

    it('rejects presenter B from connecting to presenter A session', async () => {
      await expect(
        connectLiveSocket(serverUrl, {
          role: 'PRESENTER',
          token: presenterBToken,
          sessionId: sessionAId,
        })
      ).rejects.toThrow(/Forbidden/i);
    });

    it('rejects participant with forged/invalid participantToken', async () => {
      await expect(
        connectLiveSocket(serverUrl, {
          role: 'PARTICIPANT',
          participantToken: 'forged_token_1234567890abcdef',
          sessionCode: sessionACode,
        })
      ).rejects.toThrow(/Unauthorized/i);
    });

    it('authenticates valid presenter and valid participant and delivers initial state sync', async () => {
      const presenterSocket = await connectLiveSocket(serverUrl, {
        role: 'PRESENTER',
        token: presenterAToken,
        sessionId: sessionAId,
      });

      const syncPromise = waitForEvent<PresentationStateSyncPayload>(
        presenterSocket,
        WS_EVENTS.PRESENTATION_STATE_SYNC
      );
      presenterSocket.emit(WS_EVENTS.REQUEST_STATE_SYNC);
      const sync = await syncPromise;

      expect(sync.sessionId).toBe(sessionAId);
      expect(sync.status).toBe('WAITING');
      expect(sync.totalQuestions).toBe(3);
      expect(sync.currentQuestionIndex).toBe(0);
      expect(sync.currentQuestion?.id).toBe(questionIdsA[0]);

      presenterSocket.disconnect();
    });
  });

  describe('2. Multi-Participant Presence, Join/Leave Notifications, Duplicate Tabs & Session Isolation', () => {
    it('broadcasts join, count updates, duplicate connection deduplication, and disconnect notifications', async () => {
      const presenterSocket = await connectLiveSocket(serverUrl, {
        role: 'PRESENTER',
        token: presenterAToken,
        sessionId: sessionAId,
      });

      // Connect Participant 1
      const p1JoinPromise = waitForEvent<ParticipantPresencePayload>(
        presenterSocket,
        WS_EVENTS.PARTICIPANT_CONNECTED
      );
      const count1Promise = waitForEvent<ParticipantCountPayload>(
        presenterSocket,
        WS_EVENTS.PARTICIPANT_COUNT_UPDATED
      );

      const p1Socket = await connectLiveSocket(serverUrl, {
        role: 'PARTICIPANT',
        participantToken: participant1Token,
        sessionCode: sessionACode,
      });

      const p1Join = await p1JoinPromise;
      const count1 = await count1Promise;
      expect(p1Join.displayName).toBe('Alice P1');
      expect(count1.connectedParticipants).toBe(1);

      // Duplicate tab for Participant 1 should NOT increment connectedParticipants
      const p1DuplicateTab = await connectLiveSocket(serverUrl, {
        role: 'PARTICIPANT',
        participantToken: participant1Token,
        sessionCode: sessionACode,
      });
      expect(SocketManager.getInstance().getConnectedParticipantCount(sessionAId)).toBe(1);

      // Connect Participant 2
      const count2Promise = waitForEvent<ParticipantCountPayload>(
        presenterSocket,
        WS_EVENTS.PARTICIPANT_COUNT_UPDATED
      );
      const p2Socket = await connectLiveSocket(serverUrl, {
        role: 'PARTICIPANT',
        participantToken: participant2Token,
        sessionCode: sessionACode,
      });
      const count2 = await count2Promise;
      expect(count2.connectedParticipants).toBe(2);

      // Connect Participant B to Session B (independent session)
      const pBSocket = await connectLiveSocket(serverUrl, {
        role: 'PARTICIPANT',
        participantToken: participantBToken,
        sessionCode: sessionBCode,
      });
      // Session A count must still be 2
      expect(SocketManager.getInstance().getConnectedParticipantCount(sessionAId)).toBe(2);
      expect(SocketManager.getInstance().getConnectedParticipantCount(sessionBId)).toBe(1);

      // Disconnect Participant 2 -> presenter gets PARTICIPANT_DISCONNECTED + count = 1
      const p2LeavePromise = waitForEvent<ParticipantPresencePayload>(
        presenterSocket,
        WS_EVENTS.PARTICIPANT_DISCONNECTED
      );
      p2Socket.disconnect();
      const p2Leave = await p2LeavePromise;
      expect(p2Leave.displayName).toBe('Bob P2');
      expect(p2Leave.connectedParticipants).toBe(1);

      p1Socket.disconnect();
      p1DuplicateTab.disconnect();
      pBSocket.disconnect();
      presenterSocket.disconnect();
    });
  });

  describe('3. Live Question Synchronization, Lifecycle Broadcasting, Security & Reconnection', () => {
    let presenterSocket: ClientSocket;
    let p1Socket: ClientSocket;
    let pBSocket: ClientSocket;

    beforeAll(async () => {
      presenterSocket = await connectLiveSocket(serverUrl, {
        role: 'PRESENTER',
        token: presenterAToken,
        sessionId: sessionAId,
      });
      p1Socket = await connectLiveSocket(serverUrl, {
        role: 'PARTICIPANT',
        participantToken: participant1Token,
        sessionCode: sessionACode,
      });
      pBSocket = await connectLiveSocket(serverUrl, {
        role: 'PARTICIPANT',
        participantToken: participantBToken,
        sessionCode: sessionBCode,
      });
    });

    afterAll(() => {
      presenterSocket?.disconnect();
      p1Socket?.disconnect();
      pBSocket?.disconnect();
    });

    it('broadcasts SESSION_STARTED (WAITING -> ACTIVE) to participants in Session A only', async () => {
      let sessionBReceivedEvent = false;
      pBSocket.once(WS_EVENTS.SESSION_STARTED, () => {
        sessionBReceivedEvent = true;
      });

      const startedPromise = waitForEvent<SessionLifecyclePayload>(
        p1Socket,
        WS_EVENTS.SESSION_STARTED
      );
      presenterSocket.emit(WS_EVENTS.START_PRESENTATION);
      const started = await startedPromise;

      expect(started.sessionId).toBe(sessionAId);
      expect(started.status).toBe('ACTIVE');
      expect(sessionBReceivedEvent).toBe(false);
    });

    it('broadcasts NEXT_QUESTION and PREVIOUS_QUESTION updates immediately and respects boundaries', async () => {
      // Move 0 -> 1
      const q1Promise = waitForEvent<QuestionChangedPayload>(p1Socket, WS_EVENTS.QUESTION_CHANGED);
      presenterSocket.emit(WS_EVENTS.NEXT_QUESTION);
      const q1 = await q1Promise;
      expect(q1.currentQuestionIndex).toBe(1);
      expect(q1.currentQuestion?.id).toBe(questionIdsA[1]);

      // Move 1 -> 2
      const q2Promise = waitForEvent<QuestionChangedPayload>(p1Socket, WS_EVENTS.QUESTION_CHANGED);
      presenterSocket.emit(WS_EVENTS.NEXT_QUESTION);
      const q2 = await q2Promise;
      expect(q2.currentQuestionIndex).toBe(2);
      expect(q2.currentQuestion?.id).toBe(questionIdsA[2]);

      // Boundary: Next at last question -> EVENT_ERROR
      const boundaryErrPromise = waitForEvent<{ error: string }>(
        presenterSocket,
        WS_EVENTS.EVENT_ERROR
      );
      presenterSocket.emit(WS_EVENTS.NEXT_QUESTION);
      const boundaryErr = await boundaryErrPromise;
      expect(boundaryErr.error).toContain('last question');

      // Move 2 -> 1 via PREVIOUS_QUESTION
      const prevPromise = waitForEvent<QuestionChangedPayload>(
        p1Socket,
        WS_EVENTS.QUESTION_CHANGED
      );
      presenterSocket.emit(WS_EVENTS.PREVIOUS_QUESTION);
      const prev = await prevPromise;
      expect(prev.currentQuestionIndex).toBe(1);
      expect(prev.currentQuestion?.id).toBe(questionIdsA[1]);
    });

    it('rejects unauthorized presenter actions from participants and invalid events', async () => {
      // Participant tries NEXT_QUESTION -> EVENT_ERROR
      const forbiddenPromise = waitForEvent<{ error: string }>(p1Socket, WS_EVENTS.EVENT_ERROR);
      p1Socket.emit(WS_EVENTS.NEXT_QUESTION);
      const forbidden = await forbiddenPromise;
      expect(forbidden.error).toContain('Forbidden');

      // Presenter sends out-of-bounds GO_TO_QUESTION
      const invalidIndexPromise = waitForEvent<{ error: string }>(
        presenterSocket,
        WS_EVENTS.EVENT_ERROR
      );
      presenterSocket.emit(WS_EVENTS.GO_TO_QUESTION, { questionIndex: 999 });
      const invalidIndex = await invalidIndexPromise;
      expect(invalidIndex.error).toContain('out of bounds');

      // Participant sends valid RESPONSE_SUBMIT -> RESPONSE_ACK
      const ackPromise = waitForEvent<{ success: boolean; questionId: string }>(
        p1Socket,
        WS_EVENTS.RESPONSE_ACK
      );
      p1Socket.emit(WS_EVENTS.RESPONSE_SUBMIT, {
        sessionId: sessionAId,
        questionId: questionIdsA[1],
        optionIds: [question1OptionId],
      });
      const ack = await ackPromise;
      expect(ack.success).toBe(true);
      expect(ack.questionId).toBe(questionIdsA[1]);

      // Participant tries RESPONSE_SUBMIT with spoofed sessionId -> RESPONSE_ERROR
      const spoofPromise = waitForEvent<{ error: string }>(p1Socket, WS_EVENTS.RESPONSE_ERROR);
      p1Socket.emit(WS_EVENTS.RESPONSE_SUBMIT, {
        sessionId: sessionBId,
        questionId: questionIdsA[1],
        textResponse: 'Spoofed',
      });
      const spoofErr = await spoofPromise;
      expect(spoofErr.error).toContain('Session ID mismatch');
    });

    it('broadcasts SESSION_PAUSED and SESSION_RESUMED', async () => {
      const pausePromise = waitForEvent<SessionLifecyclePayload>(p1Socket, WS_EVENTS.SESSION_PAUSED);
      presenterSocket.emit(WS_EVENTS.PAUSE_SESSION);
      const paused = await pausePromise;
      expect(paused.status).toBe('PAUSED');

      const resumePromise = waitForEvent<SessionLifecyclePayload>(
        p1Socket,
        WS_EVENTS.SESSION_RESUMED
      );
      presenterSocket.emit(WS_EVENTS.RESUME_SESSION);
      const resumed = await resumePromise;
      expect(resumed.status).toBe('ACTIVE');
    });

    it('synchronizes state after temporary disconnection and reconnection', async () => {
      // Disconnect P1 temporarily
      p1Socket.disconnect();

      // Presenter advances to question index 2 while P1 is disconnected
      const qPromise = waitForEvent<QuestionChangedPayload>(
        presenterSocket,
        WS_EVENTS.QUESTION_CHANGED
      );
      presenterSocket.emit(WS_EVENTS.NEXT_QUESTION);
      await qPromise;

      // Reconnect P1 and verify PRESENTATION_STATE_SYNC gives index 2
      p1Socket = await connectLiveSocket(serverUrl, {
        role: 'PARTICIPANT',
        participantToken: participant1Token,
        sessionCode: sessionACode,
      });

      const syncPromise = waitForEvent<PresentationStateSyncPayload>(
        p1Socket,
        WS_EVENTS.PRESENTATION_STATE_SYNC
      );
      p1Socket.emit(WS_EVENTS.REQUEST_STATE_SYNC);
      const sync = await syncPromise;

      expect(sync.status).toBe('ACTIVE');
      expect(sync.currentQuestionIndex).toBe(2);
      expect(sync.currentQuestion?.id).toBe(questionIdsA[2]);
    });

    it('broadcasts SESSION_ENDED and cleans up session connections', async () => {
      const endedPromise = waitForEvent<SessionLifecyclePayload>(p1Socket, WS_EVENTS.SESSION_ENDED);
      presenterSocket.emit(WS_EVENTS.END_SESSION);
      const ended = await endedPromise;
      expect(ended.status).toBe('ENDED');

      // Wait briefly for scheduled cleanup
      await new Promise((r) => setTimeout(r, 250));
      expect(SocketManager.getInstance().getConnectedParticipantCount(sessionAId)).toBe(0);
    });
  });

  describe('4. Performance & Multi-Participant Scale Benchmark (25 Simulated Participants)', () => {
    it('connects 25 concurrent participants, broadcasts question update, measures latency & memory', async () => {
      // Create a fresh presentation & active session for performance test
      const pPerf = await request(server)
        .post('/api/presentations')
        .set('Authorization', `Bearer ${presenterAToken}`)
        .send({ title: 'Perf Benchmark Presentation' });
      const perfPresId = pPerf.body.presentation.id;

      for (let i = 0; i < 2; i++) {
        await request(server)
          .post(`/api/presentations/${perfPresId}/questions`)
          .set('Authorization', `Bearer ${presenterAToken}`)
          .send({
            type: 'POLL',
            questionText: `Perf Q${i + 1}`,
            options: [{ text: 'Yes' }, { text: 'No' }],
          });
      }

      const sPerf = await request(server)
        .post(`/api/presentations/${perfPresId}/sessions/start`)
        .set('Authorization', `Bearer ${presenterAToken}`)
        .send({ startImmediately: true });
      const perfSessionId = sPerf.body.session.id;
      const perfSessionCode = sPerf.body.session.sessionCode;

      const presenterSock = await connectLiveSocket(serverUrl, {
        role: 'PRESENTER',
        token: presenterAToken,
        sessionId: perfSessionId,
      });

      // Register 25 participants via HTTP and connect all 25 via WebSocket
      const PARTICIPANT_COUNT = 25;
      const tokens: string[] = [];
      for (let i = 0; i < PARTICIPANT_COUNT; i++) {
        const j = await request(server)
          .post('/api/sessions/join')
          .send({ sessionCode: perfSessionCode, displayName: `PerfUser_${i + 1}` });
        tokens.push(j.body.participantToken);
      }

      const connStart = performance.now();
      const participantSockets = await Promise.all(
        tokens.map((pt) =>
          connectLiveSocket(serverUrl, {
            role: 'PARTICIPANT',
            participantToken: pt,
            sessionCode: perfSessionCode,
          })
        )
      );
      const totalConnMs = performance.now() - connStart;

      expect(participantSockets).toHaveLength(PARTICIPANT_COUNT);
      expect(SocketManager.getInstance().getConnectedParticipantCount(perfSessionId)).toBe(
        PARTICIPANT_COUNT
      );

      // Measure broadcast delivery latency across all 25 participants
      const broadcastStart = performance.now();
      const deliveryPromises = participantSockets.map((sock) =>
        waitForEvent<QuestionChangedPayload>(sock, WS_EVENTS.QUESTION_CHANGED).then(
          () => performance.now() - broadcastStart
        )
      );

      presenterSock.emit(WS_EVENTS.NEXT_QUESTION);
      const latencies = await Promise.all(deliveryPromises);
      const avgLatencyMs = latencies.reduce((a, b) => a + b, 0) / latencies.length;
      const maxLatencyMs = Math.max(...latencies);
      const memUsage = process.memoryUsage();

      console.log(
        `[PERF v0.4] Connected=${PARTICIPANT_COUNT}/${PARTICIPANT_COUNT} in ${totalConnMs.toFixed(1)}ms | ` +
          `Broadcast avg=${avgLatencyMs.toFixed(2)}ms max=${maxLatencyMs.toFixed(2)}ms | ` +
          `RSS=${(memUsage.rss / 1024 / 1024).toFixed(1)}MB HeapUsed=${(
            memUsage.heapUsed /
            1024 /
            1024
          ).toFixed(1)}MB`
      );

      expect(avgLatencyMs).toBeLessThan(1000);

      // Cleanup sockets and end session
      participantSockets.forEach((s) => s.disconnect());
      presenterSock.disconnect();
      await request(server)
        .post(`/api/sessions/${perfSessionId}/end`)
        .set('Authorization', `Bearer ${presenterAToken}`);
    });
  });
});
