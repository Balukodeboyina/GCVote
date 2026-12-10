import { Request, Response } from 'express';
import { prisma } from '../models/prisma.js';
import {
  buildJoinUrl,
  generateParticipantToken,
  generateQrCodeDataUrl,
  generateSessionCode,
  hashParticipantToken,
  isValidStatusTransition,
} from '../utils/sessionUtils.js';
import { JoinSessionInput, StartSessionInput } from '../validation/session.js';
import { SessionStatus, WS_EVENTS } from '@pulsevote/shared';
import { SocketManager } from '../sockets/index.js';

const ACTIVE_STATUSES = ['WAITING', 'ACTIVE', 'PAUSED'];

const PARTICIPANT_SAFE_SELECT = {
  id: true,
  sessionId: true,
  displayName: true,
  joinedAt: true,
  lastSeenAt: true,
} as const;

async function verifyPresentationOwner(presentationId: string, userId: string) {
  const presentation = await prisma.presentation.findUnique({
    where: { id: presentationId },
  });

  if (!presentation) {
    return { error: 'Presentation not found.', status: 404 as const, presentation: null };
  }

  if (presentation.ownerId !== userId) {
    return {
      error: 'You do not have permission to manage sessions for this presentation.',
      status: 403 as const,
      presentation: null,
    };
  }

  return { error: null, status: 200 as const, presentation };
}

async function verifySessionOwner(sessionId: string, userId: string) {
  const session = await prisma.liveSession.findUnique({
    where: { id: sessionId },
    include: {
      presentation: {
        select: { id: true, title: true, ownerId: true },
      },
      _count: {
        select: { participants: true },
      },
    },
  });

  if (!session) {
    return { error: 'Live session not found.', status: 404 as const, session: null };
  }

  if (session.presenterId !== userId || session.presentation.ownerId !== userId) {
    return {
      error: 'You do not have permission to manage this live session.',
      status: 403 as const,
      session: null,
    };
  }

  return { error: null, status: 200 as const, session };
}

async function formatPresenterSessionResponse(session: {
  id: string;
  presentationId: string;
  presenterId: string;
  sessionCode: string;
  status: string;
  currentQuestionIndex?: number;
  startedAt: Date | null;
  endedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  presentation?: { title: string };
  _count?: { participants: number };
}) {
  const joinUrl = buildJoinUrl(session.sessionCode);
  const qrCodeDataUrl = await generateQrCodeDataUrl(joinUrl);

  return {
    id: session.id,
    presentationId: session.presentationId,
    presentationTitle: session.presentation?.title,
    presenterId: session.presenterId,
    sessionCode: session.sessionCode,
    status: session.status as SessionStatus,
    currentQuestionIndex: session.currentQuestionIndex ?? 0,
    startedAt: session.startedAt ? session.startedAt.toISOString() : null,
    endedAt: session.endedAt ? session.endedAt.toISOString() : null,
    createdAt: session.createdAt.toISOString(),
    updatedAt: session.updatedAt.toISOString(),
    participantCount: session._count?.participants ?? 0,
    joinUrl,
    qrCodeDataUrl,
  };
}

/**
 * POST /api/presentations/:presentationId/sessions/start
 * Starts a new live session for a presentation (defaults to WAITING lobby unless startImmediately is true).
 */
export async function startSession(
  req: Request<{ presentationId: string }, {}, StartSessionInput>,
  res: Response
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { presentationId } = req.params;
    const startImmediately = req.body?.startImmediately ?? false;

    const check = await verifyPresentationOwner(presentationId, userId);
    if (check.error) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    // Prevent multiple active/waiting/paused sessions for the same presentation
    const existingActive = await prisma.liveSession.findFirst({
      where: {
        presentationId,
        status: { in: ACTIVE_STATUSES },
      },
      include: {
        presentation: { select: { title: true } },
        _count: { select: { participants: true } },
      },
    });

    if (existingActive) {
      res.status(409).json({
        error: 'An active session already exists for this presentation.',
        session: await formatPresenterSessionResponse(existingActive),
      });
      return;
    }

    // Generate a unique, unpredictable session code
    let sessionCode = '';
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = generateSessionCode(6);
      const collision = await prisma.liveSession.findUnique({
        where: { sessionCode: candidate },
        select: { id: true },
      });
      if (!collision) {
        sessionCode = candidate;
        break;
      }
    }

    if (!sessionCode) {
      res.status(500).json({ error: 'Unable to generate a unique session code. Please try again.' });
      return;
    }

    const initialStatus: SessionStatus = startImmediately ? 'ACTIVE' : 'WAITING';
    const created = await prisma.liveSession.create({
      data: {
        presentationId,
        presenterId: userId,
        sessionCode,
        status: initialStatus,
        startedAt: startImmediately ? new Date() : null,
      },
      include: {
        presentation: { select: { title: true } },
        _count: { select: { participants: true } },
      },
    });

    if (startImmediately) {
      await SocketManager.getInstance().startCurrentQuestionTimer(created.id);
    }

    res.status(201).json({
      message: 'Live session created successfully.',
      session: await formatPresenterSessionResponse(created),
    });
  } catch (error) {
    console.error('[Session Error - Start]:', error);
    res.status(500).json({ error: 'Failed to start live session.' });
  }
}

