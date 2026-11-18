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
    geminiApiKey: process.env.GEMINI_API_KEY,
    sessionTimeLimitMs: Number(process.env.SESSION_TIME_LIMIT_MS) || 45 * 60 * 1000,
    observationWindowMs: Number(process.env.OBSERVATION_WINDOW_MS) || 3 * 60 * 1000,
};
