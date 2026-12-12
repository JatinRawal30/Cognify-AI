import { z } from 'zod';

// language isn't in the payload: it was fixed when the interview started, so it comes from the session
export const runCodeSchema = z.object({
    sessionId: z.uuid('Invalid session id'),
    code: z.string().max(50_000, 'Code is too long (max 50,000 characters)'),
});