/**
 * GET /api/presentations/:presentationId/sessions/active
 * Returns the active (WAITING, ACTIVE, or PAUSED) session for a presentation, if any.
 */
export async function getActiveSessionForPresentation(
  req: Request<{ presentationId: string }>,
  res: Response
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { presentationId } = req.params;

    const check = await verifyPresentationOwner(presentationId, userId);
    if (check.error) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    const active = await prisma.liveSession.findFirst({
      where: {
        presentationId,
        status: { in: ACTIVE_STATUSES },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        presentation: { select: { title: true } },
        _count: { select: { participants: true } },
        participants: {
          orderBy: { joinedAt: 'desc' },
          select: PARTICIPANT_SAFE_SELECT,
        },
      },
    });

    if (!active) {
      res.status(200).json({ session: null, participants: [] });
      return;
    }

    res.status(200).json({
      session: await formatPresenterSessionResponse(active),
      participants: active.participants,
    });
  } catch (error) {
    console.error('[Session Error - GetActive]:', error);
    res.status(500).json({ error: 'Failed to fetch active session.' });
  }
}

/**
 * GET /api/presentations/:presentationId/sessions
 * Lists all sessions (including ENDED) for a presentation.
 */
export async function listPresentationSessions(
  req: Request<{ presentationId: string }>,
  res: Response
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { presentationId } = req.params;

    const check = await verifyPresentationOwner(presentationId, userId);
    if (check.error) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    const sessions = await prisma.liveSession.findMany({
      where: { presentationId },
      orderBy: { createdAt: 'desc' },
      include: {
        presentation: { select: { title: true } },
        _count: { select: { participants: true } },
      },
    });

    const formatted = await Promise.all(sessions.map(formatPresenterSessionResponse));
    res.status(200).json({ sessions: formatted, total: formatted.length });
  } catch (error) {
    console.error('[Session Error - List]:', error);
    res.status(500).json({ error: 'Failed to fetch sessions.' });
  }
}

/**
 * GET /api/sessions/:sessionId
 * Returns details, QR code, and participants for a specific session owned by the presenter.
 */
export async function getSessionById(
  req: Request<{ sessionId: string }>,
  res: Response
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { sessionId } = req.params;

    const check = await verifySessionOwner(sessionId, userId);
    if (check.error || !check.session) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    const participants = await prisma.sessionParticipant.findMany({
      where: { sessionId },
      orderBy: { joinedAt: 'desc' },
      select: PARTICIPANT_SAFE_SELECT,
    });

    res.status(200).json({
      session: await formatPresenterSessionResponse(check.session),
      participants,
    });
  } catch (error) {
    console.error('[Session Error - GetById]:', error);
    res.status(500).json({ error: 'Failed to fetch session details.' });
  }
}

async function transitionSessionStatus(
  req: Request<{ sessionId: string }>,
  res: Response,
  targetStatus: SessionStatus
): Promise<void> {
  const userId = req.user!.id;
  const { sessionId } = req.params;

  const check = await verifySessionOwner(sessionId, userId);
  if (check.error || !check.session) {
    res.status(check.status).json({ error: check.error });
    return;
  }

  const currentStatus = check.session.status;
  if (!isValidStatusTransition(currentStatus, targetStatus)) {
    res.status(400).json({
      error: `Cannot transition session from ${currentStatus} to ${targetStatus}.`,
    });
    return;
  }

  const updateData: {
    status: SessionStatus;
    startedAt?: Date;
    endedAt?: Date;
  } = {
    status: targetStatus,
  };

  if (targetStatus === 'ACTIVE' && !check.session.startedAt) {
    updateData.startedAt = new Date();
  }
  if (targetStatus === 'ENDED') {
    updateData.endedAt = new Date();
  }

  const updated = await prisma.liveSession.update({
    where: { id: sessionId },
    data: updateData,
    include: {
      presentation: { select: { title: true } },
      _count: { select: { participants: true } },
    },
  });

  const eventMap: Record<SessionStatus, string> = {
    WAITING: WS_EVENTS.PRESENTATION_STATE_SYNC,
    ACTIVE:
      currentStatus === 'WAITING'
        ? WS_EVENTS.SESSION_STARTED
        : WS_EVENTS.SESSION_RESUMED,
    PAUSED: WS_EVENTS.SESSION_PAUSED,
    ENDED: WS_EVENTS.SESSION_ENDED,
  };

  const socketManager = SocketManager.getInstance();
  if (targetStatus === 'PAUSED' || targetStatus === 'ENDED') {
    socketManager.clearSessionTimer(updated.id);
  } else if (targetStatus === 'ACTIVE' && currentStatus === 'WAITING') {
    await socketManager.startCurrentQuestionTimer(updated.id);
  }

  await socketManager.broadcastSessionLifecycle(
    updated.id,
    eventMap[targetStatus],
    updated.sessionCode,
    targetStatus
  );

  if (targetStatus === 'ENDED') {
    socketManager.scheduleSessionCleanup(updated.id);
  }

  res.status(200).json({
    message: `Session transitioned to ${targetStatus}.`,
    session: await formatPresenterSessionResponse(updated),
  });
}

