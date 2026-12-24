import { requireBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { PaymentsClient } from '@/components/payments/PaymentsClient';

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string }>;
}) {
  const { customerId } = await searchParams;
  const ctx = await requireBusinessContext();
  const supabase = await createClient();

  const [{ data: customers }, { data: payments }] = await Promise.all([
    supabase
      .from('customers')
      .select('*')
      .eq('business_id', ctx.businessId)
      .eq('is_active', true)
      .order('name', { ascending: true }),
    supabase
      .from('payments')
      .select('*, customers(name, shop_name, mobile, whatsapp_number)')
      .eq('business_id', ctx.businessId)
      .order('received_at', { ascending: false })
      .limit(100),
  ]);

  return (
    <PaymentsClient
      businessName={ctx.business.name}
      initialCustomers={customers ?? []}
      initialPayments={payments ?? []}
      preselectedCustomerId={customerId}
      timezone={ctx.settings.timezone}
    />
  );
}
