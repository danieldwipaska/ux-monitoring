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

function maskApiKey(key: string): string {
  if (key.length <= 12) {
    return `${key.slice(0, 3)}••••••••`;
  }
  return `${key.slice(0, 7)}••••••••${key.slice(-4)}`;
}

// GET all shared API keys (accessible by all authenticated users; raw key masked for regular users)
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
      .sort({ createdAt: -1 })
      .lean();

    const sanitizedKeys =
      auth.role === 'super_user'
        ? apiKeys
        : apiKeys.map((item: any) => ({
            ...item,
            key: typeof item.key === 'string' ? maskApiKey(item.key) : '••••••••',
          }));

    return createSuccessResponse({ apiKeys: sanitizedKeys });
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

    let body: any;
    try {
      body = await request.json();
    } catch {
      return createErrorResponse('Invalid request body', 400);
    }

    const { name } = body ?? {};

    if (typeof name !== 'string' || !name.trim()) {
      return createErrorResponse('API key name is required', 400);
    }

    const trimmedName = name.trim();
    if (trimmedName.length > 100) {
      return createErrorResponse('API key name must be at most 100 characters', 400);
    }

    await connectDB();

    const key = generateApiKey();

    const apiKey = await ApiKey.create({
      name: trimmedName,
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
