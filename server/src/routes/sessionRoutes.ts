import { Router } from 'express';
import {
  getSessionById,
  activateSession,
  pauseSession,
  resumeSession,
  endSession,
  getSessionParticipants,
  getSessionQr,
  lookupSessionByCode,
  joinSession,
  getParticipantSessionStatus,
} from '../controllers/sessionController.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { joinSessionSchema } from '../validation/session.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();

// Rate limiter for public participant joining & lookup attempts (30 requests per minute per IP)
const joinRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Too many join attempts. Please wait a minute before trying again.',
});

// Public participant endpoints (no presenter auth required)
router.get('/code/:sessionCode', joinRateLimiter, lookupSessionByCode);
router.get('/code/:sessionCode/status', getParticipantSessionStatus);
router.post('/join', joinRateLimiter, validate(joinSessionSchema), joinSession);

// Presenter session management endpoints (protected)
router.get('/:sessionId', requireAuth, getSessionById);
router.post('/:sessionId/activate', requireAuth, activateSession);
router.post('/:sessionId/pause', requireAuth, pauseSession);
router.post('/:sessionId/resume', requireAuth, resumeSession);
router.post('/:sessionId/end', requireAuth, endSession);
router.get('/:sessionId/participants', requireAuth, getSessionParticipants);
router.get('/:sessionId/qr', requireAuth, getSessionQr);

export default router;
