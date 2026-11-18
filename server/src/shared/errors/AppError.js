export class AppError extends Error {
    constructor(status, message, code) {
        super(message);
        this.name = this.constructor.name;
        this.status = status;
        this.code = code;
    }
}

export class BadRequestError extends AppError {
    constructor(message = 'Bad request', code = 'BAD_REQUEST') {
        super(400, message, code);
    }
}

export class ValidationError extends AppError {
    constructor(details) {
        super(400, 'Validation failed', 'VALIDATION_FAILED');
        this.details = details;
    }
}

export class UnauthorizedError extends AppError {
    constructor(message = 'Not logged in', code = 'UNAUTHORIZED') {
        super(401, message, code);
    }
}

export class ForbiddenError extends AppError {
    constructor(message = 'Forbidden', code = 'FORBIDDEN') {
        super(403, message, code);
    }
}

export class NotFoundError extends AppError {
    constructor(message = 'Not found', code = 'NOT_FOUND') {
        super(404, message, code);
    }
}

export class ConflictError extends AppError {
    constructor(message = 'Already exists', code = 'CONFLICT') {
        super(409, message, code);
    }
}
