import {
  Grid2x2Point,
  GridQuadrant,
  ParticipantQuestionStatus,
  ParticipantQuizFeedback,
  QnAItemSummary,
  QuestionResponseSummary,
  QuestionSettings,
  QuestionType,
  ResponseSubmitPayload,
} from '@pulsevote/shared';
import { prisma } from '../models/prisma.js';

export class ResponseValidationError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'ResponseValidationError';
    this.statusCode = statusCode;
  }
}

export interface SubmitResponseResult {
  responseId: string;
  sessionId: string;
  questionId: string;
  questionType: QuestionType;
  participantStatus: ParticipantQuestionStatus;
  summary: QuestionResponseSummary;
  wordCloudWord?: string;
  qnaItem?: QnAItemSummary;
  quizFeedback?: ParticipantQuizFeedback | null;
}

export function isQuizQuestion(
  questionType: QuestionType,
  settings: QuestionSettings,
  options: Array<{ isCorrect?: boolean }>
): boolean {
  if (questionType !== 'MULTIPLE_CHOICE' && questionType !== 'TRUE_FALSE') {
    return false;
  }
  return Boolean(settings.isQuiz || settings.hasCorrectAnswer || options.some((o) => o.isCorrect));
}

export function computeQuizScore(params: {
  isCorrect: boolean;
  settings: QuestionSettings;
  responseTimeMs: number | null;
}): number {
  if (!params.isCorrect) return 0;
  const basePoints =
    typeof params.settings.points === 'number' &&
    Number.isFinite(params.settings.points) &&
    params.settings.points > 0
      ? Math.min(Math.round(params.settings.points), 10000)
      : 1000;

  const rule = params.settings.scoringRule ?? 'SPEED_BONUS';
  const timeLimit =
    typeof params.settings.timeLimitSeconds === 'number' && params.settings.timeLimitSeconds > 0
      ? params.settings.timeLimitSeconds
      : 0;

  if (rule === 'FIXED' || timeLimit <= 0 || params.responseTimeMs === null) {
    return basePoints;
  }

  const totalMs = timeLimit * 1000;
  const remainingFraction = Math.max(0, Math.min(1, 1 - params.responseTimeMs / totalMs));
  return Math.round(basePoints * (0.5 + 0.5 * remainingFraction));
}

const responseSequenceMap = new Map<string, number>();

export function nextResultSequence(sessionId: string, questionId: string): number {
  const key = `${sessionId}:${questionId}`;
  const next = (responseSequenceMap.get(key) ?? 0) + 1;
  responseSequenceMap.set(key, next);
  return next;
}

export function normalizeWordCloudTerm(input: string): string {
  return input
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[.,!?;:"'()[\]{}]+|[.,!?;:"'()[\]{}]+$/g, '')
    .trim();
}
// Per-(sessionId, questionId, participantId) in-process mutex to prevent race-condition duplicates
const submissionLocks = new Map<string, Promise<unknown>>();

async function withParticipantQuestionLock<T>(
  key: string,
  fn: () => Promise<T>
): Promise<T> {
  const prev = submissionLocks.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  const tracked = next
    .then(
      () => undefined,
      () => undefined
    )
    .finally(() => {
      if (submissionLocks.get(key) === tracked) {
        submissionLocks.delete(key);
      }
    });
  submissionLocks.set(key, tracked);
  return next;
}

/**
 * Strips control characters, script blocks, and HTML tags to protect against stored XSS.
 */
export function sanitizeUserText(input: string): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .trim();
}

export function parseQuestionSettings(raw: string | null | undefined): QuestionSettings {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? (parsed as QuestionSettings) : {};
  } catch {
    return {};
  }
}

export function getMaxAllowedResponses(
  questionType: QuestionType,
  settings: QuestionSettings
): number {
  if (questionType === 'WORD_CLOUD') {
    const maxWords = settings.maxWordsPerParticipant;
    return typeof maxWords === 'number' && Number.isInteger(maxWords) && maxWords > 0
      ? Math.min(maxWords, 10)
      : 1;
  }

  if (questionType === 'Q_AND_A') {
    const maxQna = settings.maxQuestionsPerParticipant;
    return typeof maxQna === 'number' && Number.isInteger(maxQna) && maxQna > 0
      ? Math.min(maxQna, 20)
      : 5;
  }

  if (
    typeof settings.maxResponsesPerParticipant === 'number' &&
    Number.isInteger(settings.maxResponsesPerParticipant) &&
    settings.maxResponsesPerParticipant > 0
  ) {
    return Math.min(settings.maxResponsesPerParticipant, 20);
  }

  if (settings.allowMultipleSubmissions === true) {
    return 10;
  }

  return 1;
}

