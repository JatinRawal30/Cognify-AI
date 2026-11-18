export function errorHandler(err, req, res, next) {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) {
        console.error(err);
        return res.status(status).json({ error: 'Something went wrong' });
    }
    res.status(status).json({
        error: err.message,
        ...(err.code && { code: err.code }),
        ...(err.details && { details: err.details }),
    });
}
