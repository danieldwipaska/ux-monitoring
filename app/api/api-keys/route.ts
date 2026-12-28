import { NextRequest } from 'next/server';
import connectDB from '@/lib/mongodb';
import ApiKey from '@/models/ApiKey';
import { generateApiKey } from '@/lib/auth';
import {
  authenticateUser,
  requireSuperUser,
  createErrorResponse,
  createSuccessResponse,
} from '@/lib/middleware';

// GET all shared API keys (accessible by all authenticated users)
export async function GET(request: NextRequest) {
  try {
    const auth = await authenticateUser(request);

    if (!auth) {
      return createErrorResponse('Unauthorized', 401);
    }

    await connectDB();
    const apiKeys = await ApiKey.find()
      .populate('userId', 'name email')
      .select('-__v')
      .sort({ createdAt: -1 });

    return createSuccessResponse({ apiKeys });
  } catch (error) {
    console.error('Get API keys error:', error);
    return createErrorResponse('Internal server error', 500);
  }
}

// POST create a new API key (super_user only)
export async function POST(request: NextRequest) {
  try {
    const auth = await requireSuperUser(request);
    if (auth.error) return auth.error;

    const { name } = await request.json();

    if (!name || !String(name).trim()) {
      return createErrorResponse('API key name is required', 400);
    }

    await connectDB();

    const key = generateApiKey();

    const apiKey = await ApiKey.create({
      name: String(name).trim(),
      key,
      userId: auth.user.userId,
      isActive: true,
    });

    return createSuccessResponse(
      {
        message: 'API key created successfully',
        apiKey: {
          id: apiKey._id,
          name: apiKey.name,
          key: apiKey.key,
          isActive: apiKey.isActive,
          createdAt: apiKey.createdAt,
        },
      },
      201
    );
  } catch (error) {
    console.error('Create API key error:', error);
    return createErrorResponse('Internal server error', 500);
  }
}
