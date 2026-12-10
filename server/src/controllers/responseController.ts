import { Request, Response } from 'express';
import { prisma } from '../models/prisma.js';
import { hashParticipantToken } from '../utils/sessionUtils.js';
import { responseSubmitPayloadSchema } from '../validation/socketEvents.js';
import {
  getParticipantQuestionStatus,
  getQuestionResponseSummary,
  ResponseValidationError,
  submitQuestionResponse,
} from '../services/responseService.js';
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

export async function submitResponseHttp(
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
      where: {
        sessionId,
        participantTokenHash: tokenHash,
      },
      select: { id: true },
    });

    if (!participant) {
      res.status(403).json({ error: 'Unauthorized: Invalid participant for this session.' });
      return;
    }

    const rawBody = {
      ...(typeof req.body === 'object' && req.body !== null ? req.body : {}),
      sessionId: req.body?.sessionId || sessionId,
    };

    const parsed = responseSubmitPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.errors[0]?.message || 'Invalid response payload.',
      });
      return;
    }

    const socketManager = SocketManager.getInstance();
    const connectedParticipants = socketManager.getConnectedParticipantCount(sessionId);

    const result = await submitQuestionResponse({
      sessionId,
      participantId: participant.id,
      payload: parsed.data,
      connectedParticipants,
    });

    await socketManager.broadcastResponseResult(result, participant.id);

    res.status(201).json({
      success: true,
      responseId: result.responseId,
      participantStatus: result.participantStatus,
      quizFeedback: result.quizFeedback ?? null,
      summary: result.summary,
      message: 'Response submitted successfully.',
    });
  } catch (err) {
    if (err instanceof ResponseValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[Response Error - HTTP Submit]:', err);
    res.status(500).json({ error: 'Failed to submit response.' });
  }
}

export async function getMyQuestionStatusHttp(
  req: Request<{ sessionId: string; questionId: string }>,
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
      where: {
        sessionId,
        participantTokenHash: tokenHash,
      },
      select: { id: true },
    });

    if (!participant) {
      res.status(403).json({ error: 'Unauthorized: Invalid participant for this session.' });
      return;
    }

    const session = await prisma.liveSession.findUnique({
      where: { id: sessionId },
      select: { presentationId: true },
    });

    if (!session) {
      res.status(404).json({ error: 'Live session not found.' });
      return;
    }

    const question = await prisma.question.findFirst({
      where: { id: questionId, presentationId: session.presentationId },
      select: { id: true },
    });

    if (!question) {
      res.status(404).json({ error: 'Question not found in this session presentation.' });
      return;
    }

    const status = await getParticipantQuestionStatus(sessionId, questionId, participant.id);
    res.status(200).json({ status });
  } catch (err) {
    if (err instanceof ResponseValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[Response Error - My Status]:', err);
    res.status(500).json({ error: 'Failed to fetch response status.' });
  }
}

export async function getSessionResponseSummaryHttp(
  req: Request<{ sessionId: string }, {}, {}, { questionId?: string }>,
  res: Response
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { sessionId } = req.params;
    const requestedQuestionId =
      typeof req.query.questionId === 'string' ? req.query.questionId : undefined;

    const session = await prisma.liveSession.findUnique({
      where: { id: sessionId },
      include: {
        presentation: {
          select: {
            ownerId: true,
            questions: {
              orderBy: { position: 'asc' },
              select: { id: true },
            },
          },
        },
      },
    });

    if (!session) {
      res.status(404).json({ error: 'Live session not found.' });
      return;
    }

    if (session.presenterId !== userId || session.presentation.ownerId !== userId) {
      res.status(403).json({ error: 'Forbidden: You do not own this live session.' });
      return;
    }

    const questions = session.presentation.questions;
    if (questions.length === 0) {
      res.status(200).json({ summary: null });
      return;
    }

    let targetQuestionId = requestedQuestionId;
    if (targetQuestionId) {
      const belongs = questions.some((q) => q.id === targetQuestionId);
      if (!belongs) {
        res.status(404).json({ error: 'Question does not belong to this session presentation.' });
        return;
      }
    } else {
      const idx = Math.min(Math.max(0, session.currentQuestionIndex), questions.length - 1);
      targetQuestionId = questions[idx].id;
    }

    const connectedParticipants =
      SocketManager.getInstance().getConnectedParticipantCount(sessionId);

    const summary = await getQuestionResponseSummary(
      sessionId,
      targetQuestionId,
      connectedParticipants
    );

    res.status(200).json({ summary });
  } catch (err) {
    if (err instanceof ResponseValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[Response Error - Summary]:', err);
    res.status(500).json({ error: 'Failed to fetch response summary.' });
  }
}

export async function getQuestionResponsesHttp(
  req: Request<{ sessionId: string; questionId: string }>,
  res: Response
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { sessionId, questionId } = req.params;

    const session = await prisma.liveSession.findUnique({
      where: { id: sessionId },
      include: {
        presentation: { select: { ownerId: true } },
      },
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

    const connectedParticipants =
      SocketManager.getInstance().getConnectedParticipantCount(sessionId);

    const summary = await getQuestionResponseSummary(
      sessionId,
      questionId,
      connectedParticipants
    );

    res.status(200).json({ summary });
  } catch (err) {
    if (err instanceof ResponseValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[Response Error - Question Responses]:', err);
    res.status(500).json({ error: 'Failed to fetch question responses.' });
  }
}
