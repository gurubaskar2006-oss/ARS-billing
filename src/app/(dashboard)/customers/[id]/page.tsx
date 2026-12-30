import { notFound } from 'next/navigation';
import { requireBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { CustomerProfileClient } from '@/components/customers/CustomerProfileClient';

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireBusinessContext();
  const supabase = await createClient();

  const [{ data: customer }, { data: ledger }, { data: invoices }, { data: payments }] =
    await Promise.all([
      supabase
        .from('customers')
        .select('*')
        .eq('id', id)
        .eq('business_id', ctx.businessId)
        .single(),
      supabase
        .from('customer_ledger')
        .select('*')
        .eq('customer_id', id)
        .eq('business_id', ctx.businessId)
        .order('created_at', { ascending: false }),
      supabase
        .from('invoices')
        .select('*')
        .eq('customer_id', id)
        .eq('business_id', ctx.businessId)
        .order('issued_at', { ascending: false }),
      supabase
        .from('payments')
        .select('*')
        .eq('customer_id', id)
        .eq('business_id', ctx.businessId)
        .order('received_at', { ascending: false }),
    ]);

  if (!customer) {
    notFound();
  }

  return (
    <CustomerProfileClient
      businessName={ctx.business.name}
      initialCustomer={customer}
      ledger={ledger ?? []}
      invoices={invoices ?? []}
      payments={payments ?? []}
      timezone={ctx.settings.timezone}
    />
  );
}