/**
 * Validates, stores, and aggregates a participant's response to a question.
 */
export async function submitQuestionResponse(params: {
  sessionId: string;
  participantId: string;
  payload: ResponseSubmitPayload;
  connectedParticipants?: number;
}): Promise<SubmitResponseResult> {
  const { sessionId, participantId, payload, connectedParticipants = 0 } = params;

  if (payload.sessionId !== sessionId) {
    throw new ResponseValidationError('Forbidden: Session ID mismatch.', 403);
  }

  const lockKey = `${sessionId}:${payload.questionId}:${participantId}`;

  return withParticipantQuestionLock(lockKey, async () => {
    // 1. Validate session exists and is ACTIVE
    const session = await prisma.liveSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        status: true,
        presentationId: true,
        questionStartedAt: true,
        questionClosesAt: true,
        questionClosed: true,
      },
    });

    if (!session) {
      throw new ResponseValidationError('Live session not found.', 404);
    }

    if (session.status === 'ENDED') {
      throw new ResponseValidationError('This session has ended and no longer accepts responses.', 409);
    }

    if (session.status === 'PAUSED') {
      throw new ResponseValidationError('This session is currently paused. Responses are temporarily disabled.', 409);
    }

    if (session.status !== 'ACTIVE') {
      throw new ResponseValidationError('Responses are only accepted while the session is ACTIVE.', 409);
    }

    // Late submission guard (timer expired or presenter closed question)
    if (session.questionClosed || (session.questionClosesAt && new Date() > session.questionClosesAt)) {
      throw new ResponseValidationError(
        'Time has expired for this question. Late submissions are not accepted.',
        409
      );
    }

    // 2. Validate participant belongs to this session
    const participant = await prisma.sessionParticipant.findFirst({
      where: { id: participantId, sessionId },
      select: { id: true, displayName: true, totalScore: true },
    });

    if (!participant) {
      throw new ResponseValidationError('Unauthorized: Participant does not belong to this session.', 403);
    }

    // 3. Validate question exists and belongs to the session's presentation
    const question = await prisma.question.findFirst({
      where: {
        id: payload.questionId,
        presentationId: session.presentationId,
      },
      include: {
        options: {
          orderBy: { orderIndex: 'asc' },
          select: { id: true, text: true, isCorrect: true, orderIndex: true },
        },
      },
    });

    if (!question) {
      throw new ResponseValidationError(
        'Question not found or does not belong to this session presentation.',
        404
      );
    }

    const questionType = question.type as QuestionType;
    if (questionType === 'CONTENT_SLIDE') {
      throw new ResponseValidationError(
        'Content slides are informational only and do not accept responses.',
        400
      );
    }
    const settings = parseQuestionSettings(question.settings);
    const maxAllowed = getMaxAllowedResponses(questionType, settings);

    // 4. Validate response payload according to question type
    let selectedOptionIds: string[] = [];
    let responseDataObj: Record<string, unknown> = {};
    let wordCloudWord: string | undefined;
    let qnaItem: QnAItemSummary | undefined;

    if (questionType === 'MULTIPLE_CHOICE' || questionType === 'POLL') {
      if (!Array.isArray(payload.optionIds) || payload.optionIds.length === 0) {
        throw new ResponseValidationError('Please select at least one option.', 400);
      }

      const uniqueOptionIds = Array.from(new Set(payload.optionIds));
      if (!settings.allowMultiple && uniqueOptionIds.length > 1) {
        throw new ResponseValidationError('This question only allows selecting one option.', 400);
      }

      const validOptionIds = new Set(question.options.map((o) => o.id));
      for (const optId of uniqueOptionIds) {
        if (!validOptionIds.has(optId)) {
          throw new ResponseValidationError('One or more selected options are invalid for this question.', 400);
        }
      }

      selectedOptionIds = uniqueOptionIds;
      responseDataObj = { optionIds: uniqueOptionIds };
    } else if (questionType === 'TRUE_FALSE') {
      if (Array.isArray(payload.optionIds) && payload.optionIds.length > 0) {
        const uniqueOptionIds = Array.from(new Set(payload.optionIds));
        if (uniqueOptionIds.length !== 1) {
          throw new ResponseValidationError('True/False questions require selecting exactly one option.', 400);
        }
        const matched = question.options.find((o) => o.id === uniqueOptionIds[0]);
        if (!matched) {
          throw new ResponseValidationError('Selected option does not belong to this True/False question.', 400);
        }
        selectedOptionIds = [matched.id];
        const lower = matched.text.trim().toLowerCase();
        responseDataObj = {
          optionIds: [matched.id],
          booleanValue: lower === 'true' ? true : lower === 'false' ? false : undefined,
        };
      } else if (typeof payload.booleanValue === 'boolean') {
        const targetLabel = payload.booleanValue ? 'true' : 'false';
        const matched = question.options.find(
          (o) => o.text.trim().toLowerCase() === targetLabel
        );
        if (matched) {
          selectedOptionIds = [matched.id];
        }
        responseDataObj = {
          booleanValue: payload.booleanValue,
          optionIds: selectedOptionIds,
        };
      } else {
        throw new ResponseValidationError('True/False response must select True or False.', 400);
      }
    } else if (questionType === 'RATING') {
      const minValue =
        typeof settings.minValue === 'number' && Number.isInteger(settings.minValue)
          ? settings.minValue
          : 1;
      const maxValue =
        typeof settings.maxValue === 'number' && Number.isInteger(settings.maxValue)
          ? settings.maxValue
          : typeof settings.scaleMax === 'number'
            ? settings.scaleMax
            : 5;

      if (
        typeof payload.ratingValue !== 'number' ||
        !Number.isInteger(payload.ratingValue) ||
        payload.ratingValue < minValue ||
        payload.ratingValue > maxValue
      ) {
        throw new ResponseValidationError(
          `Rating must be a whole number between ${minValue} and ${maxValue}.`,
          400
        );
      }

      responseDataObj = {
        ratingValue: payload.ratingValue,
        minValue,
        maxValue,
      };
    } else if (questionType === 'OPEN_TEXT') {
      if (typeof payload.textResponse !== 'string') {
        throw new ResponseValidationError('Text response is required.', 400);
      }
      const sanitized = sanitizeUserText(payload.textResponse);
      if (sanitized.length === 0) {
        throw new ResponseValidationError('Response text cannot be empty.', 400);
      }
      const maxChars =
        typeof settings.maxChars === 'number' && settings.maxChars > 0
          ? Math.min(settings.maxChars, 2000)
          : 250;
      if (sanitized.length > maxChars) {
        throw new ResponseValidationError(
          `Response text must not exceed ${maxChars} characters.`,
          400
        );
      }
      responseDataObj = { text: sanitized };
    } else if (questionType === 'WORD_CLOUD') {
      if (typeof payload.textResponse !== 'string') {
        throw new ResponseValidationError('Word or short phrase is required.', 400);
      }
      const sanitized = sanitizeUserText(payload.textResponse).replace(/\s+/g, ' ');
      if (sanitized.length === 0) {
        throw new ResponseValidationError('Word cloud entry cannot be empty.', 400);
      }
      const maxChars =
        typeof settings.maxChars === 'number' && settings.maxChars > 0
          ? Math.min(settings.maxChars, 100)
          : 50;
      if (sanitized.length > maxChars) {
        throw new ResponseValidationError(
          `Word cloud entry must not exceed ${maxChars} characters.`,
          400
        );
      }
      const words = sanitized.split(' ');
      if (words.length > 5) {
        throw new ResponseValidationError(
          'Word cloud entries should be a single word or short phrase (max 5 words).',
          400
        );
      }
      const normalizedWord = normalizeWordCloudTerm(sanitized);
      if (normalizedWord.length === 0) {
        throw new ResponseValidationError('Word cloud entry cannot be empty.', 400);
      }
      wordCloudWord = normalizedWord;
      responseDataObj = {
        word: normalizedWord,
        displayWord: sanitized,
      };
    } else if (questionType === 'Q_AND_A') {
      if (typeof payload.textResponse !== 'string') {
        throw new ResponseValidationError('Question text is required.', 400);
      }
      const sanitized = sanitizeUserText(payload.textResponse);
      if (sanitized.length === 0) {
        throw new ResponseValidationError('Q&A question cannot be empty.', 400);
      }
      const maxChars =
        typeof settings.maxChars === 'number' && settings.maxChars > 0
          ? Math.min(settings.maxChars, 1000)
          : 500;
      if (sanitized.length > maxChars) {
        throw new ResponseValidationError(
          `Q&A question must not exceed ${maxChars} characters.`,
          400
        );
      }
      const isAnonymous =
        settings.allowAnonymous === false ? false : Boolean(payload.isAnonymous ?? true);
      responseDataObj = {
        questionText: sanitized,
        isAnonymous,
        authorName: isAnonymous ? 'Anonymous' : participant.displayName,
      };
    } else if (questionType === 'RANKING') {
      if (!Array.isArray(payload.rankedOptionIds) || payload.rankedOptionIds.length === 0) {
        throw new ResponseValidationError('Please rank the available options before submitting.', 400);
      }
      if (question.options.length < 2) {
        throw new ResponseValidationError('Ranking question requires at least 2 options.', 400);
      }
      const uniqueIds = Array.from(new Set(payload.rankedOptionIds));
      const validIds = new Set(question.options.map((o) => o.id));
      if (
        uniqueIds.length !== payload.rankedOptionIds.length ||
        uniqueIds.length !== question.options.length ||
        uniqueIds.some((id) => !validIds.has(id))
      ) {
        throw new ResponseValidationError(
          'Ranking submission must include every valid option exactly once.',
          400
        );
      }
      responseDataObj = { rankedOptionIds: uniqueIds };
    } else if (questionType === 'GRID_2X2') {
      if (
        !payload.gridPoint ||
        typeof payload.gridPoint.x !== 'number' ||
        typeof payload.gridPoint.y !== 'number' ||
        !Number.isFinite(payload.gridPoint.x) ||
        !Number.isFinite(payload.gridPoint.y) ||
        payload.gridPoint.x < 0 ||
        payload.gridPoint.x > 100 ||
        payload.gridPoint.y < 0 ||
        payload.gridPoint.y > 100
      ) {
        throw new ResponseValidationError(
          'Please place a point within the 2x2 grid (x and y between 0 and 100).',
          400
        );
      }
      const x = Number(payload.gridPoint.x.toFixed(2));
      const y = Number(payload.gridPoint.y.toFixed(2));
      const quadrant: GridQuadrant =
        x < 50 ? (y >= 50 ? 'TOP_LEFT' : 'BOTTOM_LEFT') : y >= 50 ? 'TOP_RIGHT' : 'BOTTOM_RIGHT';
      responseDataObj = { x, y, quadrant };
    } else if (questionType === 'POINTS_100') {
      if (question.options.length < 2) {
        throw new ResponseValidationError('100-Point question requires at least 2 options.', 400);
      }
      if (!payload.allocations || typeof payload.allocations !== 'object') {
        throw new ResponseValidationError('Please allocate 100 points across the options.', 400);
      }
      const validIds = new Set(question.options.map((o) => o.id));
      for (const key of Object.keys(payload.allocations)) {
        if (!validIds.has(key)) {
          throw new ResponseValidationError('Allocation contains an invalid option.', 400);
        }
      }
      const normalized: Record<string, number> = {};
      let sum = 0;
      for (const opt of question.options) {
        const val = payload.allocations[opt.id] ?? 0;
        if (typeof val !== 'number' || !Number.isInteger(val) || val < 0 || val > 100) {
          throw new ResponseValidationError(
            'Each option must receive a whole number of points between 0 and 100.',
            400
          );
        }
        normalized[opt.id] = val;
        sum += val;
      }
      if (sum !== 100) {
        throw new ResponseValidationError(
          `Total points allocated must equal exactly 100 (received ${sum}).`,
          400
        );
      }
      responseDataObj = { allocations: normalized };
    } else {
      throw new ResponseValidationError(`Unsupported question type: ${questionType}`, 400);
    }

    // 5. Check duplicate / spam limits & persist atomically under per-(session, question, participant) lock
    const existingResponses = await prisma.questionResponse.findMany({
      where: {
        sessionId,
        questionId: question.id,
        participantId,
      },
      select: { id: true, responseData: true },
    });

    if (existingResponses.length >= maxAllowed) {
      throw new ResponseValidationError(
        maxAllowed === 1
          ? 'You have already submitted a response to this question.'
          : `You have reached the maximum of ${maxAllowed} responses for this question.`,
        409
      );
    }

    if (questionType === 'WORD_CLOUD' && wordCloudWord) {
      const duplicateWord = existingResponses.some((r) => {
        try {
          const parsed = JSON.parse(r.responseData);
          return parsed.word === wordCloudWord;
        } catch {
          return false;
        }
      });
      if (duplicateWord) {
        throw new ResponseValidationError(
          'You have already submitted this word for this question.',
          409
        );
      }
    }

    // Quiz evaluation & scoring (if applicable)
    const quizMode = isQuizQuestion(questionType, settings, question.options);
    const correctOptionIds = question.options.filter((o) => o.isCorrect).map((o) => o.id);
    let isCorrectAnswer: boolean | null = null;
    let pointsAwarded = 0;
    const responseTimeMs = session.questionStartedAt
      ? Math.max(0, Date.now() - session.questionStartedAt.getTime())
      : null;

    if (quizMode && correctOptionIds.length > 0) {
      const selectedSet = new Set(selectedOptionIds);
      isCorrectAnswer =
        selectedSet.size === correctOptionIds.length &&
        correctOptionIds.every((cid) => selectedSet.has(cid));
      pointsAwarded = computeQuizScore({
        isCorrect: isCorrectAnswer,
        settings,
        responseTimeMs,
      });
    }

    const createOp = prisma.questionResponse.create({
      data: {
        sessionId,
        questionId: question.id,
        participantId,
        responseType: questionType,
        responseData: JSON.stringify(responseDataObj),
        isCorrect: isCorrectAnswer,
        pointsAwarded,
        responseTimeMs,
        ...(selectedOptionIds.length > 0 && {
          selectedOptions: {
            create: selectedOptionIds.map((optionId) => ({ optionId })),
          },
        }),
      },
    });

    let responseRecord;
    let updatedTotalScore = participant.totalScore;

    if (pointsAwarded > 0) {
      const [rec, updatedParticipant] = await prisma.$transaction([
        createOp,
        prisma.sessionParticipant.update({
          where: { id: participantId },
          data: { totalScore: { increment: pointsAwarded } },
          select: { totalScore: true },
        }),
      ]);
      responseRecord = rec;
      updatedTotalScore = updatedParticipant.totalScore;
    } else {
      responseRecord = await createOp;
    }

    const created = {
      responseRecord,
      newCount: existingResponses.length + 1,
    };

    const quizFeedback: ParticipantQuizFeedback | null =
      quizMode && isCorrectAnswer !== null
        ? {
            questionId: question.id,
            isQuiz: true,
            isCorrect: isCorrectAnswer,
            pointsAwarded,
            totalScore: updatedTotalScore,
            responseTimeMs,
            correctOptionIds,
          }
        : null;

    if (questionType === 'Q_AND_A') {
      qnaItem = {
        id: created.responseRecord.id,
        questionText: String(responseDataObj.questionText),
        authorName: String(responseDataObj.authorName),
        upvotesCount: 0,
        isAnswered: false,
        isHidden: false,
        createdAt: created.responseRecord.createdAt.toISOString(),
      };
    }

    const participantStatus: ParticipantQuestionStatus = {
      questionId: question.id,
      submittedCount: created.newCount,
      maxAllowed,
      canSubmitMore: created.newCount < maxAllowed,
      hasSubmitted: true,
      lastSubmittedAt: created.responseRecord.createdAt.toISOString(),
      quizFeedback,
    };

    const summary = await getQuestionResponseSummary(
      sessionId,
      question.id,
      connectedParticipants
    );

    return {
      responseId: created.responseRecord.id,
      sessionId,
      questionId: question.id,
      questionType,
      participantStatus,
      summary,
      wordCloudWord,
      qnaItem,
      quizFeedback,
    };
  });
}

