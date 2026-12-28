import connectDB from '@/lib/mongodb';
import User from '@/models/User';
import AuthForm from '@/components/AuthForm';

export const dynamic = 'force-dynamic';

export default async function RegisterPage() {
  let canRegister = false;

  try {
    await connectDB();
    const userCount = await User.countDocuments();
    canRegister = userCount === 0;
  } catch (error) {
    console.error('Error checking registration availability:', error);
  }

  return (
    <AuthForm
      canRegister={canRegister}
      initialMode="register"
      standaloneRegister
    />
  );
}
