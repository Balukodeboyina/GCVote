import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

export const prisma = globalForPrisma.prisma || new PrismaClient();

// Enable SQLite WAL mode and busy timeout for safe concurrent reads/writes
prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL;').catch(() => {});
prisma.$queryRawUnsafe('PRAGMA busy_timeout = 5000;').catch(() => {});

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