export async function activateSession(req: Request<{ sessionId: string }>, res: Response): Promise<void> {
  try {
    await transitionSessionStatus(req, res, 'ACTIVE');
  } catch (error) {
    console.error('[Session Error - Activate]:', error);
    res.status(500).json({ error: 'Failed to activate session.' });
  }
}

export async function pauseSession(req: Request<{ sessionId: string }>, res: Response): Promise<void> {
  try {
    await transitionSessionStatus(req, res, 'PAUSED');
  } catch (error) {
    console.error('[Session Error - Pause]:', error);
    res.status(500).json({ error: 'Failed to pause session.' });
  }
}

export async function resumeSession(req: Request<{ sessionId: string }>, res: Response): Promise<void> {
  try {
    await transitionSessionStatus(req, res, 'ACTIVE');
  } catch (error) {
    console.error('[Session Error - Resume]:', error);
    res.status(500).json({ error: 'Failed to resume session.' });
  }
}

export async function endSession(req: Request<{ sessionId: string }>, res: Response): Promise<void> {
  try {
    await transitionSessionStatus(req, res, 'ENDED');
  } catch (error) {
    console.error('[Session Error - End]:', error);
    res.status(500).json({ error: 'Failed to end session.' });
  }
}

/**
 * GET /api/sessions/:sessionId/participants
 * Lists participants in a session owned by the presenter (without token hashes).
 */
export async function getSessionParticipants(
  req: Request<{ sessionId: string }>,
  res: Response
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { sessionId } = req.params;

    const check = await verifySessionOwner(sessionId, userId);
    if (check.error) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    const participants = await prisma.sessionParticipant.findMany({
      where: { sessionId },
      orderBy: { joinedAt: 'desc' },
      select: PARTICIPANT_SAFE_SELECT,
    });

    res.status(200).json({
      participants,
      participantCount: participants.length,
    });
  } catch (error) {
    console.error('[Session Error - Participants]:', error);
    res.status(500).json({ error: 'Failed to fetch session participants.' });
  }
}

/**
 * GET /api/sessions/:sessionId/qr
 * Generates/returns the QR code data URL and join URL for a presenter's session.
 */
export async function getSessionQr(
  req: Request<{ sessionId: string }>,
  res: Response
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { sessionId } = req.params;

    const check = await verifySessionOwner(sessionId, userId);
    if (check.error || !check.session) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    const joinUrl = buildJoinUrl(check.session.sessionCode);
    const qrCodeDataUrl = await generateQrCodeDataUrl(joinUrl);

    res.status(200).json({
      sessionCode: check.session.sessionCode,
      joinUrl,
      qrCodeDataUrl,
    });
  } catch (error) {
    console.error('[Session Error - QR]:', error);
    res.status(500).json({ error: 'Failed to generate QR code.' });
  }
}

/* ============================================================================
 * PUBLIC PARTICIPANT ENDPOINTS
 * ============================================================================ */

/**
 * GET /api/sessions/code/:sessionCode
 * Public lookup for participants checking a session code or scanning a QR code.
 */
export async function lookupSessionByCode(
  req: Request<{ sessionCode: string }>,
  res: Response
): Promise<void> {
  try {
    const sessionCode = (req.params.sessionCode || '').trim().toUpperCase();
    if (!sessionCode || sessionCode.length < 4) {
      res.status(400).json({ error: 'Please enter a valid session code.' });
      return;
    }

    const session = await prisma.liveSession.findUnique({
      where: { sessionCode },
      include: {
        presentation: {
          select: { title: true },
        },
      },
    });

    if (!session) {
      res.status(404).json({ error: 'Invalid session code. Please check and try again.' });
      return;
    }

    if (session.status === 'ENDED') {
      res.status(410).json({
        error: 'This session has ended and is no longer accepting participants.',
        status: 'ENDED',
      });
      return;
    }

    res.status(200).json({
      session: {
        id: session.id,
        sessionCode: session.sessionCode,
        status: session.status,
        presentationTitle: session.presentation.title,
        startedAt: session.startedAt ? session.startedAt.toISOString() : null,
      },
    });
  } catch (error) {
    console.error('[Session Error - Lookup]:', error);
    res.status(500).json({ error: 'Failed to look up session.' });
  }
}

