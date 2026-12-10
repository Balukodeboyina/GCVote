import http from 'http';
import { createApp } from './app.js';
import { ENV } from './config/env.js';
import { SocketManager } from './sockets/index.js';
import { prisma } from './models/prisma.js';

const app = createApp();
const server = http.createServer(app);

// Initialize Socket.io
SocketManager.getInstance().init(server, ENV.CLIENT_URL);

server.listen(ENV.PORT, () => {
  console.log(`[PulseVote] Server listening on http://localhost:${ENV.PORT}`);
  console.log(`[PulseVote] Environment: ${ENV.NODE_ENV}`);
  console.log(`[PulseVote] Client origin allowed: ${ENV.CLIENT_URL}`);
});

let isShuttingDown = false;
async function gracefulShutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[PulseVote] Received ${signal}. Shutting down gracefully...`);

  const io = SocketManager.getInstance().getIO();
  if (io) {
    io.close();
  }

  server.close(async () => {
    try {
      await prisma.$disconnect();
      console.log('[PulseVote] Database connection closed.');
      process.exit(0);
    } catch (err) {
      console.error('[PulseVote] Error during shutdown:', err);
      process.exit(1);
    }
  });

  // Force exit if connections hang beyond 10s
  setTimeout(() => {
    console.error('[PulseVote] Forced shutdown after timeout.');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  console.error('[PulseVote] Unhandled Promise Rejection:', reason instanceof Error ? reason.message : reason);
});

export { app, server };
