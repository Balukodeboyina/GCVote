import { z } from 'zod';

export const startSessionSchema = z.object({
  startImmediately: z.boolean().optional().default(false),
});

export const joinSessionSchema = z.object({
  sessionCode: z
    .string({ required_error: 'Session code is required.' })
    .trim()
    .toUpperCase()
    .min(4, 'Session code must be at least 4 characters.')
    .max(16, 'Session code must not exceed 16 characters.')
    .regex(/^[A-Z0-9]+$/, 'Session code must contain only letters and numbers.'),
  displayName: z
    .string({ required_error: 'Display name is required.' })
    .trim()
    .min(1, 'Display name cannot be empty.')
    .max(50, 'Display name must not exceed 50 characters.'),
  participantToken: z
    .string()
    .trim()
    .min(16, 'Invalid participant token.')
    .max(256, 'Invalid participant token.')
    .optional(),
});

export type StartSessionInput = z.infer<typeof startSessionSchema>;
export type JoinSessionInput = z.infer<typeof joinSessionSchema>;