/**
 * POST /api/sessions/join
 * Public endpoint for participants to join or rejoin a session without a presenter account.
 */
export async function joinSession(
  req: Request<{}, {}, JoinSessionInput>,
  res: Response
): Promise<void> {
  try {
    const { sessionCode, displayName, participantToken } = req.body;

    const session = await prisma.liveSession.findUnique({
      where: { sessionCode },
      include: {
        presentation: { select: { title: true } },
      },
    });

    if (!session) {
      res.status(404).json({ error: 'Invalid session code. Please check and try again.' });
      return;
    }

    if (session.status === 'ENDED') {
      res.status(410).json({
        error: 'This session has ended and is no longer accepting participants.',
      });
      return;
    }

    // Rejoin flow if participantToken is provided
    if (participantToken) {
      const tokenHash = hashParticipantToken(participantToken);
      const existingParticipant = await prisma.sessionParticipant.findFirst({
        where: {
          sessionId: session.id,
          participantTokenHash: tokenHash,
        },
      });

      if (!existingParticipant) {
        res.status(401).json({
          error: 'Invalid or expired participant identity for this session.',
        });
        return;
      }

      const updatedParticipant = await prisma.sessionParticipant.update({
        where: { id: existingParticipant.id },
        data: {
          lastSeenAt: new Date(),
          displayName,
        },
        select: PARTICIPANT_SAFE_SELECT,
      });

      res.status(200).json({
        message: 'Rejoined session successfully.',
        rejoined: true,
        participant: updatedParticipant,
        session: {
          id: session.id,
          sessionCode: session.sessionCode,
          status: session.status,
          presentationTitle: session.presentation.title,
          startedAt: session.startedAt ? session.startedAt.toISOString() : null,
        },
      });
      return;
    }

    // New participant registration
    const rawToken = generateParticipantToken();
    const tokenHash = hashParticipantToken(rawToken);

    const participant = await prisma.sessionParticipant.create({
      data: {
        sessionId: session.id,
        displayName,
        participantTokenHash: tokenHash,
      },
      select: PARTICIPANT_SAFE_SELECT,
    });

    res.status(201).json({
      message: 'Joined session successfully.',
      rejoined: false,
      participantToken: rawToken,
      participant,
      session: {
        id: session.id,
        sessionCode: session.sessionCode,
        status: session.status,
        presentationTitle: session.presentation.title,
        startedAt: session.startedAt ? session.startedAt.toISOString() : null,
      },
    });
  } catch (error) {
    console.error('[Session Error - Join]:', error);
    res.status(500).json({ error: 'Failed to join live session.' });
  }
}

/**
 * GET /api/sessions/code/:sessionCode/status
 * Allows an already-joined participant (with x-participant-token) to poll session status.
 */
export async function getParticipantSessionStatus(
  req: Request<{ sessionCode: string }>,
  res: Response
): Promise<void> {
  try {
    const sessionCode = (req.params.sessionCode || '').trim().toUpperCase();
    const rawToken = req.header('x-participant-token');

    if (!rawToken) {
      res.status(401).json({ error: 'Participant token is required.' });
      return;
    }

    const session = await prisma.liveSession.findUnique({
      where: { sessionCode },
      include: {
        presentation: { select: { title: true } },
      },
    });

    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }

    const tokenHash = hashParticipantToken(rawToken);
    const participant = await prisma.sessionParticipant.findFirst({
      where: {
        sessionId: session.id,
        participantTokenHash: tokenHash,
      },
    });

    if (!participant) {
      res.status(401).json({ error: 'Invalid participant identity for this session.' });
      return;
    }

    const updatedParticipant = await prisma.sessionParticipant.update({
      where: { id: participant.id },
      data: { lastSeenAt: new Date() },
      select: PARTICIPANT_SAFE_SELECT,
    });

    res.status(200).json({
      participant: updatedParticipant,
      session: {
        id: session.id,
        sessionCode: session.sessionCode,
        status: session.status,
        presentationTitle: session.presentation.title,
        startedAt: session.startedAt ? session.startedAt.toISOString() : null,
        endedAt: session.endedAt ? session.endedAt.toISOString() : null,
      },
    });
  } catch (error) {
    console.error('[Session Error - ParticipantStatus]:', error);
    res.status(500).json({ error: 'Failed to fetch session status.' });
  }
}
