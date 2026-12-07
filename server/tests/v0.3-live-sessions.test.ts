import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import http from 'http';
import { createApp } from '../src/app.js';
import { prisma } from '../src/models/prisma.js';
import { clearAllRateLimits } from '../src/middleware/rateLimit.js';

describe('PulseVote v0.3 Live Session Management Tests', () => {
  let server: http.Server;
  let userAToken: string;
  let userBToken: string;
  let presAId: string;
  let presA2Id: string;
  let sessionAId: string;
  let sessionACode: string;
  let participant1Token: string;

  const testUserA = {
    name: 'Host Alice',
    email: `host_alice_${Date.now()}@example.com`,
    password: 'password123',
  };

  const testUserB = {
    name: 'Host Bob',
    email: `host_bob_${Date.now()}@example.com`,
    password: 'password123',
  };

  beforeAll(async () => {
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, () => resolve());
    });

    const resA = await request(server).post('/api/auth/register').send(testUserA);
    userAToken = resA.body.token;

    const presResA = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: 'Live Keynote 2026', description: 'Main stage session' });
    presAId = presResA.body.presentation.id;

    const presResA2 = await request(server)
      .post('/api/presentations')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: 'Second Workshop', description: 'Breakout session' });
    presA2Id = presResA2.body.presentation.id;

    const resB = await request(server).post('/api/auth/register').send(testUserB);
    userBToken = resB.body.token;
  });

  beforeEach(() => {
    clearAllRateLimits();
  });

  afterAll(async () => {
    try {
      await prisma.user.deleteMany({
        where: {
          email: { in: [testUserA.email, testUserB.email] },
        },
      });
    } catch {
      // ignore cleanup errors
    }

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  describe('1. Starting a Session & Unique Code + QR Generation', () => {
    it('starts a new live session in WAITING state with unique code and QR code', async () => {
      const res = await request(server)
        .post(`/api/presentations/${presAId}/sessions/start`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({});

      expect(res.status).toBe(201);
      expect(res.body.session).toHaveProperty('id');
      expect(res.body.session.presentationId).toBe(presAId);
      expect(res.body.session.status).toBe('WAITING');
      expect(res.body.session.sessionCode).toMatch(/^[A-Z0-9]{6}$/);
      expect(res.body.session.joinUrl).toContain(`/join/${res.body.session.sessionCode}`);
      expect(res.body.session.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);

      sessionAId = res.body.session.id;
      sessionACode = res.body.session.sessionCode;
    });

    it('prevents starting multiple active sessions for the same presentation (409 Conflict)', async () => {
      const res = await request(server)
        .post(`/api/presentations/${presAId}/sessions/start`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({});

      expect(res.status).toBe(409);
      expect(res.body.error).toContain('active session already exists');
    });

    it('generates distinct session codes for different presentations', async () => {
      const res2 = await request(server)
        .post(`/api/presentations/${presA2Id}/sessions/start`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ startImmediately: true });

      expect(res2.status).toBe(201);
      expect(res2.body.session.status).toBe('ACTIVE');
      expect(res2.body.session.sessionCode).not.toBe(sessionACode);

      // End second session so it stays clean
      await request(server)
        .post(`/api/sessions/${res2.body.session.id}/end`)
        .set('Authorization', `Bearer ${userAToken}`);
    });

    it('generates QR code via dedicated /api/sessions/:sessionId/qr endpoint', async () => {
      const res = await request(server)
        .get(`/api/sessions/${sessionAId}/qr`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.sessionCode).toBe(sessionACode);
      expect(res.body.joinUrl).toContain(sessionACode);
      expect(res.body.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
    });
  });

  describe('2. Participant Joining, Registration, Waiting Room & Rejoining', () => {
    it('allows looking up a valid session code publicly without presenter auth', async () => {
      const res = await request(server).get(`/api/sessions/code/${sessionACode}`);

      expect(res.status).toBe(200);
      expect(res.body.session.sessionCode).toBe(sessionACode);
      expect(res.body.session.status).toBe('WAITING');
      expect(res.body.session.presentationTitle).toBe('Live Keynote 2026');
    });

    it('returns clear error (404) when joining with an invalid session code', async () => {
      const res = await request(server)
        .post('/api/sessions/join')
        .send({
          sessionCode: 'ZZZZZZ',
          displayName: 'Charlie',
        });

      expect(res.status).toBe(404);
      expect(res.body.error).toContain('Invalid session code');
    });

    it('registers a participant in WAITING session and stores token securely as hash', async () => {
      const res = await request(server)
        .post('/api/sessions/join')
        .send({
          sessionCode: sessionACode.toLowerCase(), // verify case-insensitive handling
          displayName: 'Charlie',
        });

      expect(res.status).toBe(201);
      expect(res.body.rejoined).toBe(false);
      expect(res.body).toHaveProperty('participantToken');
      expect(res.body.participant.displayName).toBe('Charlie');
      expect(res.body.participant).not.toHaveProperty('participantTokenHash');
      expect(res.body.session.status).toBe('WAITING');

      participant1Token = res.body.participantToken;

      // Verify DB stores hash, NOT plain-text token
      const dbParticipant = await prisma.sessionParticipant.findUnique({
        where: { id: res.body.participant.id },
      });
      expect(dbParticipant).not.toBeNull();
      expect(dbParticipant!.participantTokenHash).not.toBe(participant1Token);
      expect(dbParticipant!.participantTokenHash).toHaveLength(64); // SHA-256 hex
    });

    it('handles repeated/duplicate join attempts with valid participantToken without creating duplicate rows', async () => {
      const res = await request(server)
        .post('/api/sessions/join')
        .send({
          sessionCode: sessionACode,
          displayName: 'Charlie Updated',
          participantToken: participant1Token,
        });

      expect(res.status).toBe(200);
      expect(res.body.rejoined).toBe(true);
      expect(res.body.participant.displayName).toBe('Charlie Updated');

      // Confirm only 1 participant exists in DB for this session
      const count = await prisma.sessionParticipant.count({
        where: { sessionId: sessionAId },
      });
      expect(count).toBe(1);
    });

    it('rejects rejoin attempt with forged/invalid participantToken (401)', async () => {
      const res = await request(server)
        .post('/api/sessions/join')
        .send({
          sessionCode: sessionACode,
          displayName: 'Imposter',
          participantToken: 'forged_invalid_token_1234567890abcdef',
        });

      expect(res.status).toBe(401);
    });

    it('allows presenter to view participant list without exposing token hashes', async () => {
      const res = await request(server)
        .get(`/api/sessions/${sessionAId}/participants`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.participantCount).toBe(1);
      expect(res.body.participants[0].displayName).toBe('Charlie Updated');
      expect(res.body.participants[0]).not.toHaveProperty('participantTokenHash');
    });
  });

  describe('3. Session Status Transitions (WAITING -> ACTIVE -> PAUSED -> ACTIVE -> ENDED)', () => {
    it('rejects invalid transition WAITING -> PAUSED (400)', async () => {
      const res = await request(server)
        .post(`/api/sessions/${sessionAId}/pause`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Cannot transition');
    });

    it('activates session (WAITING -> ACTIVE) and updates participant status poll', async () => {
      const res = await request(server)
        .post(`/api/sessions/${sessionAId}/activate`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.session.status).toBe('ACTIVE');
      expect(res.body.session.startedAt).not.toBeNull();

      // Participant polls status
      const pollRes = await request(server)
        .get(`/api/sessions/code/${sessionACode}/status`)
        .set('x-participant-token', participant1Token);

      expect(pollRes.status).toBe(200);
      expect(pollRes.body.session.status).toBe('ACTIVE');
    });

    it('pauses an ACTIVE session (ACTIVE -> PAUSED)', async () => {
      const res = await request(server)
        .post(`/api/sessions/${sessionAId}/pause`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.session.status).toBe('PAUSED');
    });

    it('resumes a PAUSED session (PAUSED -> ACTIVE)', async () => {
      const res = await request(server)
        .post(`/api/sessions/${sessionAId}/resume`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.session.status).toBe('ACTIVE');
    });

    it('ends an ACTIVE session (ACTIVE -> ENDED) and rejects further transitions', async () => {
      const res = await request(server)
        .post(`/api/sessions/${sessionAId}/end`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.session.status).toBe('ENDED');
      expect(res.body.session.endedAt).not.toBeNull();

      // Cannot resume an ENDED session
      const resumeRes = await request(server)
        .post(`/api/sessions/${sessionAId}/resume`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(resumeRes.status).toBe(400);
    });

    it('rejects participant joining an ENDED session (410 Gone)', async () => {
      const res = await request(server)
        .post('/api/sessions/join')
        .send({
          sessionCode: sessionACode,
          displayName: 'Late Comer',
        });

      expect(res.status).toBe(410);
      expect(res.body.error).toContain('session has ended');
    });
  });

  describe('4. Unauthorized Presenter Access & Rate Limiting', () => {
    let activeSessionId: string;

    beforeAll(async () => {
      const res = await request(server)
        .post(`/api/presentations/${presAId}/sessions/start`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ startImmediately: true });
      activeSessionId = res.body.session.id;
    });

    it('forbids User B from starting a session for User A presentation (403)', async () => {
      const res = await request(server)
        .post(`/api/presentations/${presAId}/sessions/start`)
        .set('Authorization', `Bearer ${userBToken}`)
        .send({});

      expect(res.status).toBe(403);
    });

    it('forbids User B from viewing, pausing, resuming, ending, or fetching participants of User A session (403)', async () => {
      const endpoints = [
        { method: 'get' as const, url: `/api/sessions/${activeSessionId}` },
        { method: 'get' as const, url: `/api/sessions/${activeSessionId}/participants` },
        { method: 'get' as const, url: `/api/sessions/${activeSessionId}/qr` },
        { method: 'post' as const, url: `/api/sessions/${activeSessionId}/pause` },
        { method: 'post' as const, url: `/api/sessions/${activeSessionId}/end` },
      ];

      for (const ep of endpoints) {
        const res = await request(server)
          [ep.method](ep.url)
          .set('Authorization', `Bearer ${userBToken}`);
        expect(res.status).toBe(403);
      }
    });

    it('enforces rate limiting on repeated join attempts (429)', async () => {
      let hit429 = false;
      for (let i = 0; i < 35; i++) {
        const res = await request(server)
          .post('/api/sessions/join')
          .send({
            sessionCode: 'ZZZZZZ',
            displayName: 'Spammer',
          });
        if (res.status === 429) {
          hit429 = true;
          break;
        }
      }
      expect(hit429).toBe(true);
    });
  });
});
