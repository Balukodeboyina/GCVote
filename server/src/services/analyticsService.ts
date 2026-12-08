import { HistoricalSessionDetail, QuestionResponseSummary, QuestionType, SessionStatus } from '@pulsevote/shared';
import { prisma } from '../models/prisma.js';
import { getQuestionResponseSummary, ResponseValidationError } from './responseService.js';

export interface QnaUpvoteResult {
  sessionId: string;
  questionId: string;
  responseId: string;
  upvotesCount: number;
}

export interface QnaModerationResult {
  sessionId: string;
  questionId: string;
  responseId: string;
  isAnswered: boolean;
  isHidden: boolean;
}

/**
 * Neutralizes CSV formula injection (CWE-1236) and applies RFC 4180 escaping.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '""';
  }
  let str = String(value);
  // Prefix dangerous formula-triggering leading characters (even after leading spaces)
  if (/^[\s]*[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

/**
 * Allows a session participant to upvote a Q&A question once.
 */
export async function upvoteQnaQuestion(params: {
  sessionId: string;
  responseId: string;
  participantId: string;
}): Promise<QnaUpvoteResult> {
  const { sessionId, responseId, participantId } = params;

  const session = await prisma.liveSession.findUnique({
    where: { id: sessionId },
    select: { id: true, status: true },
  });

  if (!session) {
    throw new ResponseValidationError('Live session not found.', 404);
  }
  if (session.status === 'ENDED') {
    throw new ResponseValidationError('Cannot upvote in an ended session.', 409);
  }

  const participant = await prisma.sessionParticipant.findFirst({
    where: { id: participantId, sessionId },
    select: { id: true },
  });
  if (!participant) {
    throw new ResponseValidationError('Unauthorized: Participant does not belong to this session.', 403);
  }

  const response = await prisma.questionResponse.findFirst({
    where: { id: responseId, sessionId, responseType: 'Q_AND_A' },
    select: { id: true, questionId: true, isHidden: true },
  });
  if (!response) {
    throw new ResponseValidationError('Q&A question not found in this session.', 404);
  }
  if (response.isHidden) {
    throw new ResponseValidationError('This Q&A question has been hidden by the presenter.', 403);
  }

  try {
    const updated = await prisma.$transaction(async (tx) => {
      await tx.qnaUpvote.create({
        data: {
          responseId,
          sessionId,
          participantId,
        },
      });
      return tx.questionResponse.update({
        where: { id: responseId },
        data: { upvotesCount: { increment: 1 } },
        select: { upvotesCount: true },
      });
    });

    return {
      sessionId,
      questionId: response.questionId,
      responseId,
      upvotesCount: updated.upvotesCount,
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'P2002') {
      throw new ResponseValidationError('You have already upvoted this question.', 409);
    }
    throw err;
  }
}

/**
 * Allows the session's presenter to mark a Q&A question answered or hidden.
 */
export async function moderateQnaQuestion(params: {
  sessionId: string;
  responseId: string;
  presenterId: string;
  isAnswered?: boolean;
  isHidden?: boolean;
}): Promise<QnaModerationResult> {
  const { sessionId, responseId, presenterId, isAnswered, isHidden } = params;

  const session = await prisma.liveSession.findUnique({
    where: { id: sessionId },
    include: { presentation: { select: { ownerId: true } } },
  });

  if (!session) {
    throw new ResponseValidationError('Live session not found.', 404);
  }
  if (session.presenterId !== presenterId || session.presentation.ownerId !== presenterId) {
    throw new ResponseValidationError('Forbidden: Only the session presenter can moderate Q&A.', 403);
  }

  const existing = await prisma.questionResponse.findFirst({
    where: { id: responseId, sessionId, responseType: 'Q_AND_A' },
    select: { id: true, questionId: true, isAnswered: true, isHidden: true },
  });

  if (!existing) {
    throw new ResponseValidationError('Q&A question not found in this session.', 404);
  }

  const updated = await prisma.questionResponse.update({
    where: { id: responseId },
    data: {
      ...(typeof isAnswered === 'boolean' ? { isAnswered } : {}),
      ...(typeof isHidden === 'boolean' ? { isHidden } : {}),
    },
    select: { isAnswered: true, isHidden: true },
  });

  return {
    sessionId,
    questionId: existing.questionId,
    responseId,
    isAnswered: updated.isAnswered,
    isHidden: updated.isHidden,
  };
}

