import { z } from 'zod';

// socket payloads come straight from the browser. The caps stop one client from filling memory or Mongo.
const MAX_CODE = 50_000;
const MAX_TEXT = 10_000;
const MAX_BATCH = 500;

const timestamp = z.number().nonnegative();
const sessionId = z.uuid('Invalid session id');

export const startSessionSchema = z.object({
    questionId: z.string().min(1, 'questionId is required'),
    language: z.enum(['python', 'javascript', 'java', 'c', 'cpp']),
});

export const sessionIdSchema = z.object({ sessionId });

const position = z.number().int().nonnegative();

const editSchema = z.object({
    timestamp,
    changes: z.array(z.object({
        range: z.object({
            startLineNumber: position,
            startColumn: position,
            endLineNumber: position,
            endColumn: position,
        }),
        rangeLength: position.optional(),
        text: z.string().max(MAX_TEXT),
    })).max(50),
});

const pasteSchema = z.object({
    timestamp,
    line: position.optional(),
    text: z.string().max(MAX_TEXT),
});

const lineUpdateSchema = z.object({
    line: z.number().int().positive().max(10_000),
    timestamp,
    content: z.string().max(2_000),
    metrics: z.object({
        activeMs: z.number().nonnegative(),
        idleMs: z.number().nonnegative(),
        delayMs: z.number().nonnegative(),
        delayOutlier: z.boolean(),
        churnRatio: z.number().nonnegative(),
        churnAdded: position,
        churnDeleted: position,
        undoCount: position,
        redoCount: position,
        keystrokeRate: z.number().nonnegative(),
        idleFlag: z.boolean(),
    }).partial().optional(),
});

const tabEventSchema = z.object({
    type: z.enum(['TAB_AWAY', 'TAB_RETURN']),
    timestamp,
    durationMs: z.number().nonnegative().optional(),
});

export const telemetrySchema = z.object({
    sessionId,
    code: z.string().max(MAX_CODE).optional(),
    edits: z.array(editSchema).max(MAX_BATCH).default([]),
    pastes: z.array(pasteSchema).max(MAX_BATCH).default([]),
    lineUpdates: z.array(lineUpdateSchema).max(MAX_BATCH).default([]),
    tabEvents: z.array(tabEventSchema).max(MAX_BATCH).default([]),
});

// query strings arrive as text, so coerce
export const listSessionsQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
});
