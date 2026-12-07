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
    optionIds: z.array(z.string().uuid()).max(20).optional(),
    textResponse: z.string().trim().min(1).max(1000).optional(),
    ratingValue: z.number().int().min(1).max(10).optional(),
  })
  .refine(
    (data) =>
      (data.optionIds && data.optionIds.length > 0) ||
      data.textResponse !== undefined ||
      data.ratingValue !== undefined,
    {
      message: 'Response must include optionIds, textResponse, or ratingValue.',
    }
  );
