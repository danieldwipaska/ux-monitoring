import { NextRequest } from 'next/server';
import mongoose from 'mongoose';
import connectDB from '@/lib/mongodb';
import ApiKey from '@/models/ApiKey';
import { requireSuperUser, createErrorResponse, createSuccessResponse } from '@/lib/middleware';

// DELETE an API key (super_user only)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSuperUser(request);
    if (auth.error) return auth.error;

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return createErrorResponse('Invalid API key ID', 400);
    }

    await connectDB();

    const apiKey = await ApiKey.findById(id);

    if (!apiKey) {
      return createErrorResponse('API key not found', 404);
    }

    await ApiKey.deleteOne({ _id: id });

    return createSuccessResponse({ message: 'API key deleted successfully' });
  } catch (error) {
    console.error('Delete API key error:', error);
    return createErrorResponse('Internal server error', 500);
  }
}

// PATCH toggle API key active status (super_user only)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSuperUser(request);
    if (auth.error) return auth.error;

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return createErrorResponse('Invalid API key ID', 400);
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return createErrorResponse('Invalid request body', 400);
    }

    const { isActive } = body ?? {};
    if (typeof isActive !== 'boolean') {
      return createErrorResponse('isActive must be a boolean', 400);
    }

    await connectDB();

    const apiKey = await ApiKey.findById(id);

    if (!apiKey) {
      return createErrorResponse('API key not found', 404);
    }

    apiKey.isActive = isActive;
    await apiKey.save();

    return createSuccessResponse({
      message: 'API key updated successfully',
      apiKey: {
        id: apiKey._id,
        name: apiKey.name,
        isActive: apiKey.isActive,
      },
    });
  } catch (error) {
    console.error('Update API key error:', error);
    return createErrorResponse('Internal server error', 500);
  }
}
