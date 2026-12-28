import type { NextRequest } from 'next/server';

interface RateLimitStore {
  [key: string]: {
    count: number;
    resetTime: number;
  };
}

const MAX_STORE_ENTRIES = 10000;
const store: RateLimitStore = {};

export interface RateLimitConfig {
  windowMs: number; // Time window in milliseconds
  maxRequests: number; // Maximum number of requests per window
}

function pruneStore(now: number) {
  const keys = Object.keys(store);
  for (const key of keys) {
    if (store[key].resetTime < now) {
      delete store[key];
    }
  }

  // Bound memory even under spoofed-IP flooding
  const remainingKeys = Object.keys(store);
  if (remainingKeys.length > MAX_STORE_ENTRIES) {
    const excess = remainingKeys.length - MAX_STORE_ENTRIES;
    for (let i = 0; i < excess; i++) {
      delete store[remainingKeys[i]];
    }
  }
}

export function getClientIp(request: NextRequest): string {
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const firstIp = forwardedFor.split(',')[0]?.trim();
    if (firstIp) return firstIp.slice(0, 64);
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return 'unknown';
}

export function rateLimit(config: RateLimitConfig) {
  return (identifier: string): { allowed: boolean; remaining: number; resetTime: number } => {
    const now = Date.now();
    const record = store[identifier];

    // Clean up old records periodically or when store grows large
    if (Math.random() < 0.02 || Object.keys(store).length > MAX_STORE_ENTRIES) {
      pruneStore(now);
    }

    if (!record || record.resetTime < now) {
      store[identifier] = {
        count: 1,
        resetTime: now + config.windowMs,
      };
      return {
        allowed: true,
        remaining: config.maxRequests - 1,
        resetTime: store[identifier].resetTime,
      };
    }

    if (record.count < config.maxRequests) {
      record.count++;
      return {
        allowed: true,
        remaining: config.maxRequests - record.count,
        resetTime: record.resetTime,
      };
    }

    return {
      allowed: false,
      remaining: 0,
      resetTime: record.resetTime,
    };
  };
}

// Predefined rate limiters
export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 100, // 100 requests per minute
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 5, // 5 attempts per 15 minutes per IP
});

export const authAccountRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 20, // 20 attempts per 15 minutes per account email
});

export const logRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 1000, // 1000 logs per minute per API key
});