/**
 * Updates presenter result visibility settings for a session.
 */
export async function updateSessionVisibility(params: {
  sessionId: string;
  presenterId: string;
  resultsVisible?: boolean;
  revealAfterVote?: boolean;
}) {
  const { sessionId, presenterId, resultsVisible, revealAfterVote } = params;

  const session = await prisma.liveSession.findUnique({
    where: { id: sessionId },
    include: { presentation: { select: { ownerId: true } } },
  });

  if (!session) {
    throw new ResponseValidationError('Live session not found.', 404);
  }
  if (session.presenterId !== presenterId || session.presentation.ownerId !== presenterId) {
    throw new ResponseValidationError('Forbidden: Only the session presenter can control result visibility.', 403);
  }

  const updated = await prisma.liveSession.update({
    where: { id: sessionId },
    data: {
      ...(typeof resultsVisible === 'boolean' ? { resultsVisible } : {}),
      ...(typeof revealAfterVote === 'boolean' ? { revealAfterVote } : {}),
    },
    select: { resultsVisible: true, revealAfterVote: true },
  });

  return updated;
}

/**
 * Lists completed/past sessions owned by the presenter for historical review.
 */
export async function getPresenterSessionHistory(presenterId: string) {
  const sessions = await prisma.liveSession.findMany({
    where: {
      presenterId,
      status: 'ENDED',
    },
    orderBy: { endedAt: 'desc' },
    include: {
      presentation: { select: { title: true } },
      _count: {
        select: {
          participants: true,
          questionResponses: true,
        },
      },
    },
  });

  return sessions.map((s) => ({
    id: s.id,
    presentationId: s.presentationId,
    presentationTitle: s.presentation.title,
    presenterId: s.presenterId,
    sessionCode: s.sessionCode,
    status: s.status as SessionStatus,
    currentQuestionIndex: s.currentQuestionIndex,
    startedAt: s.startedAt ? s.startedAt.toISOString() : null,
    endedAt: s.endedAt ? s.endedAt.toISOString() : null,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
    participantCount: s._count.participants,
    totalResponses: s._count.questionResponses,
  }));
}

/**
 * Returns full question-wise results for a session owned by the presenter.
 */
export async function getHistoricalSessionDetail(
  sessionId: string,
  presenterId: string
): Promise<HistoricalSessionDetail> {
  const session = await prisma.liveSession.findUnique({
    where: { id: sessionId },
    include: {
      presentation: {
        select: {
          id: true,
          title: true,
          ownerId: true,
          questions: {
            orderBy: { position: 'asc' },
            select: { id: true, type: true, questionText: true, position: true },
          },
        },
      },
      _count: {
        select: {
          participants: true,
          questionResponses: true,
        },
      },
    },
  });

  if (!session) {
    throw new ResponseValidationError('Live session not found.', 404);
  }
  if (session.presenterId !== presenterId || session.presentation.ownerId !== presenterId) {
    throw new ResponseValidationError('Forbidden: You do not own this live session.', 403);
  }

  const participantCount = session._count.participants;
  const questionResults = await Promise.all(
    session.presentation.questions.map(async (q) => {
      const summary = await getQuestionResponseSummary(sessionId, q.id, participantCount, {
        includeHidden: true,
        qnaSort: 'top',
      });
      return {
        id: q.id,
        type: q.type as QuestionType,
        questionText: q.questionText,
        position: q.position,
        summary,
      };
    })
  );

  return {
    session: {
      id: session.id,
      presentationId: session.presentationId,
      presentationTitle: session.presentation.title,
      presenterId: session.presenterId,
      sessionCode: session.sessionCode,
      status: session.status as SessionStatus,
      currentQuestionIndex: session.currentQuestionIndex,
      resultsVisible: session.resultsVisible,
      revealAfterVote: session.revealAfterVote,
      startedAt: session.startedAt ? session.startedAt.toISOString() : null,
      endedAt: session.endedAt ? session.endedAt.toISOString() : null,
      createdAt: session.createdAt.toISOString(),
      updatedAt: session.updatedAt.toISOString(),
      participantCount,
      totalResponses: session._count.questionResponses,
    },
    questions: questionResults,
  };
}

