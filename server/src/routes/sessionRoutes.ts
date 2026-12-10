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
import {
  submitResponseHttp,
  getMyQuestionStatusHttp,
  getSessionResponseSummaryHttp,
  getQuestionResponsesHttp,
} from '../controllers/responseController.js';
import {
  getOpenTextPageHttp,
  upvoteQnaHttp,
  moderateQnaHttp,
  updateVisibilityHttp,
  getPublicResultsHttp,
  getSessionHistoryHttp,
  getHistoricalSessionDetailHttp,
  exportSessionHttp,
  getPresenterLeaderboardHttp,
  getPublicLeaderboardHttp,
  updateLeaderboardVisibilityHttp,
} from '../controllers/analyticsController.js';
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

// Rate limiter for participant response submissions (60 requests per minute per IP)
const responseRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Too many response submissions. Please wait a moment before trying again.',
});

// Rate limiter for Q&A upvoting (30 upvotes per minute per IP)
const upvoteRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Too many upvote requests. Please wait a moment before trying again.',
});

// Rate limiter for participant status & public result polling (120 requests per minute per IP)
const participantReadRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: 'Too many status requests. Please slow down.',
});

// Public participant endpoints (no presenter auth required)
router.get('/code/:sessionCode', joinRateLimiter, lookupSessionByCode);
router.get('/code/:sessionCode/status', participantReadRateLimiter, getParticipantSessionStatus);
router.post('/join', joinRateLimiter, validate(joinSessionSchema), joinSession);

// Participant response & Q&A endpoints (authenticated via participantToken)
router.post('/:sessionId/responses', responseRateLimiter, submitResponseHttp);
router.get('/:sessionId/questions/:questionId/my-status', participantReadRateLimiter, getMyQuestionStatusHttp);
router.get('/:sessionId/questions/:questionId/public-results', participantReadRateLimiter, getPublicResultsHttp);
router.get('/:sessionId/public-leaderboard', participantReadRateLimiter, getPublicLeaderboardHttp);
router.post('/:sessionId/qna/:responseId/upvote', upvoteRateLimiter, upvoteQnaHttp);

// Presenter session history & analytics endpoints (protected)
router.get('/history', requireAuth, getSessionHistoryHttp);
router.get('/:sessionId', requireAuth, getSessionById);
router.post('/:sessionId/activate', requireAuth, activateSession);
router.post('/:sessionId/pause', requireAuth, pauseSession);
router.post('/:sessionId/resume', requireAuth, resumeSession);
router.post('/:sessionId/end', requireAuth, endSession);
router.get('/:sessionId/participants', requireAuth, getSessionParticipants);
router.get('/:sessionId/qr', requireAuth, getSessionQr);
router.get('/:sessionId/responses/summary', requireAuth, getSessionResponseSummaryHttp);
router.get('/:sessionId/questions/:questionId/responses', requireAuth, getQuestionResponsesHttp);
router.get('/:sessionId/questions/:questionId/open-text', requireAuth, getOpenTextPageHttp);
router.patch('/:sessionId/qna/:responseId/moderate', requireAuth, moderateQnaHttp);
router.patch('/:sessionId/visibility', requireAuth, updateVisibilityHttp);
router.get('/:sessionId/leaderboard', requireAuth, getPresenterLeaderboardHttp);
router.patch('/:sessionId/leaderboard-visibility', requireAuth, updateLeaderboardVisibilityHttp);
router.get('/:sessionId/results', requireAuth, getHistoricalSessionDetailHttp);
router.get('/:sessionId/export', requireAuth, exportSessionHttp);

export default router;
