import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { UserRole } from '@/models/User';

const INSECURE_DEFAULTS = new Set([
  'your-secret-key-change-in-production',
  'replace-with-random-64-char-hex-secret',
]);

declare global {
  var __uxMonitoringDevJwtSecret: string | undefined;
}

export function getJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET?.trim();

  if (envSecret && !INSECURE_DEFAULTS.has(envSecret)) {
    return envSecret;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET environment variable must be set to a strong secret in production.');
  }

  if (!globalThis.__uxMonitoringDevJwtSecret) {
    console.warn('⚠️  JWT_SECRET is missing or uses an insecure default. Using an ephemeral random secret for this dev process.');
    globalThis.__uxMonitoringDevJwtSecret = crypto.randomBytes(32).toString('hex');
  }

  return globalThis.__uxMonitoringDevJwtSecret;
}

export interface JWTPayload {
  userId: string;
  email: string;
  role?: UserRole;
}

export async function hashPassword(password: string): Promise<string> {
  return await bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hashedPassword: string): Promise<boolean> {
  return await bcrypt.compare(password, hashedPassword);
}

export function generateToken(payload: JWTPayload): string {
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: '7d',
    algorithm: 'HS256',
  });
}

export function verifyToken(token: string): JWTPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), {
      algorithms: ['HS256'],
    }) as JWTPayload & { type?: string };

    // Reject app access/refresh tokens if APP_JWT_SECRET shares the same secret
    if (decoded.type || !decoded.userId || !decoded.email) {
      return null;
    }

    return {
      userId: decoded.userId,
      email: decoded.email,
      role: decoded.role,
    };
  } catch {
    return null;
  }
}

export function generateApiKey(): string {
  // 24 random bytes -> 32 base64url chars (192 bits of cryptographic entropy)
  return `lm_${crypto.randomBytes(24).toString('base64url')}`;
}
