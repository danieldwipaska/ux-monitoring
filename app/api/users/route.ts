import { NextRequest } from 'next/server';
import connectDB from '@/lib/mongodb';
import User, { UserRole } from '@/models/User';
import { hashPassword } from '@/lib/auth';
import { requireSuperUser, createErrorResponse, createSuccessResponse } from '@/lib/middleware';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// GET all users (super_user only)
export async function GET(request: NextRequest) {
  try {
    const auth = await requireSuperUser(request);
    if (auth.error) return auth.error;

    await connectDB();
    const users = await User.find()
      .select('-password -__v')
      .sort({ createdAt: -1 })
      .lean();

    const formattedUsers = users.map((u: any) => ({
      id: u._id.toString(),
      email: u.email,
      name: u.name,
      role: u.role === 'super_user' ? 'super_user' : 'user',
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    }));

    return createSuccessResponse({ users: formattedUsers });
  } catch (error) {
    console.error('Get users error:', error);
    return createErrorResponse('Internal server error', 500);
  }
}

// POST create a new user (super_user only - can create super_user or regular user)
export async function POST(request: NextRequest) {
  try {
    const auth = await requireSuperUser(request);
    if (auth.error) return auth.error;

    let body: any;
    try {
      body = await request.json();
    } catch {
      return createErrorResponse('Invalid request body', 400);
    }

    const { name, email, password, role } = body ?? {};

    if (typeof name !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
      return createErrorResponse('Name, email, and password are required', 400);
    }

    const trimmedName = name.trim();
    const normalizedEmail = email.toLowerCase().trim();

    if (!trimmedName || !normalizedEmail || !password) {
      return createErrorResponse('Name, email, and password are required', 400);
    }

    if (trimmedName.length > 100) {
      return createErrorResponse('Name must be at most 100 characters', 400);
    }

    if (normalizedEmail.length > 254 || !EMAIL_REGEX.test(normalizedEmail)) {
      return createErrorResponse('Please provide a valid email address', 400);
    }

    if (password.length < 6 || password.length > 128) {
      return createErrorResponse('Password must be between 6 and 128 characters', 400);
    }

    if (role !== undefined && role !== 'super_user' && role !== 'user') {
      return createErrorResponse('Invalid role. Must be super_user or user', 400);
    }

    const targetRole: UserRole = role === 'super_user' ? 'super_user' : 'user';

    await connectDB();

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return createErrorResponse('User with this email already exists', 400);
    }

    const hashedPassword = await hashPassword(password);

    const newUser = await User.create({
      name: trimmedName,
      email: normalizedEmail,
      password: hashedPassword,
      role: targetRole,
    });

    return createSuccessResponse(
      {
        message: 'User created successfully',
        user: {
          id: newUser._id.toString(),
          email: newUser.email,
          name: newUser.name,
          role: newUser.role,
          createdAt: newUser.createdAt,
        },
      },
      201
    );
  } catch (error) {
    console.error('Create user error:', error);
    return createErrorResponse('Internal server error', 500);
  }
}
