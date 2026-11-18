import { ValidationError } from '../errors/AppError.js';

// shared by the express middleware below and the socket handlers
export function parseOrThrow(schema, data) {
    const result = schema.safeParse(data ?? {});
    if (!result.success) {
        throw new ValidationError(result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
    }
    return result.data;
}

// swaps req.body for the parsed data (trimmed, unknown keys stripped)
export const validate = (schema) => (req, res, next) => {
    req.body = parseOrThrow(schema, req.body);
    next();
};
