import { NextRequest } from 'next/server';
import connectDB from '@/lib/mongodb';
import User from '@/models/User';
import { authenticateUser, createErrorResponse, createSuccessResponse } from '@/lib/middleware';

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticateUser(request);

    if (!auth) {
      const response = createErrorResponse('Unauthorized', 401);
      response.cookies.delete('auth-token');
      return response;
    }

    await connectDB();
    const user = await User.findById(auth.userId).select('-password');

    if (!user) {
      const response = createErrorResponse('User not found', 404);
      response.cookies.delete('auth-token');
      return response;
    }

    return createSuccessResponse({
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        role: user.role === 'super_user' ? 'super_user' : 'user',
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    console.error('Get user error:', error);
    return createErrorResponse('Internal server error', 500);
  }
}
