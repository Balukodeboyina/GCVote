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
  ResultsUpdatedPayload,
  QnaUpvoteUpdatedPayload,
  QnaStatusUpdatedPayload,
  ResultsVisibilityUpdatedPayload,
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

describe('PulseVote v0.6 Live Results, Visualization & Analytics Tests', () => {
  let server: http.Server;
  let serverUrl: string;

  const unique = `v06_${Date.now()}`;
  let presenterAToken = '';
  let presenterAId = '';
  let presenterBToken = '';
  let presenterBId = '';

  let presentationId = '';
  let sessionId = '';
  let sessionCode = '';

  let mcQId = '';
  let mcOpts: string[] = [];
  let pollQId = '';
  let pollOpts: string[] = [];
  let tfQId = '';
  let tfOpts: string[] = [];
  let ratingQId = '';
  let openTextQId = '';
  let wordCloudQId = '';
  let qnaQId = '';
  let zeroQId = '';

  let p1Token = '';
  let p2Token = '';
  let qnaResponseId = '';

  let presenterSocket: ClientSocket;
  let p1Socket: ClientSocket;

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

    // Register Presenter A & Presenter B
    const regA = await request(server)
      .post('/api/auth/register')
      .send({ name: 'Presenter A', email: `${unique}_a@pulsevote.test`, password: 'Password123!' });
    presenterAToken = regA.body.token;
    presenterAId = regA.body.user.id;

    const regB = await request(server)
      .post('/api/auth/register')
      .send({ name: 'Presenter B', email: `${unique}_b@pulsevote.test`, password: 'Password123!' });
    presenterBToken = regB.body.token;
    presenterBId = regB.body.user.id;

    // Create presentation
    const pRes = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({ title: 'v0.6 Analytics Deck' });
    presentationId = pRes.body.presentation.id;

    // Create questions
    const qMc = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({
        type: 'MULTIPLE_CHOICE',
        questionText: 'Best frontend tool?',
        options: [{ text: 'React' }, { text: 'Vue' }, { text: 'Svelte' }],
      });
    mcQId = qMc.body.question.id;
    mcOpts = qMc.body.question.options.map((o: { id: string }) => o.id);

    const qPoll = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({
        type: 'POLL',
        questionText: 'Preferred release day?',
        options: [{ text: 'Tuesday' }, { text: 'Thursday' }],
      });
    pollQId = qPoll.body.question.id;
    pollOpts = qPoll.body.question.options.map((o: { id: string }) => o.id);

    const qTf = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({
        type: 'TRUE_FALSE',
        questionText: 'SQLite WAL improves concurrency?',
        options: [{ text: 'True' }, { text: 'False' }],
      });
    tfQId = qTf.body.question.id;
    tfOpts = qTf.body.question.options.map((o: { id: string }) => o.id);

    const qRating = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({
        type: 'RATING',
        questionText: 'Rate the analytics',
        settings: { minValue: 1, maxValue: 5, scaleMax: 5 },
      });
    ratingQId = qRating.body.question.id;

    const qOpen = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({
        type: 'OPEN_TEXT',
        questionText: 'Share feedback (also tests CSV formula injection)',
        settings: { maxChars: 200 },
      });
    openTextQId = qOpen.body.question.id;

    const qWord = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({
        type: 'WORD_CLOUD',
        questionText: 'Describe PulseVote',
        settings: { maxWordsPerParticipant: 3, maxChars: 30 },
      });
    wordCloudQId = qWord.body.question.id;

    const qQna = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({
        type: 'Q_AND_A',
        questionText: 'Questions?',
        settings: { allowAnonymous: true },
      });
    qnaQId = qQna.body.question.id;

    const qZero = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({
        type: 'MULTIPLE_CHOICE',
        questionText: 'Zero-response question',
        options: [{ text: 'A' }, { text: 'B' }],
      });
    zeroQId = qZero.body.question.id;

    // Start live session
    const sRes = await request(server)
      .post(`/api/presentations/${presentationId}/sessions/start`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({ startImmediately: true });
    sessionId = sRes.body.session.id;
    sessionCode = sRes.body.session.sessionCode;

    // Join 2 participants
    const j1 = await request(server)
      .post('/api/sessions/join')
      .send({ sessionCode, displayName: 'Alice' });
    p1Token = j1.body.participantToken;

    const j2 = await request(server)
      .post('/api/sessions/join')
      .send({ sessionCode, displayName: 'Bob' });
    p2Token = j2.body.participantToken;

    presenterSocket = await connectLiveSocket(serverUrl, {
      role: 'PRESENTER',
      token: presenterAToken,
      sessionId,
    });
    p1Socket = await connectLiveSocket(serverUrl, {
      role: 'PARTICIPANT',
      participantToken: p1Token,
      sessionCode,
    });
  });

  afterAll(async () => {
    presenterSocket?.disconnect();
    p1Socket?.disconnect();
    await prisma.user.deleteMany({
      where: { id: { in: [presenterAId, presenterBId] } },
    });
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('1. Multiple-choice & zero-response calculation + real-time RESULTS_UPDATED & CHART_DATA_UPDATED', async () => {
    // Zero-response safety
    const zeroRes = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${zeroQId}/responses`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(zeroRes.status).toBe(200);
    expect(zeroRes.body.summary.totalResponses).toBe(0);
    expect(zeroRes.body.summary.options[0].percentage).toBe(0);

    // Real-time broadcast on MC vote
    const resultsProm = waitForEvent<ResultsUpdatedPayload>(
      presenterSocket,
      WS_EVENTS.RESULTS_UPDATED
    );
    const chartProm = waitForEvent<ResultsUpdatedPayload>(
      presenterSocket,
      WS_EVENTS.CHART_DATA_UPDATED
    );

    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: mcQId, optionIds: [mcOpts[0]] });

    const [resultsEvt, chartEvt] = await Promise.all([resultsProm, chartProm]);
    expect(resultsEvt.summary.totalResponses).toBe(1);
    expect(chartEvt.summary.options?.[0].percentage).toBe(100);

    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p2Token)
      .send({ questionId: mcQId, optionIds: [mcOpts[1]] });

    const summaryRes = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${mcQId}/responses`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(summaryRes.body.summary.totalResponses).toBe(2);
    expect(summaryRes.body.summary.options[0].percentage).toBe(50);
    expect(summaryRes.body.summary.options[1].percentage).toBe(50);
    expect(summaryRes.body.summary.options[2].percentage).toBe(0);
  });

  it('2. Poll & True/False percentage calculations', async () => {
    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: pollQId, optionIds: [pollOpts[0]] });
    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p2Token)
      .send({ questionId: pollQId, optionIds: [pollOpts[0]] });

    const pollSummary = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${pollQId}/responses`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(pollSummary.body.summary.options[0].count).toBe(2);
    expect(pollSummary.body.summary.options[0].percentage).toBe(100);

    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: tfQId, optionIds: [tfOpts[0]] });
    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p2Token)
      .send({ questionId: tfQId, optionIds: [tfOpts[1]] });

    const tfSummary = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${tfQId}/responses`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(tfSummary.body.summary.options[0].percentage).toBe(50);
    expect(tfSummary.body.summary.options[1].percentage).toBe(50);
  });

  it('3. Rating average, min, max, totalRatings & distribution + RATING_RESULTS_UPDATED', async () => {
    const ratingEvtProm = waitForEvent<ResultsUpdatedPayload>(
      presenterSocket,
      WS_EVENTS.RATING_RESULTS_UPDATED
    );

    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: ratingQId, ratingValue: 5 });
    await ratingEvtProm;

    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p2Token)
      .send({ questionId: ratingQId, ratingValue: 2 });

    const rSummary = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${ratingQId}/responses`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    const rating = rSummary.body.summary.rating;
    expect(rating.average).toBe(3.5);
    expect(rating.minRating).toBe(2);
    expect(rating.maxRating).toBe(5);
    expect(rating.totalRatings).toBe(2);
    expect(rating.distribution.find((d: { value: number }) => d.value === 5).percentage).toBe(50);
    expect(rating.distribution.find((d: { value: number }) => d.value === 2).percentage).toBe(50);
  });

  it('4. Open-text response viewing with pagination, search & CSV formula payload storage', async () => {
    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: openTextQId, textResponse: 'Loved the charts!' });
    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p2Token)
      .send({ questionId: openTextQId, textResponse: '=CMD("calc")' });

    const pageRes = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${openTextQId}/open-text?page=1&pageSize=1&search=charts`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(pageRes.status).toBe(200);
    expect(pageRes.body.total).toBe(1);
    expect(pageRes.body.items[0].text).toBe('Loved the charts!');
  });

  it('5. Word cloud normalization (case + punctuation) & frequency + WORD_CLOUD_UPDATED', async () => {
    const wcProm = waitForEvent<ResultsUpdatedPayload>(
      presenterSocket,
      WS_EVENTS.WORD_CLOUD_UPDATED
    );

    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: wordCloudQId, textResponse: 'Fast!' });
    await wcProm;

    await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p2Token)
      .send({ questionId: wordCloudQId, textResponse: '  fast... ' });

    const wcSummary = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${wordCloudQId}/responses`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(wcSummary.body.summary.wordCloud[0]).toEqual({ word: 'fast', count: 2 });
  });

  it('6. Q&A listing, upvoting, duplicate upvote prevention, and moderation', async () => {
    const qnaRes = await request(server)
      .post(`/api/sessions/${sessionId}/responses`)
      .set('x-participant-token', p1Token)
      .send({ questionId: qnaQId, textResponse: 'Will slides be shared?', isAnonymous: false });
    qnaResponseId = qnaRes.body.responseId;

    // Upvote by p2 -> broadcasts QNA_UPVOTE_UPDATED
    const upvoteProm = waitForEvent<QnaUpvoteUpdatedPayload>(
      presenterSocket,
      WS_EVENTS.QNA_UPVOTE_UPDATED
    );
    const upRes = await request(server)
      .post(`/api/sessions/${sessionId}/qna/${qnaResponseId}/upvote`)
      .set('x-participant-token', p2Token);
    expect(upRes.status).toBe(200);
    expect(upRes.body.upvotesCount).toBe(1);
    const upEvt = await upvoteProm;
    expect(upEvt.upvotesCount).toBe(1);

    // Duplicate upvote by p2 -> rejected with 409
    const dupUp = await request(server)
      .post(`/api/sessions/${sessionId}/qna/${qnaResponseId}/upvote`)
      .set('x-participant-token', p2Token);
    expect(dupUp.status).toBe(409);

    // Presenter moderates (mark answered + hidden) -> broadcasts QNA_STATUS_UPDATED
    const modProm = waitForEvent<QnaStatusUpdatedPayload>(
      p1Socket,
      WS_EVENTS.QNA_STATUS_UPDATED
    );
    const modRes = await request(server)
      .patch(`/api/sessions/${sessionId}/qna/${qnaResponseId}/moderate`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({ isAnswered: true, isHidden: true });
    expect(modRes.status).toBe(200);
    expect(modRes.body.isAnswered).toBe(true);
    expect(modRes.body.isHidden).toBe(true);
    const modEvt = await modProm;
    expect(modEvt.isHidden).toBe(true);

    // Hidden Q&A question excluded from participant public-results
    const pubRes = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${qnaQId}/public-results`)
      .set('x-participant-token', p1Token);
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.summary.qnaQuestions.length).toBe(0);
  });

  it('7. Presenter result visibility controls & reconnection sync', async () => {
    const visProm = waitForEvent<ResultsVisibilityUpdatedPayload>(
      p1Socket,
      WS_EVENTS.RESULTS_VISIBILITY_UPDATED
    );

    const hideRes = await request(server)
      .patch(`/api/sessions/${sessionId}/visibility`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({ resultsVisible: false, revealAfterVote: false });
    expect(hideRes.status).toBe(200);
    const visEvt = await visProm;
    expect(visEvt.resultsVisible).toBe(false);

    // Participant cannot view hidden results
    const hiddenPub = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${mcQId}/public-results`)
      .set('x-participant-token', p1Token);
    expect(hiddenPub.body.visible).toBe(false);
    expect(hiddenPub.body.summary).toBeNull();

    // Re-enable visibility & verify reconnect sync emits RESULTS_UPDATED
    await request(server)
      .patch(`/api/sessions/${sessionId}/visibility`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({ resultsVisible: true });

    const reconnectSocket = await connectLiveSocket(serverUrl, {
      role: 'PARTICIPANT',
      participantToken: p1Token,
      sessionCode,
    });
    const syncResultsProm = waitForEvent<ResultsUpdatedPayload>(
      reconnectSocket,
      WS_EVENTS.RESULTS_UPDATED
    );
    reconnectSocket.emit(WS_EVENTS.REQUEST_STATE_SYNC);
    const synced = await syncResultsProm;
    expect(synced.questionId).toBe(mcQId);
    expect(synced.summary.totalResponses).toBe(2);
    reconnectSocket.disconnect();
  });

  it('8. Large response collection handling (50 simulated participants)', async () => {
    clearAllRateLimits();
    const tokens: string[] = [];
    for (let i = 0; i < 50; i++) {
      if (i % 25 === 0) clearAllRateLimits();
      const j = await request(server)
        .post('/api/sessions/join')
        .send({ sessionCode, displayName: `ScaleUser_${i}` });
      expect(j.status).toBe(201);
      tokens.push(j.body.participantToken);
    }

    const qLarge = await request(server)
      .post(`/api/presentations/${presentationId}/questions`)
      .set('Authorization', `Bearer ${presenterAToken}`)
      .send({
        type: 'POLL',
        questionText: 'Large Scale Poll',
        options: [{ text: 'Yes' }, { text: 'No' }],
      });
    const largeQId = qLarge.body.question.id;
    const largeOpts = qLarge.body.question.options.map((o: { id: string }) => o.id);

    clearAllRateLimits();
    const start = performance.now();
    const resList = await Promise.all(
      tokens.map((tok, i) =>
        request(server)
          .post(`/api/sessions/${sessionId}/responses`)
          .set('x-participant-token', tok)
          .send({ questionId: largeQId, optionIds: [largeOpts[i % 2]] })
      )
    );
    const elapsedMs = performance.now() - start;
    expect(resList.every((r) => r.status === 201)).toBe(true);

    const largeSummary = await request(server)
      .get(`/api/sessions/${sessionId}/questions/${largeQId}/responses`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(largeSummary.body.summary.totalResponses).toBe(50);
    expect(largeSummary.body.summary.options[0].count).toBe(25);
    expect(largeSummary.body.summary.options[1].count).toBe(25);
    console.log(`[PERF v0.6] 50-participant poll submissions + aggregation completed in ${elapsedMs.toFixed(1)}ms`);
  }, 15000);

  it('9. Historical session results, CSV/JSON exports, CSV formula injection protection & unauthorized rejection', async () => {
    // Unauthorized presenter B blocked from results & export
    const unauthResults = await request(server)
      .get(`/api/sessions/${sessionId}/results`)
      .set('Authorization', `Bearer ${presenterBToken}`);
    expect(unauthResults.status).toBe(403);

    const unauthExport = await request(server)
      .get(`/api/sessions/${sessionId}/export?format=csv`)
      .set('Authorization', `Bearer ${presenterBToken}`);
    expect(unauthExport.status).toBe(403);

    // End session so it appears in completed history
    await request(server)
      .post(`/api/sessions/${sessionId}/end`)
      .set('Authorization', `Bearer ${presenterAToken}`);

    const histRes = await request(server)
      .get('/api/sessions/history')
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.sessions.some((s: { id: string }) => s.id === sessionId)).toBe(true);

    const detailRes = await request(server)
      .get(`/api/sessions/${sessionId}/results`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.session.id).toBe(sessionId);
    expect(detailRes.body.questions.length).toBeGreaterThanOrEqual(8);

    // CSV export & formula injection check
    const csvRes = await request(server)
      .get(`/api/sessions/${sessionId}/export?format=csv`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.headers['content-disposition']).toContain(`.csv`);
    expect(csvRes.text).toContain("'=CMD");

    // JSON export
    const jsonRes = await request(server)
      .get(`/api/sessions/${sessionId}/export?format=json`)
      .set('Authorization', `Bearer ${presenterAToken}`);
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers['content-type']).toContain('application/json');
    const parsedJson = JSON.parse(jsonRes.text);
    expect(parsedJson.presentation.title).toBe('v0.6 Analytics Deck');
    expect(parsedJson.session.sessionCode).toBe(sessionCode);
  });
});
