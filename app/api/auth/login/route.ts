import { NextRequest } from 'next/server';
import connectDB from '@/lib/mongodb';
import User from '@/models/User';
import { verifyPassword, generateToken } from '@/lib/auth';
import { authRateLimiter, authAccountRateLimiter, getClientIp } from '@/lib/rate-limiter';
import { createErrorResponse, createSuccessResponse } from '@/lib/middleware';

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);

    // Rate limiting by IP
    const ipLimit = authRateLimiter(`login:ip:${ip}`);
    if (!ipLimit.allowed) {
      return createErrorResponse('Too many login attempts. Please try again later.', 429);
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return createErrorResponse('Invalid request body', 400);
    }

    const { email, password } = body ?? {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return createErrorResponse('Email and password are required', 400);
    }

    const normalizedEmail = email.toLowerCase().trim();
    if (normalizedEmail.length > 254 || password.length > 128) {
      return createErrorResponse('Invalid credentials', 401);
    }

    // Secondary rate limit per target account email to mitigate IP-rotation brute force
    const accountLimit = authAccountRateLimiter(`login:email:${normalizedEmail}`);
    if (!accountLimit.allowed) {
      return createErrorResponse('Too many login attempts. Please try again later.', 429);
    }

    await connectDB();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      return createErrorResponse('Invalid credentials', 401);
    }

    const isValid = await verifyPassword(password, user.password);
    if (!isValid) {
      return createErrorResponse('Invalid credentials', 401);
    }

    const role = user.role === 'super_user' ? 'super_user' : 'user';

    const token = generateToken({
      userId: user._id.toString(),
      email: user.email,
      role,
    });

    const response = createSuccessResponse({
      message: 'Login successful',
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        role,
      },
    });

    response.cookies.set('auth-token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 7, // 7 days
      path: '/',
    });

    return response;
  } catch (error) {
    console.error('Login error:', error);
    return createErrorResponse('Internal server error', 500);
  }
}
