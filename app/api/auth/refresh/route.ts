import { NextRequest } from 'next/server';
import mongoose from 'mongoose';
import connectDB from '@/lib/mongodb';
import ApiKey from '@/models/ApiKey';
import { generateAppAccessToken, verifyAppToken } from '@/lib/app-auth';
import { apiRateLimiter, getClientIp } from '@/lib/rate-limiter';
import { createErrorResponse, createSuccessResponse } from '@/lib/middleware';

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const rateLimitResult = apiRateLimiter(`refresh:ip:${ip}`);
    if (!rateLimitResult.allowed) {
      return createErrorResponse('Too many refresh requests. Please try again later.', 429);
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return createErrorResponse('Invalid request body', 400);
    }

    const { refreshToken } = body ?? {};

    if (typeof refreshToken !== 'string' || !refreshToken.trim()) {
      return createErrorResponse('Refresh token is required', 400);
    }

    const payload = verifyAppToken(refreshToken.trim(), 'refresh');

    if (!payload || !mongoose.Types.ObjectId.isValid(payload.apiKeyId)) {
      return createErrorResponse('Invalid or expired refresh token', 401);
    }

    await connectDB();

    // Ensure the underlying API key still exists and is active
    const apiKeyDoc = await ApiKey.findOne({ _id: payload.apiKeyId, isActive: true }).select('_id userId');
    if (!apiKeyDoc) {
      return createErrorResponse('API key has been revoked or deleted', 401);
    }

    const accessToken = generateAppAccessToken({
      apiKeyId: apiKeyDoc._id.toString(),
      ownerId: apiKeyDoc.userId.toString(),
    });

    return createSuccessResponse({
      accessToken,
      expiresIn: 900, // 15 minutes in seconds
    });
  } catch (error) {
    console.error('Token refresh error:', error);
    return createErrorResponse('Internal server error', 500);
  }
}
