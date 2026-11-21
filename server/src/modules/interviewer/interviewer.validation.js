import { z } from 'zod';

export const chatMessageSchema = z.object({
    sessionId: z.uuid('Invalid session id'),
    text: z.string().trim().min(1, 'Message is empty').max(2_000, 'Message is too long (max 2,000 characters)'),
});

export const sessionParamsSchema = z.object({ sessionId: z.uuid('Invalid session id') });
