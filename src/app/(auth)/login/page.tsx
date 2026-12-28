import { LoginForm } from '@/components/auth/LoginForm';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; redirectTo?: string }>;
}) {
  const params = await searchParams;
  return <LoginForm statusParam={params.status} redirectTo={params.redirectTo || '/billing/onion'} />;
}
