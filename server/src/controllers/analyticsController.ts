import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../models/prisma.js';
import { hashParticipantToken } from '../utils/sessionUtils.js';
import {
  getOpenTextResponsesPage,
  getParticipantQuestionStatus,
  getQuestionResponseSummary,
  ResponseValidationError,
} from '../services/responseService.js';
import {
  buildSessionCsvExport,
  buildSessionJsonExport,
  getHistoricalSessionDetail,
  getPresenterSessionHistory,
  getSessionLeaderboard,
  moderateQnaQuestion,
  updateLeaderboardVisibility,
  updateSessionVisibility,
  upvoteQnaQuestion,
} from '../services/analyticsService.js';
import { SocketManager } from '../sockets/index.js';

function extractParticipantToken(req: Request): string {
  const headerToken = req.headers['x-participant-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.body && typeof req.body.participantToken === 'string') {
    return req.body.participantToken.trim();
  }
  return '';
}

const moderateQnaSchema = z.object({
  isAnswered: z.boolean().optional(),
  isHidden: z.boolean().optional(),
});

const visibilitySchema = z.object({
  resultsVisible: z.boolean().optional(),
  revealAfterVote: z.boolean().optional(),
});

export async function getOpenTextPageHttp(
  req: Request<{ sessionId: string; questionId: string }, {}, {}, { page?: string; pageSize?: string; search?: string }>,
  res: Response
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { sessionId, questionId } = req.params;

    const session = await prisma.liveSession.findUnique({
      where: { id: sessionId },
      include: { presentation: { select: { ownerId: true } } },
    });

    if (!session) {
      res.status(404).json({ error: 'Live session not found.' });
      return;
    }
    if (session.presenterId !== userId || session.presentation.ownerId !== userId) {
      res.status(403).json({ error: 'Forbidden: You do not own this live session.' });
      return;
    }

    const question = await prisma.question.findFirst({
      where: { id: questionId, presentationId: session.presentationId },
      select: { id: true },
    });
    if (!question) {
      res.status(404).json({ error: 'Question does not belong to this session presentation.' });
      return;
    }

    const page = req.query.page ? parseInt(req.query.page, 10) : 1;
    const pageSize = req.query.pageSize ? parseInt(req.query.pageSize, 10) : 20;
    const search = typeof req.query.search === 'string' ? req.query.search : '';

    const result = await getOpenTextResponsesPage({
      sessionId,
      questionId,
      page: Number.isNaN(page) ? 1 : page,
      pageSize: Number.isNaN(pageSize) ? 20 : pageSize,
      search,
    });

    res.status(200).json(result);
  } catch (err) {
    console.error('[Analytics Error - OpenText Page]:', err);
    res.status(500).json({ error: 'Failed to fetch open text responses.' });
  }
}

export async function upvoteQnaHttp(
  req: Request<{ sessionId: string; responseId: string }>,
  res: Response
): Promise<void> {
  try {
    const { sessionId, responseId } = req.params;
    const participantToken = extractParticipantToken(req);

    if (!participantToken) {
      res.status(401).json({ error: 'Unauthorized: Participant token is required.' });
      return;
    }

    const tokenHash = hashParticipantToken(participantToken);
    const participant = await prisma.sessionParticipant.findFirst({
      where: { sessionId, participantTokenHash: tokenHash },
      select: { id: true },
    });
    if (!participant) {
      res.status(403).json({ error: 'Unauthorized: Invalid participant for this session.' });
      return;
    }

    const result = await upvoteQnaQuestion({
      sessionId,
      responseId,
      participantId: participant.id,
    });

    SocketManager.getInstance().broadcastQnaUpvote(result);

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    if (err instanceof ResponseValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[Analytics Error - QnA Upvote]:', err);
    res.status(500).json({ error: 'Failed to upvote Q&A question.' });
  }
}

export async function moderateQnaHttp(
  req: Request<{ sessionId: string; responseId: string }>,
  res: Response
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { sessionId, responseId } = req.params;
    const parsed = moderateQnaSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid moderation payload.' });
      return;
    }

    const result = await moderateQnaQuestion({
      sessionId,
      responseId,
      presenterId: userId,
      isAnswered: parsed.data.isAnswered,
      isHidden: parsed.data.isHidden,
    });

    SocketManager.getInstance().broadcastQnaStatus(result);

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    if (err instanceof ResponseValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[Analytics Error - QnA Moderate]:', err);
    res.status(500).json({ error: 'Failed to moderate Q&A question.' });
  }
}

