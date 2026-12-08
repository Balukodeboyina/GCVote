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
    booleanValue: z.boolean().optional(),
    textResponse: z.string().max(2000, 'Response text is too long.').optional(),
    ratingValue: z.number().optional(),
    isAnonymous: z.boolean().optional(),
  })
  .refine(
    (data) =>
      (data.optionIds !== undefined && data.optionIds.length > 0) ||
      data.booleanValue !== undefined ||
      data.textResponse !== undefined ||
      data.ratingValue !== undefined,
    {
      message: 'Response must include optionIds, booleanValue, textResponse, or ratingValue.',
    }
  );