/**
 * Returns the participant's submission status for a given question in a session.
 */
export async function getParticipantQuestionStatus(
  sessionId: string,
  questionId: string,
  participantId: string
): Promise<ParticipantQuestionStatus> {
  const question = await prisma.question.findUnique({
    where: { id: questionId },
    select: {
      id: true,
      type: true,
      settings: true,
      options: { select: { id: true, isCorrect: true } },
    },
  });

  if (!question) {
    throw new ResponseValidationError('Question not found.', 404);
  }

  const settings = parseQuestionSettings(question.settings);
  const maxAllowed = getMaxAllowedResponses(question.type as QuestionType, settings);

  const [responses, participant] = await Promise.all([
    prisma.questionResponse.findMany({
      where: { sessionId, questionId, participantId },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true, isCorrect: true, pointsAwarded: true, responseTimeMs: true },
    }),
    prisma.sessionParticipant.findUnique({
      where: { id: participantId },
      select: { totalScore: true },
    }),
  ]);

  const submittedCount = responses.length;
  const latest = responses[0];
  const quizMode = isQuizQuestion(question.type as QuestionType, settings, question.options);
  const quizFeedback: ParticipantQuizFeedback | null =
    quizMode && latest && latest.isCorrect !== null
      ? {
          questionId,
          isQuiz: true,
          isCorrect: latest.isCorrect,
          pointsAwarded: latest.pointsAwarded,
          totalScore: participant?.totalScore ?? 0,
          responseTimeMs: latest.responseTimeMs,
          correctOptionIds: question.options.filter((o) => o.isCorrect).map((o) => o.id),
        }
      : null;

  return {
    questionId,
    submittedCount,
    maxAllowed,
    canSubmitMore: submittedCount < maxAllowed,
    hasSubmitted: submittedCount > 0,
    lastSubmittedAt: latest?.createdAt.toISOString() ?? null,
    quizFeedback,
  };
}