export async function updateVisibilityHttp(
  req: Request<{ sessionId: string }>,
  res: Response
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { sessionId } = req.params;
    const parsed = visibilitySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid visibility payload.' });
      return;
    }

    const updated = await updateSessionVisibility({
      sessionId,
      presenterId: userId,
      resultsVisible: parsed.data.resultsVisible,
      revealAfterVote: parsed.data.revealAfterVote,
    });

    SocketManager.getInstance().broadcastResultsVisibility(sessionId, updated);

    res.status(200).json({
      success: true,
      ...updated,
    });
  } catch (err) {
    if (err instanceof ResponseValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[Analytics Error - Visibility]:', err);
    res.status(500).json({ error: 'Failed to update result visibility.' });
  }
}

export async function getPublicResultsHttp(
  req: Request<{ sessionId: string; questionId: string }, {}, {}, { qnaSort?: string }>,
  res: Response
): Promise<void> {
  try {
    const { sessionId, questionId } = req.params;
    const participantToken = extractParticipantToken(req);

    if (!participantToken) {
      res.status(401).json({ error: 'Unauthorized: Participant token is required.' });
      return;
    }

    const tokenHash = hashParticipantToken(participantToken);
    const participant = await prisma.sessionParticipant.findFirst({
      where: { sessionId, participantTokenHash: tokenHash },
      select: { id: true },
    });
    if (!participant) {
      res.status(403).json({ error: 'Unauthorized: Invalid participant for this session.' });
      return;
    }

    const session = await prisma.liveSession.findUnique({
      where: { id: sessionId },
      select: { presentationId: true, resultsVisible: true, revealAfterVote: true },
    });
    if (!session) {
      res.status(404).json({ error: 'Live session not found.' });
      return;
    }

    const question = await prisma.question.findFirst({
      where: { id: questionId, presentationId: session.presentationId },
      select: { id: true, type: true },
    });
    if (!question) {
      res.status(404).json({ error: 'Question not found in this session presentation.' });
      return;
    }

    const pStatus = await getParticipantQuestionStatus(sessionId, questionId, participant.id);
    const isVisible =
      session.resultsVisible ||
      (session.revealAfterVote && pStatus.hasSubmitted) ||
      question.type === 'Q_AND_A';

    if (!isVisible) {
      res.status(200).json({
        visible: false,
        resultsVisible: session.resultsVisible,
        revealAfterVote: session.revealAfterVote,
        summary: null,
      });
      return;
    }

    const connectedParticipants =
      SocketManager.getInstance().getConnectedParticipantCount(sessionId);
    const qnaSort = req.query.qnaSort === 'top' ? 'top' : 'newest';

    const summary = await getQuestionResponseSummary(
      sessionId,
      questionId,
      connectedParticipants,
      {
        includeHidden: false,
        qnaSort,
        participantId: participant.id,
      }
    );

    res.status(200).json({
      visible: true,
      resultsVisible: session.resultsVisible,
      revealAfterVote: session.revealAfterVote,
      summary,
    });
  } catch (err) {
    console.error('[Analytics Error - Public Results]:', err);
    res.status(500).json({ error: 'Failed to fetch public results.' });
  }
}

export async function getSessionHistoryHttp(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user!.id;
    const sessions = await getPresenterSessionHistory(userId);
    res.status(200).json({ sessions, total: sessions.length });
  } catch (err) {
    console.error('[Analytics Error - History]:', err);
    res.status(500).json({ error: 'Failed to fetch session history.' });
  }
}