/**
 * Generates a formula-injection-safe CSV export for a presenter's session.
 */
export async function buildSessionCsvExport(
  sessionId: string,
  presenterId: string
): Promise<{ filename: string; content: string }> {
  const detail = await getHistoricalSessionDetail(sessionId, presenterId);
  const rows: string[] = [];

  const pushRow = (cols: unknown[]) => {
    rows.push(cols.map(sanitizeCsvCell).join(','));
  };

  pushRow([
    'Presentation Title',
    'Session Code',
    'Session Status',
    'Participants',
    'Question #',
    'Question Text',
    'Question Type',
    'Item / Option',
    'Count',
    'Percentage',
    'Rating Average',
    'Total Question Responses',
    'Details / Text Response',
  ]);

  for (const q of detail.questions) {
    const s: QuestionResponseSummary = q.summary;
    const baseCols = [
      detail.session.presentationTitle,
      detail.session.sessionCode,
      detail.session.status,
      detail.session.participantCount,
      q.position + 1,
      q.questionText,
      q.type,
    ];

    if (s.options && s.options.length > 0) {
      for (const opt of s.options) {
        pushRow([
          ...baseCols,
          opt.text,
          opt.count,
          `${opt.percentage}%`,
          '',
          s.totalResponses,
          '',
        ]);
      }
    } else if (s.rating) {
      for (const d of s.rating.distribution) {
        pushRow([
          ...baseCols,
          `Rating ${d.value}`,
          d.count,
          `${d.percentage ?? 0}%`,
          s.rating.average,
          s.totalResponses,
          `Min: ${s.rating.minRating ?? '-'}, Max: ${s.rating.maxRating ?? '-'}`,
        ]);
      }
    } else if (s.wordCloud && s.wordCloud.length > 0) {
      for (const term of s.wordCloud) {
        pushRow([
          ...baseCols,
          term.word,
          term.count,
          '',
          '',
          s.totalResponses,
          '',
        ]);
      }
    } else if (s.recentTexts && s.recentTexts.length > 0) {
      for (const item of s.recentTexts) {
        pushRow([
          ...baseCols,
          'Open Text',
          1,
          '',
          '',
          s.totalResponses,
          item.text,
        ]);
      }
    } else if (s.qnaQuestions && s.qnaQuestions.length > 0) {
      for (const qna of s.qnaQuestions) {
        pushRow([
          ...baseCols,
          `Q&A (${qna.authorName})`,
          qna.upvotesCount,
          '',
          '',
          s.totalResponses,
          `${qna.questionText} [Answered: ${qna.isAnswered}, Hidden: ${qna.isHidden}]`,
        ]);
      }
    } else {
      pushRow([...baseCols, 'No responses', 0, '0%', '', 0, '']);
    }
  }

  return {
    filename: `pulsevote-session-${detail.session.sessionCode}.csv`,
    content: rows.join('\r\n'),
  };
}

/**
 * Generates a structured JSON export for a presenter's session (without private tokens).
 */
export async function buildSessionJsonExport(
  sessionId: string,
  presenterId: string
): Promise<{ filename: string; content: string }> {
  const detail = await getHistoricalSessionDetail(sessionId, presenterId);

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    presentation: {
      id: detail.session.presentationId,
      title: detail.session.presentationTitle,
    },
    session: {
      id: detail.session.id,
      sessionCode: detail.session.sessionCode,
      status: detail.session.status,
      participantCount: detail.session.participantCount,
      totalResponses: detail.session.totalResponses,
      startedAt: detail.session.startedAt,
      endedAt: detail.session.endedAt,
    },
    questions: detail.questions,
  };

  return {
    filename: `pulsevote-session-${detail.session.sessionCode}.json`,
    content: JSON.stringify(exportPayload, null, 2),
  };
}
