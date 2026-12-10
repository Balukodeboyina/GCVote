import express, { Express, NextFunction, Request, Response } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { ENV, getAllowedOrigins } from './config/env.js';
import { SocketManager } from './sockets/index.js';
import { SystemHealth } from '@pulsevote/shared';
import authRoutes from './routes/authRoutes.js';
import presentationRoutes from './routes/presentationRoutes.js';
import sessionRoutes from './routes/sessionRoutes.js';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');

  // Security headers
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    next();
  });

  app.use(
    cors({
      origin: getAllowedOrigins(ENV.CLIENT_URL),
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));

  // Health check endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    const socketStats = SocketManager.getInstance().getStats();

    const health: SystemHealth = {
      status: 'ok',
      service: 'PulseVote Backend API & Realtime Server',
      version: '0.1.0',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      connections: {
        activeSessions: socketStats.activeSessions,
        activeSockets: socketStats.activeSockets,
      },
    };

    res.status(200).json(health);
  });

  // Authentication routes
  app.use('/api/auth', authRoutes);

  // Presentation CRUD routes
  app.use('/api/presentations', presentationRoutes);

  // Live session & participant joining routes
  app.use('/api/sessions', sessionRoutes);

  // 404 handler for unknown API routes
  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint not found' });
  });

  // Global error handler — never expose stack traces or internal details
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const e = err as { type?: string; status?: number; statusCode?: number; message?: string };
    if (e?.type === 'entity.parse.failed' || (err instanceof SyntaxError && e?.status === 400)) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    if (e?.type === 'entity.too.large' || e?.status === 413 || e?.statusCode === 413) {
      res.status(413).json({ error: 'Request payload too large.' });
      return;
    }
    console.error('[Unhandled Server Error]:', err instanceof Error ? err.message : 'Unknown error');
    res.status(500).json({ error: 'An unexpected internal error occurred.' });
  });

  return app;
}
