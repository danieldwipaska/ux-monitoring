import { NextRequest } from 'next/server';
import connectDB from '@/lib/mongodb';
import User from '@/models/User';
import { hashPassword, generateToken } from '@/lib/auth';
import { authRateLimiter, getClientIp } from '@/lib/rate-limiter';
import { createErrorResponse, createSuccessResponse } from '@/lib/middleware';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Serialize initial registration attempts within the process to prevent race conditions
let registrationLock: Promise<void> = Promise.resolve();

function withRegistrationLock<T>(fn: () => Promise<T>): Promise<T> {
  const previous = registrationLock;
  let release!: () => void;
  registrationLock = new Promise<void>((resolve) => {
    release = resolve;
  });

  return previous.then(fn).finally(() => release());
}

export async function GET() {
  try {
    await connectDB();
    const userCount = await User.countDocuments();
    return createSuccessResponse({ canRegister: userCount === 0 });
  } catch (error) {
    console.error('Check registration status error:', error);
    return createErrorResponse('Internal server error', 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const rateLimitResult = authRateLimiter(`register:ip:${ip}`);
    if (!rateLimitResult.allowed) {
      return createErrorResponse('Too many registration attempts. Please try again later.', 429);
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return createErrorResponse('Invalid request body', 400);
    }

    const { email, password, name } = body ?? {};

    if (typeof email !== 'string' || typeof password !== 'string' || typeof name !== 'string') {
      return createErrorResponse('Email, password, and name are required', 400);
    }

    const normalizedEmail = email.toLowerCase().trim();
    const trimmedName = name.trim();

    if (!normalizedEmail || !trimmedName || !password) {
      return createErrorResponse('Email, password, and name are required', 400);
    }

    if (normalizedEmail.length > 254 || !EMAIL_REGEX.test(normalizedEmail)) {
      return createErrorResponse('Please provide a valid email address', 400);
    }

    if (trimmedName.length > 100) {
      return createErrorResponse('Name must be at most 100 characters', 400);
    }

    if (password.length < 6 || password.length > 128) {
      return createErrorResponse('Password must be between 6 and 128 characters', 400);
    }

    await connectDB();

    const result = await withRegistrationLock(async () => {
      const userCount = await User.countDocuments();
      if (userCount > 0) {
        return { closed: true as const };
      }

      const existingUser = await User.findOne({ email: normalizedEmail });
      if (existingUser) {
        return { duplicate: true as const };
      }

      const hashedPassword = await hashPassword(password);

      // First and only public registration always creates a super_user
      const user = await User.create({
        email: normalizedEmail,
        password: hashedPassword,
        name: trimmedName,
        role: 'super_user',
      });

      return { user };
    });

    if ('closed' in result) {
      return createErrorResponse(
        'Registration is closed. A super user already exists. Please contact a super user to create an account.',
        403
      );
    }

    if ('duplicate' in result) {
      return createErrorResponse('User already exists', 400);
    }

    const { user } = result;

    const token = generateToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
    });

    const response = createSuccessResponse(
      {
        message: 'Super user registration successful',
        user: {
          id: user._id,
          email: user.email,
          name: user.name,
          role: user.role,
        },
      },
      201
    );

    response.cookies.set('auth-token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 7, // 7 days
      path: '/',
    });

    return response;
  } catch (error) {
    console.error('Registration error:', error);
    return createErrorResponse('Internal server error', 500);
  }
}
