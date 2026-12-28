import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { verifyToken } from './auth';
import { verifyAppToken } from './app-auth';
import connectDB from './mongodb';
import User, { UserRole } from '@/models/User';
import ApiKey from '@/models/ApiKey';

export interface AuthenticatedUser {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
}

export async function authenticateUser(request: NextRequest): Promise<AuthenticatedUser | null> {
  const token = request.cookies.get('auth-token')?.value;
  
  if (!token) {
    return null;
  }

  const payload = verifyToken(token);
  if (!payload || !payload.userId || !mongoose.Types.ObjectId.isValid(payload.userId)) {
    return null;
  }

  await connectDB();
  const user = await User.findById(payload.userId)
    .select('email name role')
    .lean<{ _id: any; email: string; name: string; role?: UserRole }>();

  if (!user) {
    return null;
  }

  return {
    userId: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role === 'super_user' ? 'super_user' : 'user',
  };
}

export async function requireSuperUser(
  request: NextRequest
): Promise<{ user: AuthenticatedUser; error?: never } | { user?: never; error: NextResponse }> {
  const user = await authenticateUser(request);

  if (!user) {
    return { error: createErrorResponse('Unauthorized', 401) };
  }

  if (user.role !== 'super_user') {
    return { error: createErrorResponse('Forbidden: Super user access required', 403) };
  }

  return { user };
}

export async function authenticateAppToken(request: NextRequest): Promise<{ apiKeyId: string; ownerId: string } | null> {
  const authHeader = request.headers.get('authorization');
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return null;
  }

  const payload = verifyAppToken(token, 'access');
  
  if (!payload || !payload.apiKeyId || !payload.ownerId || !mongoose.Types.ObjectId.isValid(payload.apiKeyId)) {
    return null;
  }

  // Ensure the API key still exists and has not been deactivated/revoked
  await connectDB();
  const activeKey = await ApiKey.exists({ _id: payload.apiKeyId, isActive: true });
  if (!activeKey) {
    return null;
  }

  return {
    apiKeyId: payload.apiKeyId,
    ownerId: payload.ownerId,
  };
}

export function createErrorResponse(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status }
  );
}

export function createSuccessResponse(data: any, status: number = 200) {
  return NextResponse.json(data, { status });
}