export async function getHistoricalSessionDetailHttp(
  req: Request<{ sessionId: string }>,
  res: Response
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { sessionId } = req.params;
    const detail = await getHistoricalSessionDetail(sessionId, userId);
    res.status(200).json(detail);
  } catch (err) {
    if (err instanceof ResponseValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[Analytics Error - Session Detail]:', err);
    res.status(500).json({ error: 'Failed to fetch session results.' });
  }
}

export async function exportSessionHttp(
  req: Request<{ sessionId: string }, {}, {}, { format?: string }>,
  res: Response
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { sessionId } = req.params;
    const format = (req.query.format || 'csv').toLowerCase();

    if (format === 'csv') {
      const { filename, content } = await buildSessionCsvExport(sessionId, userId);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.status(200).send(content);
      return;
    }

    if (format === 'json') {
      const { filename, content } = await buildSessionJsonExport(sessionId, userId);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.status(200).send(content);
      return;
    }

    res.status(400).json({ error: 'Unsupported export format. Use "csv" or "json".' });
  } catch (err) {
    if (err instanceof ResponseValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[Analytics Error - Export]:', err);
    res.status(500).json({ error: 'Failed to export session results.' });
  }
}

const leaderboardVisibilitySchema = z.object({
  leaderboardVisible: z.boolean(),
});

export async function getPresenterLeaderboardHttp(
  req: Request<{ sessionId: string }>,
  res: Response
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { sessionId } = req.params;

    const session = await prisma.liveSession.findUnique({
      where: { id: sessionId },
      include: { presentation: { select: { ownerId: true } } },
    });
    if (!session) {
      res.status(404).json({ error: 'Live session not found.' });
      return;
    }
    if (session.presenterId !== userId || session.presentation.ownerId !== userId) {
      res.status(403).json({ error: 'Forbidden: You do not own this live session.' });
      return;
    }

    const leaderboard = await getSessionLeaderboard(sessionId);
    res.status(200).json({ visible: true, leaderboard });
  } catch (err) {
    console.error('[Analytics Error - Presenter Leaderboard]:', err);
    res.status(500).json({ error: 'Failed to fetch leaderboard.' });
  }
}

export async function getPublicLeaderboardHttp(
  req: Request<{ sessionId: string }>,
  res: Response
): Promise<void> {
  try {
    const { sessionId } = req.params;
    const participantToken = extractParticipantToken(req);
    if (!participantToken) {
      res.status(401).json({ error: 'Unauthorized: Participant token is required.' });
      return;
    }

    const tokenHash = hashParticipantToken(participantToken);
    const participant = await prisma.sessionParticipant.findFirst({
      where: { sessionId, participantTokenHash: tokenHash },
      select: { id: true },
    });
    if (!participant) {
      res.status(403).json({ error: 'Unauthorized: Invalid participant for this session.' });
      return;
    }

    const leaderboard = await getSessionLeaderboard(sessionId);
    if (!leaderboard.leaderboardVisible && !leaderboard.isFinal) {
      res.status(200).json({ visible: false, leaderboard: null });
      return;
    }

    res.status(200).json({ visible: true, leaderboard });
  } catch (err) {
    if (err instanceof ResponseValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[Analytics Error - Public Leaderboard]:', err);
    res.status(500).json({ error: 'Failed to fetch public leaderboard.' });
  }
}

export async function updateLeaderboardVisibilityHttp(
  req: Request<{ sessionId: string }>,
  res: Response
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { sessionId } = req.params;
    const parsed = leaderboardVisibilitySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid leaderboard visibility payload.' });
      return;
    }

    const updated = await updateLeaderboardVisibility({
      sessionId,
      presenterId: userId,
      leaderboardVisible: parsed.data.leaderboardVisible,
    });

    await SocketManager.getInstance().broadcastLeaderboardVisibility(
      sessionId,
      updated.leaderboardVisible
    );

    res.status(200).json({ success: true, ...updated });
  } catch (err) {
    if (err instanceof ResponseValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[Analytics Error - Leaderboard Visibility]:', err);
    res.status(500).json({ error: 'Failed to update leaderboard visibility.' });
  }
}
