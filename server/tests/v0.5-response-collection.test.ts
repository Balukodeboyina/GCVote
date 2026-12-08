import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import http from 'http';
import { io as ClientIO, Socket as ClientSocket } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { SocketManager } from '../src/sockets/index.js';
import { prisma } from '../src/models/prisma.js';
import { clearAllRateLimits } from '../src/middleware/rateLimit.js';
import {
  WS_EVENTS,
  ResponseAckPayload,
  ResponseSubmittedEventPayload,
  ResponseCountUpdatedPayload,
  WordCloudResponseReceivedPayload,
  QnAQuestionReceivedPayload,
  ParticipantQuestionStatus,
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

describe('PulseVote v0.5 Response Collection & Live Voting Tests', () => {
  let server: http.Server;
  let serverUrl: string;

  const unique = `v05_${Date.now()}`;
  let presenterToken = '';
  let presenterId = '';
  let presentationId = '';
  let otherPresentationId = '';
  let otherQuestionId = '';

  let sessionId = '';
  let sessionCode = '';

  let mcQuestionId = '';
  let mcOptionIds: string[] = [];
  let mcMultiQuestionId = '';
  let mcMultiOptionIds: string[] = [];
  let pollQuestionId = '';
  let pollOptionIds: string[] = [];
  let tfQuestionId = '';
  let tfOptionIds: string[] = [];
  let ratingQuestionId = '';
  let openTextQuestionId = '';
  let wordCloudQuestionId = '';
  let qnaQuestionId = '';

  let p1Id = '';
  let p1Token = '';
  let p2Id = '';
  let p2Token = '';

  let presenterSocket: ClientSocket;
  let p1Socket: ClientSocket;
  let p2Socket: ClientSocket;

  beforeAll(async () => {
    clearAllRateLimits();
    const app = createApp();
    server = http.createServer(app);
    SocketManager.getInstance().init(server, 'http://localhost:5173');

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    serverUrl = `http://127.0.0.1:${addr.port}`;

    // Register presenter
    const reg = await request(server)
      .post('/api/auth/register')
      .send({
        name: 'Presenter v0.5',
        email: `${unique}@pulsevote.test`,
        password: 'Password123!',
      });
    presenterToken = reg.body.token;
    presenterId = reg.body.user.id;

    // Create main presentation & another presentation (for cross-presentation rejection)
    const pRes = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({ title: 'v0.5 Response Collection Deck' });
    presentationId = pRes.body.presentation.id;

    const pOther = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({ title: 'Other Presentation' });
    otherPresentationId = pOther.body.presentation.id;

    const otherQ = await request(server)
      .post(`/api/presentations/${otherPresentationId}/questions`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({ type: 'OPEN_TEXT', questionText: 'Foreign question' });
    otherQuestionId = otherQ.body.question.id;

    // Create all 7 question types
    const qMc = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({
        type: 'MULTIPLE_CHOICE',
        questionText: 'Pick one language',
        settings: { allowMultiple: false },
        options: [
          { text: 'TypeScript', isCorrect: true },
          { text: 'Rust', isCorrect: false },
        ],
      });
    mcQuestionId = qMc.body.question.id;
    mcOptionIds = qMc.body.question.options.map((o: { id: string }) => o.id);

    const qMcMulti = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({
        type: 'MULTIPLE_CHOICE',
        questionText: 'Pick multiple frameworks',
        settings: { allowMultiple: true },
        options: [
          { text: 'React', isCorrect: false },
          { text: 'Express', isCorrect: false },
          { text: 'Prisma', isCorrect: false },
        ],
      });
    mcMultiQuestionId = qMcMulti.body.question.id;
    mcMultiOptionIds = qMcMulti.body.question.options.map((o: { id: string }) => o.id);

    const qPoll = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({
        type: 'POLL',
        questionText: 'Best deployment time?',
        options: [
          { text: 'Morning' },
          { text: 'Afternoon' },
        ],
      });
    pollQuestionId = qPoll.body.question.id;
    pollOptionIds = qPoll.body.question.options.map((o: { id: string }) => o.id);

    const qTf = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({
        type: 'TRUE_FALSE',
        questionText: 'WebSockets are full-duplex?',
        options: [
          { text: 'True', isCorrect: true },
          { text: 'False', isCorrect: false },
        ],
      });
    tfQuestionId = qTf.body.question.id;
    tfOptionIds = qTf.body.question.options.map((o: { id: string }) => o.id);

    const qRating = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({
        type: 'RATING',
        questionText: 'Rate this session',
        settings: { minValue: 1, maxValue: 5, scaleMax: 5 },
      });
    ratingQuestionId = qRating.body.question.id;

    const qOpen = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({
        type: 'OPEN_TEXT',
        questionText: 'Any feedback?',
        settings: { maxChars: 120 },
      });
    openTextQuestionId = qOpen.body.question.id;

    const qWord = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({
        type: 'WORD_CLOUD',
        questionText: 'One word to describe PulseVote',
        settings: { maxWordsPerParticipant: 2, maxChars: 30 },
      });
    wordCloudQuestionId = qWord.body.question.id;

    const qQna = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({
        type: 'Q_AND_A',
        questionText: 'Ask the speaker anything',
        settings: { allowAnonymous: true, maxChars: 300 },
      });
    qnaQuestionId = qQna.body.question.id;

    // Start live session as ACTIVE
    const sRes = await request(server)
      .post(`/api/presentations/${presentationId}/sessions/start`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({ startImmediately: true });
    sessionId = sRes.body.session.id;
    sessionCode = sRes.body.session.sessionCode;

    // Join 2 participants
    const j1 = await request(server)
      .post('/api/sessions/join')
      .send({ sessionCode, displayName: 'Alice' });
    p1Id = j1.body.participant.id;
    p1Token = j1.body.participantToken;

    const j2 = await request(server)
      .post('/api/sessions/join')
      .send({ sessionCode, displayName: 'Bob' });
    p2Id = j2.body.participant.id;
    p2Token = j2.body.participantToken;

    // Connect presenter & participants via WebSocket
    presenterSocket = await connectLiveSocket(serverUrl, {
      role: 'PRESENTER',
      token: presenterToken,
      sessionId,
    });
    p1Socket = await connectLiveSocket(serverUrl, {
      role: 'PARTICIPANT',
      participantToken: p1Token,
      sessionCode,
    });
    p2Socket = await connectLiveSocket(serverUrl, {
      role: 'PARTICIPANT',
      participantToken: p2Token,
      sessionCode,
    });
  });

  afterAll(async () => {
    presenterSocket?.disconnect();
    p1Socket?.disconnect();
    p2Socket?.disconnect();

    await prisma.user.deleteMany({
      where: { id: presenterId },
    });

    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('1. Multiple-choice single-select submission & real-time presenter broadcast', async () => {
    const submittedProm = waitForEvent<ResponseSubmittedEventPayload>(
      presenterSocket,
      WS_EVENTS.RESPONSE_SUBMITTED
    );
    const countProm = waitForEvent<ResponseCountUpdatedPayload>(
      presenterSocket,
      WS_EVENTS.RESPONSE_COUNT_UPDATED
    );
    const ackProm = waitForEvent<ResponseAckPayload>(p1Socket, WS_EVENTS.RESPONSE_ACK);
    const statusProm = waitForEvent<ParticipantQuestionStatus>(
      p1Socket,
      WS_EVENTS.QUESTION_RESPONSE_STATUS
    );

    p1Socket.emit(WS_EVENTS.RESPONSE_SUBMIT, {
      sessionId,
      questionId: mcQuestionId,
      optionIds: [mcOptionIds[0]],
    });

    const [ack, status, submitted, countUpdated] = await Promise.all([
      ackProm,
      statusProm,
      submittedProm,
      countProm,
    ]);

    expect(ack.success).toBe(true);
    expect(ack.questionId).toBe(mcQuestionId);
    expect(status.hasSubmitted).toBe(true);
    expect(status.canSubmitMore).toBe(false);
    expect(submitted.totalResponses).toBe(1);
    expect(submitted.summary.options?.[0].count).toBe(1);
    expect(submitted.summary.options?.[0].percentage).toBe(100);
    expect(countUpdated.totalResponses).toBe(1);
  });

  it('2. Multiple-choice multi-select & single-select enforcement', async () => {
    // Reject multiple options on single-select MC
    const errRes = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p2Token)
      .send({
        questionId: mcQuestionId,
        optionIds: mcOptionIds,
      });
    expect(errRes.status).toBe(400);
    expect(errRes.body.error).toContain('only allows selecting one option');

    // Allow multiple options on multi-select MC
    const okRes = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({
        questionId: mcMultiQuestionId,
        optionIds: [mcMultiOptionIds[0], mcMultiOptionIds[2]],
      });
    expect(okRes.status).toBe(201);
    expect(okRes.body.summary.totalResponses).toBe(1);
    expect(okRes.body.summary.options[0].count).toBe(1);
    expect(okRes.body.summary.options[1].count).toBe(0);
    expect(okRes.body.summary.options[2].count).toBe(1);
  });

  it('3. Poll voting & option counts update', async () => {
    const res1 = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: pollQuestionId, optionIds: [pollOptionIds[0]] });
    expect(res1.status).toBe(201);

    const res2 = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p2Token)
      .send({ questionId: pollQuestionId, optionIds: [pollOptionIds[1]] });
    expect(res2.status).toBe(201);
    expect(res2.body.summary.totalResponses).toBe(2);
    expect(res2.body.summary.options[0].percentage).toBe(50);
    expect(res2.body.summary.options[1].percentage).toBe(50);
  });

  it('4. True/False submission (both optionIds and booleanValue)', async () => {
    const res1 = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: tfQuestionId, optionIds: [tfOptionIds[0]] });
    expect(res1.status).toBe(201);

    const res2 = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p2Token)
      .send({ questionId: tfQuestionId, booleanValue: false });
    expect(res2.status).toBe(201);
    expect(res2.body.summary.totalResponses).toBe(2);
    expect(res2.body.summary.options[0].count).toBe(1);
    expect(res2.body.summary.options[1].count).toBe(1);
  });

  it('5. Rating submission & invalid rating rejection', async () => {
    // Out-of-range rating rejected
    const badHigh = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: ratingQuestionId, ratingValue: 6 });
    expect(badHigh.status).toBe(400);

    const badLow = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: ratingQuestionId, ratingValue: 0 });
    expect(badLow.status).toBe(400);

    const badFloat = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: ratingQuestionId, ratingValue: 3.5 });
    expect(badFloat.status).toBe(400);

    // Valid ratings
    const r1 = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: ratingQuestionId, ratingValue: 5 });
    expect(r1.status).toBe(201);

    const r2 = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p2Token)
      .send({ questionId: ratingQuestionId, ratingValue: 3 });
    expect(r2.status).toBe(201);
    expect(r2.body.summary.rating.average).toBe(4);
  });

  it('6. Open-text submission, XSS sanitization, and empty text rejection', async () => {
    const emptyRes = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: openTextQuestionId, textResponse: '   ' });
    expect(emptyRes.status).toBe(400);

    const scriptOnlyRes = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: openTextQuestionId, textResponse: '<script>alert(1)</script>' });
    expect(scriptOnlyRes.status).toBe(400);

    const xssMixedRes = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({
        questionId: openTextQuestionId,
        textResponse: 'Great talk! <img src=x onerror=alert(1)>',
      });
    expect(xssMixedRes.status).toBe(201);
    expect(xssMixedRes.body.summary.recentTexts[0].text).toBe('Great talk!');
  });

  it('7. Word cloud submission, normalization, spam protection, and broadcast', async () => {
    const wcEventProm = waitForEvent<WordCloudResponseReceivedPayload>(
      presenterSocket,
      WS_EVENTS.WORD_CLOUD_RESPONSE_RECEIVED
    );

    const res1 = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: wordCloudQuestionId, textResponse: '  Fast   API  ' });
    expect(res1.status).toBe(201);

    const wcEvent = await wcEventProm;
    expect(wcEvent.word).toBe('fast api');

    // Duplicate same word by same participant rejected
    const dupWord = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: wordCloudQuestionId, textResponse: 'FAST API' });
    expect(dupWord.status).toBe(409);

    // Second different word allowed (maxWordsPerParticipant = 2)
    const res2 = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: wordCloudQuestionId, textResponse: 'Reliable' });
    expect(res2.status).toBe(201);

    // Third word exceeds maxWordsPerParticipant = 2
    const res3 = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: wordCloudQuestionId, textResponse: 'Scalable' });
    expect(res3.status).toBe(409);
  });

  it('8. Q&A submission & QNA_QUESTION_RECEIVED broadcast', async () => {
    const qnaProm = waitForEvent<QnAQuestionReceivedPayload>(
      presenterSocket,
      WS_EVENTS.QNA_QUESTION_RECEIVED
    );

    const res = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p2Token)
      .send({
        questionId: qnaQuestionId,
        textResponse: 'How does scaling work?',
        isAnonymous: false,
      });
    expect(res.status).toBe(201);

    const qnaEvent = await qnaProm;
    expect(qnaEvent.item.questionText).toBe('How does scaling work?');
    expect(qnaEvent.item.authorName).toBe('Bob');
  });

  it('9. Rejects invalid question, invalid option, and unauthorized participant', async () => {
    // Question from another presentation
    const foreignQ = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: otherQuestionId, textResponse: 'Cross presentation attack' });
    expect(foreignQ.status).toBe(404);

    // Option from another question
    const foreignOpt = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p2Token)
      .send({ questionId: mcQuestionId, optionIds: [pollOptionIds[0]] });
    expect(foreignOpt.status).toBe(400);

    // Unauthorized participant token
    const badAuth = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', 'forged_token_12345')
      .send({ questionId: mcQuestionId, optionIds: [mcOptionIds[0]] });
    expect(badAuth.status).toBe(403);

    // Presenter socket cannot submit response
    const presErrProm = waitForEvent<{ error: string }>(presenterSocket, WS_EVENTS.RESPONSE_ERROR);
    presenterSocket.emit(WS_EVENTS.RESPONSE_SUBMIT, {
      sessionId,
      questionId: mcQuestionId,
      optionIds: [mcOptionIds[0]],
    });
    const presErr = await presErrProm;
    expect(presErr.error).toContain('Only participants');
  });

  it('10. Duplicate response prevention & concurrent submission safety', async () => {
    // p1 already voted on mcQuestionId in test 1 -> must be rejected
    const dupRes = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: mcQuestionId, optionIds: [mcOptionIds[1]] });
    expect(dupRes.status).toBe(409);

    // Concurrent race from p2 on mcQuestionId: 5 simultaneous requests -> exactly 1 succeeds, 4 rejected
    const concurrentAttempts = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(server)
          .post(`/api/sessions/${sessionId}/responses`)
          .set('x-participant-token', p2Token)
          .send({ questionId: mcQuestionId, optionIds: [mcOptionIds[1]] })
      )
    );

    const successes = concurrentAttempts.filter((r) => r.status === 201);
    const conflicts = concurrentAttempts.filter((r) => r.status === 409);
    expect(successes.length).toBe(1);
    expect(conflicts.length).toBe(4);

    // Verify presenter summary endpoint shows exact count = 2 (p1 + p2)
    const summaryRes = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${mcQuestionId}/responses`)
      .set('Authorization', `Bearer ${presenterToken}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.summary.totalResponses).toBe(2);
    expect(summaryRes.body.summary.options[0].count).toBe(1);
    expect(summaryRes.body.summary.options[1].count).toBe(1);
  });

  it('11. Multi-participant concurrent voting benchmark (20 simulated participants)', async () => {
    const qBench = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterToken}`)
      .send({
        type: 'POLL',
        questionText: 'Concurrent Scale Poll',
        options: [{ text: 'Option A' }, { text: 'Option B' }],
      });
    const benchQId = qBench.body.question.id;
    const benchOpts = qBench.body.question.options.map((o: { id: string }) => o.id);

    const participantTokens: string[] = [];
    for (let i = 0; i < 20; i++) {
      const j = await request(server)
        .post('/api/sessions/join')
        .send({ sessionCode, displayName: `SimUser_${i}` });
      participantTokens.push(j.body.participantToken);
    }

    const start = performance.now();
    const results = await Promise.all(
      participantTokens.map((tok, idx) =>
        request(server)
          .post(`/api/sessions/${sessionId}/responses`)
          .set('x-participant-token', tok)
          .send({
            questionId: benchQId,
            optionIds: [benchOpts[idx % 2]],
          })
      )
    );
    const elapsedMs = performance.now() - start;

    expect(results.every((r) => r.status === 201)).toBe(true);

    const summaryRes = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${benchQId}/responses`)
      .set('Authorization', `Bearer ${presenterToken}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.summary.totalResponses).toBe(20);
    expect(summaryRes.body.summary.options[0].count).toBe(10);
    expect(summaryRes.body.summary.options[1].count).toBe(10);
    console.log(`[PERF v0.5] 20 concurrent participant submissions completed in ${elapsedMs.toFixed(1)}ms`);
  });

  it('12. Rejects responses when session is PAUSED or ENDED', async () => {
    // Pause session
    await request(server)
      .post(`/api/sessions/${sessionId}/pause`)
      .set('Authorization', `Bearer ${presenterToken}`);

    const pausedRes = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: qnaQuestionId, textResponse: 'During pause?' });
    expect(pausedRes.status).toBe(409);
    expect(pausedRes.body.error).toContain('paused');

    // End session
    await request(server)
      .post(`/api/sessions/${sessionId}/end`)
      .set('Authorization', `Bearer ${presenterToken}`);

    const endedRes = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: qnaQuestionId, textResponse: 'After end?' });
    expect(endedRes.status).toBe(409);
    expect(endedRes.body.error).toContain('ended');
  });
});