export interface SummaryOptions {
  includeHidden?: boolean;
  qnaSort?: 'newest' | 'top';
  participantId?: string;
  sequence?: number;
}

/**
 * Computes an aggregated, privacy-safe summary of responses for a question in a session.
 */
export async function getQuestionResponseSummary(
  sessionId: string,
  questionId: string,
  connectedParticipants = 0,
  options: SummaryOptions = {}
): Promise<QuestionResponseSummary> {
  const question = await prisma.question.findUnique({
    where: { id: questionId },
    include: {
      options: {
        orderBy: { orderIndex: 'asc' },
        select: { id: true, text: true, orderIndex: true },
      },
    },
  });

  if (!question) {
    throw new ResponseValidationError('Question not found.', 404);
  }

  const responses = await prisma.questionResponse.findMany({
    where: { sessionId, questionId },
    orderBy: { createdAt: 'desc' },
    include: {
      selectedOptions: {
        select: { optionId: true },
      },
    },
  });

  const totalResponses = responses.length;
  const uniqueRespondents = new Set(responses.map((r) => r.participantId)).size;
  const participationPercentage =
    connectedParticipants > 0
      ? Math.min(100, Math.round((uniqueRespondents / connectedParticipants) * 100))
      : 0;

  const questionType = question.type as QuestionType;
  const settings = parseQuestionSettings(question.settings);

  const summary: QuestionResponseSummary = {
    sessionId,
    questionId,
    questionType,
    totalResponses,
    uniqueRespondents,
    connectedParticipants,
    participationPercentage,
    sequence: options.sequence ?? nextResultSequence(sessionId, questionId),
    updatedAt: new Date().toISOString(),
  };

  if (questionType === 'MULTIPLE_CHOICE' || questionType === 'POLL' || questionType === 'TRUE_FALSE') {
    const counts = new Map<string, number>();
    for (const opt of question.options) {
      counts.set(opt.id, 0);
    }

    if (questionType === 'TRUE_FALSE' && question.options.length === 0) {
      let trueCount = 0;
      let falseCount = 0;
      for (const r of responses) {
        try {
          const data = JSON.parse(r.responseData);
          if (data.booleanValue === true) trueCount++;
          else if (data.booleanValue === false) falseCount++;
        } catch {
          // ignore malformed
        }
      }
      summary.options = [
        {
          optionId: 'true',
          text: 'True',
          orderIndex: 0,
          count: trueCount,
          percentage: totalResponses > 0 ? Math.round((trueCount / totalResponses) * 100) : 0,
        },
        {
          optionId: 'false',
          text: 'False',
          orderIndex: 1,
          count: falseCount,
          percentage: totalResponses > 0 ? Math.round((falseCount / totalResponses) * 100) : 0,
        },
      ];
    } else {
      for (const r of responses) {
        for (const sel of r.selectedOptions) {
          counts.set(sel.optionId, (counts.get(sel.optionId) ?? 0) + 1);
        }
      }
      summary.options = question.options.map((opt) => {
        const count = counts.get(opt.id) ?? 0;
        return {
          optionId: opt.id,
          text: opt.text,
          orderIndex: opt.orderIndex,
          count,
          percentage: totalResponses > 0 ? Math.round((count / totalResponses) * 100) : 0,
        };
      });
    }
  } else if (questionType === 'RATING') {
    const minValue =
      typeof settings.minValue === 'number' && Number.isInteger(settings.minValue)
        ? settings.minValue
        : 1;
    const maxValue =
      typeof settings.maxValue === 'number' && Number.isInteger(settings.maxValue)
        ? settings.maxValue
        : typeof settings.scaleMax === 'number'
          ? settings.scaleMax
          : 5;

    const distMap = new Map<number, number>();
    for (let v = minValue; v <= maxValue; v++) {
      distMap.set(v, 0);
    }

    let sum = 0;
    let validCount = 0;
    let minRating: number | null = null;
    let maxRating: number | null = null;
    for (const r of responses) {
      try {
        const data = JSON.parse(r.responseData);
        if (typeof data.ratingValue === 'number') {
          sum += data.ratingValue;
          validCount++;
          if (minRating === null || data.ratingValue < minRating) minRating = data.ratingValue;
          if (maxRating === null || data.ratingValue > maxRating) maxRating = data.ratingValue;
          distMap.set(data.ratingValue, (distMap.get(data.ratingValue) ?? 0) + 1);
        }
      } catch {
        // ignore
      }
    }

    summary.rating = {
      minValue,
      maxValue,
      average: validCount > 0 ? Number((sum / validCount).toFixed(2)) : 0,
      minRating,
      maxRating,
      totalRatings: validCount,
      distribution: Array.from(distMap.entries()).map(([value, count]) => ({
        value,
        count,
        percentage: validCount > 0 ? Math.round((count / validCount) * 100) : 0,
      })),
    };
  } else if (questionType === 'OPEN_TEXT') {
    summary.recentTexts = responses.slice(0, 50).map((r) => {
      let text = '';
      try {
        const data = JSON.parse(r.responseData);
        text = typeof data.text === 'string' ? data.text : '';
      } catch {
        text = '';
      }
      return {
        id: r.id,
        text,
        createdAt: r.createdAt.toISOString(),
      };
    });
  } else if (questionType === 'WORD_CLOUD') {
    const freqMap = new Map<string, number>();
    for (const r of responses) {
      try {
        const data = JSON.parse(r.responseData);
        if (typeof data.word === 'string' && data.word.length > 0) {
          freqMap.set(data.word, (freqMap.get(data.word) ?? 0) + 1);
        }
      } catch {
        // ignore
      }
    }
    summary.wordCloud = Array.from(freqMap.entries())
      .map(([word, count]) => ({ word, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 100);
  } else if (questionType === 'Q_AND_A') {
    const includeHidden = options.includeHidden ?? true;
    const filtered = includeHidden ? responses : responses.filter((r) => !r.isHidden);

    let upvotedSet = new Set<string>();
    if (options.participantId && filtered.length > 0) {
      const upvotes = await prisma.qnaUpvote.findMany({
        where: {
          sessionId,
          participantId: options.participantId,
          responseId: { in: filtered.map((r) => r.id) },
        },
        select: { responseId: true },
      });
      upvotedSet = new Set(upvotes.map((u) => u.responseId));
    }

    const mapped = filtered.map((r) => {
      let questionText = '';
      let authorName = 'Anonymous';
      try {
        const data = JSON.parse(r.responseData);
        questionText = typeof data.questionText === 'string' ? data.questionText : '';
        authorName = typeof data.authorName === 'string' ? data.authorName : 'Anonymous';
      } catch {
        // ignore
      }
      return {
        id: r.id,
        questionText,
        authorName,
        upvotesCount: r.upvotesCount,
        isAnswered: r.isAnswered,
        isHidden: r.isHidden,
        ...(options.participantId ? { hasUpvoted: upvotedSet.has(r.id) } : {}),
        createdAt: r.createdAt.toISOString(),
      };
    });

    if (options.qnaSort === 'top') {
      mapped.sort((a, b) => b.upvotesCount - a.upvotesCount || b.createdAt.localeCompare(a.createdAt));
    }

    summary.qnaQuestions = mapped.slice(0, 100);
  } else if (questionType === 'RANKING') {
    const n = question.options.length;
    const scoreMap = new Map<string, number>();
    const rankSumMap = new Map<string, number>();
    const countMap = new Map<string, number>();
    const firstPlaceMap = new Map<string, number>();

    for (const opt of question.options) {
      scoreMap.set(opt.id, 0);
      rankSumMap.set(opt.id, 0);
      countMap.set(opt.id, 0);
      firstPlaceMap.set(opt.id, 0);
    }

    for (const r of responses) {
      try {
        const data = JSON.parse(r.responseData);
        const order = Array.isArray(data.rankedOptionIds) ? (data.rankedOptionIds as string[]) : [];
        order.forEach((optId, idx) => {
          if (!scoreMap.has(optId)) return;
          const pts = Math.max(1, n - idx);
          scoreMap.set(optId, (scoreMap.get(optId) ?? 0) + pts);
          rankSumMap.set(optId, (rankSumMap.get(optId) ?? 0) + (idx + 1));
          countMap.set(optId, (countMap.get(optId) ?? 0) + 1);
          if (idx === 0) {
            firstPlaceMap.set(optId, (firstPlaceMap.get(optId) ?? 0) + 1);
          }
        });
      } catch {
        // ignore malformed
      }
    }

    summary.ranking = question.options
      .map((opt) => {
        const votes = countMap.get(opt.id) ?? 0;
        const sumRank = rankSumMap.get(opt.id) ?? 0;
        return {
          optionId: opt.id,
          text: opt.text,
          averageRank: votes > 0 ? Number((sumRank / votes).toFixed(2)) : 0,
          score: scoreMap.get(opt.id) ?? 0,
          firstPlaceCount: firstPlaceMap.get(opt.id) ?? 0,
          totalVotes: votes,
        };
      })
      .sort((a, b) => b.score - a.score || a.averageRank - b.averageRank);
  } else if (questionType === 'GRID_2X2') {
    const points: Grid2x2Point[] = [];
    const quadrants = { topLeft: 0, topRight: 0, bottomLeft: 0, bottomRight: 0 };
    let sumX = 0;
    let sumY = 0;

    for (const r of responses) {
      try {
        const data = JSON.parse(r.responseData);
        if (typeof data.x === 'number' && typeof data.y === 'number') {
          const x = Math.max(0, Math.min(100, data.x));
          const y = Math.max(0, Math.min(100, data.y));
          const quadrant: GridQuadrant =
            x < 50 ? (y >= 50 ? 'TOP_LEFT' : 'BOTTOM_LEFT') : y >= 50 ? 'TOP_RIGHT' : 'BOTTOM_RIGHT';
          if (quadrant === 'TOP_LEFT') quadrants.topLeft++;
          else if (quadrant === 'TOP_RIGHT') quadrants.topRight++;
          else if (quadrant === 'BOTTOM_LEFT') quadrants.bottomLeft++;
          else quadrants.bottomRight++;
          sumX += x;
          sumY += y;
          if (points.length < 500) {
            points.push({ x, y, quadrant });
          }
        }
      } catch {
        // ignore malformed
      }
    }

    const n = points.length;
    summary.grid2x2 = {
      xAxisLabel: settings.xAxisLabel || 'Horizontal Axis',
      yAxisLabel: settings.yAxisLabel || 'Vertical Axis',
      xLowLabel: settings.xLowLabel || 'Low',
      xHighLabel: settings.xHighLabel || 'High',
      yLowLabel: settings.yLowLabel || 'Low',
      yHighLabel: settings.yHighLabel || 'High',
      avgX: n > 0 ? Number((sumX / n).toFixed(2)) : 50,
      avgY: n > 0 ? Number((sumY / n).toFixed(2)) : 50,
      quadrants,
      points,
    };
  } else if (questionType === 'POINTS_100') {
    const totals = new Map<string, number>();
    for (const opt of question.options) {
      totals.set(opt.id, 0);
    }
    let validSubmissions = 0;
    for (const r of responses) {
      try {
        const data = JSON.parse(r.responseData);
        if (data.allocations && typeof data.allocations === 'object') {
          validSubmissions++;
          for (const opt of question.options) {
            const pts = Number(data.allocations[opt.id] ?? 0);
            if (Number.isFinite(pts) && pts >= 0) {
              totals.set(opt.id, (totals.get(opt.id) ?? 0) + pts);
            }
          }
        }
      } catch {
        // ignore malformed
      }
    }

    const grandTotal = Array.from(totals.values()).reduce((a, b) => a + b, 0);
    summary.points100 = question.options
      .map((opt) => {
        const totalPoints = totals.get(opt.id) ?? 0;
        return {
          optionId: opt.id,
          text: opt.text,
          averagePoints:
            validSubmissions > 0 ? Number((totalPoints / validSubmissions).toFixed(1)) : 0,
          totalPoints,
          percentage: grandTotal > 0 ? Math.round((totalPoints / grandTotal) * 100) : 0,
        };
      })
      .sort((a, b) => b.averagePoints - a.averagePoints);
  }

  return summary;
}

/**
 * Returns paginated, searchable OPEN_TEXT responses for a question in a session.
 */
export async function getOpenTextResponsesPage(params: {
  sessionId: string;
  questionId: string;
  page?: number;
  pageSize?: number;
  search?: string;
}) {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
  const search = params.search?.trim().toLowerCase() || '';

  const allRows = await prisma.questionResponse.findMany({
    where: {
      sessionId: params.sessionId,
      questionId: params.questionId,
      responseType: 'OPEN_TEXT',
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true, responseData: true, createdAt: true },
  });

  const parsed = allRows.map((r) => {
    let text = '';
    try {
      const data = JSON.parse(r.responseData);
      text = typeof data.text === 'string' ? data.text : '';
    } catch {
      text = '';
    }
    return {
      id: r.id,
      text,
      createdAt: r.createdAt.toISOString(),
    };
  });

  const filtered = search
    ? parsed.filter((item) => item.text.toLowerCase().includes(search))
    : parsed;

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * pageSize;

  return {
    items: filtered.slice(offset, offset + pageSize),
    total,
    page: safePage,
    pageSize,
    totalPages,
  };
}
