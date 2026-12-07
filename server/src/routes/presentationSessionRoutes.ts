import { Router } from 'express';
import {
  startSession,
  getActiveSessionForPresentation,
  listPresentationSessions,
} from '../controllers/sessionController.js';
import { validate } from '../middleware/validate.js';
import { startSessionSchema } from '../validation/session.js';

const router = Router({ mergeParams: true });

router.post('/start', validate(startSessionSchema), startSession);
router.get('/active', getActiveSessionForPresentation);
router.get('/', listPresentationSessions);

export default router;
