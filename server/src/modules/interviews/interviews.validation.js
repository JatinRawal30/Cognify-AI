import { z } from 'zod';
import { LEVELS } from './interviews.service.js';

export const startInterviewSchema = z.object({
    level: z.enum(Object.keys(LEVELS)),
    language: z.enum(['python', 'javascript', 'java', 'c', 'cpp']),
});

export const interviewIdSchema = z.object({ interviewId: z.uuid('Invalid interview id') });

export const listInterviewsQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
});
