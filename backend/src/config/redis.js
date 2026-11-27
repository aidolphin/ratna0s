import Redis from 'ioredis';

let redisClient = null;
let isRedisAvailable = false;
let redisLoggedUnavailable = false;

export function getRedisClient() {
  if (redisClient) return redisClient;

  const redisUrl = process.env.REDIS_URL || process.env.REDIS_TLS_URL;

  if (!redisUrl) {
    if (!redisLoggedUnavailable) {
      console.warn('Redis URL not configured, rate limiting will use in-memory store (not suitable for multi-instance deployments)');
      redisLoggedUnavailable = true;
    }
    return null;
  }

  try {
    redisClient = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      retryDelayOnFailover: 100,
      enableReadyCheck: true,
      lazyConnect: true,
      connectTimeout: 10000,
    });

    redisClient.on('connect', () => {
      isRedisAvailable = true;
      redisLoggedUnavailable = false;
      console.log('Redis connected for rate limiting');
    });

    redisClient.on('error', () => {
      isRedisAvailable = false;
      if (!redisLoggedUnavailable) {
        redisLoggedUnavailable = true;
        console.warn('Redis unavailable, rate limiting will use in-memory store');
      }
    });

    redisClient.on('close', () => {
      isRedisAvailable = false;
      if (!redisLoggedUnavailable) {
        redisLoggedUnavailable = true;
        console.warn('Redis unavailable, rate limiting will use in-memory store');
      }
    });

    return redisClient;
  } catch (err) {
    console.error('Failed to initialize Redis client:', err.message);
    return null;
  }
}

export function isRedisReady() {
  return isRedisAvailable && redisClient?.status === 'ready';
}

export async function connectRedis() {
  const client = getRedisClient();
  if (client && !isRedisAvailable) {
    try {
      await client.connect();
      return true;
    } catch (err) {
      if (!redisLoggedUnavailable) {
        redisLoggedUnavailable = true;
        console.warn('Redis unavailable, rate limiting will use in-memory store');
      }
      return false;
    }
  }
  return isRedisAvailable;
}

export async function disconnectRedis() {
  if (redisClient) {
    await redisClient.quit();
    redisClient = null;
    isRedisAvailable = false;
  }
}

export { redisClient as default };
