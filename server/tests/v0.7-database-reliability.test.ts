import { describe, it, expect, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { prisma } from '../src/models/prisma.js';

describe('PulseVote v0.7 Database Reliability & SQLite WAL Tests', () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const uid of createdUserIds) {
      await prisma.user.delete({ where: { id: uid } }).catch(() => {});
    }
  });

  it('1. Verifies SQLite WAL journal mode, foreign keys, and integrity_check', async () => {
    const journalRows = await prisma.$queryRawUnsafe<Array<{ journal_mode: string }>>(
      'PRAGMA journal_mode;'
    );
    expect(journalRows[0]?.journal_mode?.toLowerCase()).toBe('wal');

    const fkRows = await prisma.$queryRawUnsafe<Array<{ foreign_keys: number }>>(
      'PRAGMA foreign_keys;'
    );
    expect(Number(fkRows[0]?.foreign_keys)).toBe(1);

    const integrity = await prisma.$queryRawUnsafe<Array<{ integrity_check: string }>>(
      'PRAGMA integrity_check;'
    );
    expect(integrity[0]?.integrity_check?.toLowerCase()).toBe('ok');
  });

  it('2. Verifies cascading deletes across User -> Presentation -> Question -> Option -> Session -> Responses', async () => {
    const ts = Date.now();
    const user = await prisma.user.create({
      data: {
        name: 'DB Test Owner',
        email: `db-cascade-${ts}@pulsevote.dev`,
        passwordHash: 'hashed',
      },
    });
    createdUserIds.push(user.id);

    const pres = await prisma.presentation.create({
      data: {
        title: 'Cascade Deck',
        ownerId: user.id,
        questions: {
          create: {
            type: 'MULTIPLE_CHOICE',
            questionText: 'Cascade Q?',
            position: 0,
            options: {
              create: [{ text: 'Yes', orderIndex: 0 }, { text: 'No', orderIndex: 1 }],
            },
          },
        },
      },
      include: { questions: { include: { options: true } } },
    });

    const q = pres.questions[0];
    const opt = q.options[0];

    const session = await prisma.liveSession.create({
      data: {
        presentationId: pres.id,
        presenterId: user.id,
        sessionCode: `DB${String(ts).slice(-4)}`,
        status: 'ACTIVE',
      },
    });

    const participant = await prisma.sessionParticipant.create({
      data: {
        sessionId: session.id,
        displayName: 'Voter',
        participantTokenHash: `hash_${ts}`,
      },
    });

    const resp = await prisma.questionResponse.create({
      data: {
        sessionId: session.id,
        questionId: q.id,
        participantId: participant.id,
        responseType: 'MULTIPLE_CHOICE',
        responseData: JSON.stringify({ optionIds: [opt.id] }),
        selectedOptions: { create: { optionId: opt.id } },
      },
    });

    await prisma.qnaUpvote.create({
      data: {
        responseId: resp.id,
        sessionId: session.id,
        participantId: participant.id,
      },
    });

    // Delete presentation and verify full cascade
    await prisma.presentation.delete({ where: { id: pres.id } });

    expect(await prisma.question.findUnique({ where: { id: q.id } })).toBeNull();
    expect(await prisma.option.findUnique({ where: { id: opt.id } })).toBeNull();
    expect(await prisma.liveSession.findUnique({ where: { id: session.id } })).toBeNull();
    expect(await prisma.sessionParticipant.findUnique({ where: { id: participant.id } })).toBeNull();
    expect(await prisma.questionResponse.findUnique({ where: { id: resp.id } })).toBeNull();
  });

  it('3. Enforces unique constraints and rejects invalid foreign keys', async () => {
    const ts = Date.now();
    const email = `db-unique-${ts}@pulsevote.dev`;
    const u1 = await prisma.user.create({
      data: { name: 'U1', email, passwordHash: 'x' },
    });
    createdUserIds.push(u1.id);

    await expect(
      prisma.user.create({ data: { name: 'U2', email, passwordHash: 'y' } })
    ).rejects.toThrow();

    await expect(
      prisma.presentation.create({
        data: { title: 'Orphan', ownerId: '00000000-0000-0000-0000-000000000000' },
      })
    ).rejects.toThrow();
  });

  it('4. Rolls back failed transactions atomically with zero partial writes', async () => {
    const ts = Date.now();
    const u = await prisma.user.create({
      data: { name: 'TxUser', email: `db-tx-${ts}@pulsevote.dev`, passwordHash: 'x' },
    });
    createdUserIds.push(u.id);

    await expect(
      prisma.$transaction(async (tx) => {
        await tx.presentation.create({
          data: { title: 'Should Rollback', ownerId: u.id },
        });
        throw new Error('Simulated mid-transaction failure');
      })
    ).rejects.toThrow('Simulated mid-transaction failure');

    const count = await prisma.presentation.count({ where: { ownerId: u.id } });
    expect(count).toBe(0);
  });

  it('5. Supports non-destructive live SQLite backup via VACUUM INTO', async () => {
    const backupPath = path.join(os.tmpdir(), `pulsevote-backup-${Date.now()}.db`);
    const escaped = backupPath.replace(/\\/g, '/').replace(/'/g, "''");

    await prisma.$executeRawUnsafe(`VACUUM INTO '${escaped}';`);
    expect(fs.existsSync(backupPath)).toBe(true);
    expect(fs.statSync(backupPath).size).toBeGreaterThan(0);

    fs.unlinkSync(backupPath);
  });
});
