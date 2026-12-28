import { NextRequest } from 'next/server';
import mongoose from 'mongoose';
import connectDB from '@/lib/mongodb';
import User from '@/models/User';
import { hashPassword } from '@/lib/auth';
import { requireSuperUser, createErrorResponse, createSuccessResponse } from '@/lib/middleware';

// PATCH update user role, name, or password (super_user only)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSuperUser(request);
    if (auth.error) return auth.error;

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return createErrorResponse('Invalid user ID', 400);
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return createErrorResponse('Invalid request body', 400);
    }

    const { name, role, password } = body ?? {};

    if (role !== undefined && role !== 'super_user' && role !== 'user') {
      return createErrorResponse('Invalid role. Must be super_user or user', 400);
    }

    if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.trim().length > 100)) {
      return createErrorResponse('Name must be a non-empty string of at most 100 characters', 400);
    }

    if (
      password !== undefined &&
      password !== '' &&
      (typeof password !== 'string' || password.length < 6 || password.length > 128)
    ) {
      return createErrorResponse('Password must be between 6 and 128 characters', 400);
    }

    await connectDB();

    const targetUser = await User.findById(id);
    if (!targetUser) {
      return createErrorResponse('User not found', 404);
    }

    if (role !== undefined && role !== targetUser.role) {
      if (id === auth.user.userId && role !== 'super_user') {
        return createErrorResponse('You cannot demote your own account', 400);
      }

      if (targetUser.role === 'super_user' && role === 'user') {
        const superUserCount = await User.countDocuments({ role: 'super_user' });
        if (superUserCount <= 1) {
          return createErrorResponse('Cannot demote the last remaining super user', 400);
        }
      }

      targetUser.role = role;
    }

    if (typeof name === 'string' && name.trim()) {
      targetUser.name = name.trim();
    }

    if (typeof password === 'string' && password.length > 0) {
      targetUser.password = await hashPassword(password);
    }

    await targetUser.save();

    return createSuccessResponse({
      message: 'User updated successfully',
      user: {
        id: targetUser._id.toString(),
        email: targetUser.email,
        name: targetUser.name,
        role: targetUser.role,
        createdAt: targetUser.createdAt,
      },
    });
  } catch (error) {
    console.error('Update user error:', error);
    return createErrorResponse('Internal server error', 500);
  }
}

// DELETE a user (super_user only)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSuperUser(request);
    if (auth.error) return auth.error;

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return createErrorResponse('Invalid user ID', 400);
    }

    if (id === auth.user.userId) {
      return createErrorResponse('You cannot delete your own account', 400);
    }

    await connectDB();

    const targetUser = await User.findById(id);
    if (!targetUser) {
      return createErrorResponse('User not found', 404);
    }

    if (targetUser.role === 'super_user') {
      const superUserCount = await User.countDocuments({ role: 'super_user' });
      if (superUserCount <= 1) {
        return createErrorResponse('Cannot delete the last remaining super user', 400);
      }
    }

    await User.deleteOne({ _id: id });

    return createSuccessResponse({ message: 'User deleted successfully' });
  } catch (error) {
    console.error('Delete user error:', error);
    return createErrorResponse('Internal server error', 500);
  }
}
