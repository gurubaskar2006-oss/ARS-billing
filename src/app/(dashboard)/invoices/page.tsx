import { requireBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { InvoicesClient } from '@/components/invoices/InvoicesClient';

export default async function InvoicesPage() {
  const ctx = await requireBusinessContext();
  const supabase = await createClient();

  const { data: invoices } = await supabase
    .from('invoices')
    .select('*, customers(name, shop_name, mobile)')
    .eq('business_id', ctx.businessId)
    .order('issued_at', { ascending: false })
    .limit(100);

  return (
    <InvoicesClient
      businessId={ctx.businessId}
      initialInvoices={invoices ?? []}
      timezone={ctx.settings.timezone}
    />
  );
}
