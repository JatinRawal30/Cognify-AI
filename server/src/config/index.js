for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    if (!process.env[key]) throw new Error(`${key} is not set. Add it to .env (see .env.example).`);
}

export default {
    port: process.env.PORT || 3000,
    isProduction: process.env.NODE_ENV === 'production',
    // can't be '*' since we send cookies
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/cognify',
    redisUrl: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
    jwt: {
        accessSecret: process.env.JWT_ACCESS_SECRET,
        refreshSecret: process.env.JWT_REFRESH_SECRET,
        accessTtlSec: 15 * 60,
        refreshTtlSec: 7 * 24 * 60 * 60,
    },
    bcryptRounds: 11,
    mail: {
        smtpUrl: process.env.SMTP_URL, // empty: mails are printed to the console instead (dev only)
        from: process.env.MAIL_FROM || 'Cognify <no-reply@localhost>',
    },
    llm: {
        apiKey: process.env.GEMINI_API_KEY,
        // fast = cheap classification (detection), main = interviewer replies. Each is the other's fallback.
        fastModel: process.env.GEMINI_FAST_MODEL || 'gemini-3.5-flash-lite',
        mainModel: process.env.GEMINI_MAIN_MODEL || 'gemini-3.5-flash',
        timeoutMs: 10_000,
    },
};
