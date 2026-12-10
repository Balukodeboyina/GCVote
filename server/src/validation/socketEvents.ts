import { z } from 'zod';

export const presenterControlPayloadSchema = z
  .object({
    sessionId: z.string().uuid().optional(),
  })
  .optional()
  .default({});

export const goToQuestionPayloadSchema = z.object({
  sessionId: z.string().uuid().optional(),
  questionIndex: z
    .number({ required_error: 'questionIndex is required.' })
    .int('questionIndex must be an integer.')
    .nonnegative('questionIndex must be 0 or greater.'),
});

export const responseSubmitPayloadSchema = z
  .object({
    sessionId: z.string().uuid('Invalid sessionId.'),
    questionId: z.string().uuid('Invalid questionId.'),
    optionIds: z.array(z.string().uuid('Invalid optionId.')).max(20).optional(),
    rankedOptionIds: z.array(z.string().uuid('Invalid optionId.')).min(2).max(20).optional(),
    gridPoint: z
      .object({
        x: z.number().min(0).max(100),
        y: z.number().min(0).max(100),
      })
      .optional(),
    allocations: z.record(z.string().uuid('Invalid optionId.'), z.number().int().min(0).max(100)).optional(),
    booleanValue: z.boolean().optional(),
    textResponse: z.string().max(2000, 'Response text is too long.').optional(),
    ratingValue: z.number().optional(),
    isAnonymous: z.boolean().optional(),
  })
  .refine(
    (data) =>
      (data.optionIds !== undefined && data.optionIds.length > 0) ||
      (data.rankedOptionIds !== undefined && data.rankedOptionIds.length > 0) ||
      data.gridPoint !== undefined ||
      data.allocations !== undefined ||
      data.booleanValue !== undefined ||
      data.textResponse !== undefined ||
      data.ratingValue !== undefined,
    {
      message:
        'Response must include optionIds, rankedOptionIds, gridPoint, allocations, booleanValue, textResponse, or ratingValue.',
    }
  );

export const qnaUpvotePayloadSchema = z.object({
  responseId: z.string().uuid('Invalid responseId.'),
});

export const qnaModeratePayloadSchema = z
  .object({
    responseId: z.string().uuid('Invalid responseId.'),
    isAnswered: z.boolean().optional(),
    isHidden: z.boolean().optional(),
  })
  .refine((d) => d.isAnswered !== undefined || d.isHidden !== undefined, {
    message: 'At least one moderation field (isAnswered or isHidden) is required.',
  });

export const setResultsVisibilityPayloadSchema = z
  .object({
    resultsVisible: z.boolean().optional(),
    revealAfterVote: z.boolean().optional(),
  })
  .refine((d) => d.resultsVisible !== undefined || d.revealAfterVote !== undefined, {
    message: 'At least one visibility field (resultsVisible or revealAfterVote) is required.',
  });

export const setLeaderboardVisibilityPayloadSchema = z.object({
  leaderboardVisible: z.boolean(),
});
