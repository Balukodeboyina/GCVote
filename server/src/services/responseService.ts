import {
  ParticipantQuestionStatus,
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
      select: { id: true, status: true, presentationId: true },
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

    // 2. Validate participant belongs to this session
    const participant = await prisma.sessionParticipant.findFirst({
      where: { id: participantId, sessionId },
      select: { id: true, displayName: true },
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
          select: { id: true, text: true, orderIndex: true },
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

    const responseRecord = await prisma.questionResponse.create({
      data: {
        sessionId,
        questionId: question.id,
        participantId,
        responseType: questionType,
        responseData: JSON.stringify(responseDataObj),
        ...(selectedOptionIds.length > 0 && {
          selectedOptions: {
            create: selectedOptionIds.map((optionId) => ({ optionId })),
          },
        }),
      },
    });

    const created = {
      responseRecord,
      newCount: existingResponses.length + 1,
    };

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
    select: { id: true, type: true, settings: true },
  });

  if (!question) {
    throw new ResponseValidationError('Question not found.', 404);
  }

  const settings = parseQuestionSettings(question.settings);
  const maxAllowed = getMaxAllowedResponses(question.type as QuestionType, settings);

  const responses = await prisma.questionResponse.findMany({
    where: { sessionId, questionId, participantId },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });

  const submittedCount = responses.length;
  return {
    questionId,
    submittedCount,
    maxAllowed,
    canSubmitMore: submittedCount < maxAllowed,
    hasSubmitted: submittedCount > 0,
    lastSubmittedAt: responses[0]?.createdAt.toISOString() ?? null,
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
