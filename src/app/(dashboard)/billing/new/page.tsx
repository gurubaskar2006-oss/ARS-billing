import { redirect } from 'next/navigation';

export default async function NewBillRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string }>;
}) {
  const { customerId } = await searchParams;
  redirect(customerId ? `/billing/onion?customerId=${customerId}` : '/billing/onion');
}
