import jwt from 'jsonwebtoken';
import { getJwtSecret } from './auth';

const INSECURE_DEFAULTS = new Set([
  'your-secret-key-change-in-production',
  'replace-with-random-64-char-hex-secret',
]);

function getAppJwtSecret(): string {
  const envSecret = process.env.APP_JWT_SECRET?.trim();
  if (envSecret) {
    if (INSECURE_DEFAULTS.has(envSecret) && process.env.NODE_ENV === 'production') {
      throw new Error('APP_JWT_SECRET must not use a placeholder secret in production.');
    }
    if (!INSECURE_DEFAULTS.has(envSecret)) {
      return envSecret;
    }
  }
  return getJwtSecret();
}

export interface AppJWTPayload {
  apiKeyId: string;
  ownerId: string;
  type: 'access' | 'refresh';
}

export function generateAppAccessToken(payload: Omit<AppJWTPayload, 'type'>): string {
  return jwt.sign({ ...payload, type: 'access' }, getAppJwtSecret(), {
    expiresIn: '15m',
    algorithm: 'HS256',
  });
}

export function generateAppRefreshToken(payload: Omit<AppJWTPayload, 'type'>): string {
  return jwt.sign({ ...payload, type: 'refresh' }, getAppJwtSecret(), {
    expiresIn: '7d',
    algorithm: 'HS256',
  });
}

export function verifyAppToken(token: string, expectedType?: 'access' | 'refresh'): AppJWTPayload | null {
  try {
    const decoded = jwt.verify(token, getAppJwtSecret(), {
      algorithms: ['HS256'],
    }) as AppJWTPayload;

    if (!decoded.apiKeyId || !decoded.ownerId) {
      return null;
    }
    if (expectedType && decoded.type !== expectedType) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
