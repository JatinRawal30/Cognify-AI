import { createClient } from 'redis';
import config from '../../config/index.js';

export const redis = createClient({ url: config.redisUrl });
redis.on('error', (err) => console.error('Redis error:', err.message));

export async function connectRedis(timeoutMs = 10_000) {
    // client retries forever on its own, so bail out on startup instead of hanging
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`could not reach ${config.redisUrl} within ${timeoutMs / 1000}s`)), timeoutMs);
    });
    try {
        await Promise.race([redis.connect(), timeout]);
    } finally {
        clearTimeout(timer);
    }
    console.log('Redis connected');
}
