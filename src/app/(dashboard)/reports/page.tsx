import { requireBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { ReportsClient } from '@/components/reports/ReportsClient';

export default async function ReportsPage() {
  const ctx = await requireBusinessContext();
  const supabase = await createClient();

  const [{ data: invoices }, { data: payments }, { data: customers }, { data: products }, { data: items }, { data: movements }] =
    await Promise.all([
      supabase.from('invoices').select('*').eq('business_id', ctx.businessId).order('issued_at', { ascending: false }),
      supabase.from('payments').select('*').eq('business_id', ctx.businessId).order('received_at', { ascending: false }),
      supabase.from('customers').select('*').eq('business_id', ctx.businessId).order('name', { ascending: true }),
      supabase.from('products').select('*').eq('business_id', ctx.businessId).order('sort_order', { ascending: true }),
      supabase.from('invoice_items').select('product_name, quantity, line_total_paise, invoices(status, issued_at)').eq('business_id', ctx.businessId),
      supabase.from('inventory_movements').select('*, products(name)').eq('business_id', ctx.businessId).order('created_at', { ascending: false }).limit(100),
    ]);

  return (
    <ReportsClient
      invoices={invoices ?? []}
      payments={payments ?? []}
      customers={customers ?? []}
      products={products ?? []}
      items={(items ?? []) as unknown as Array<{ product_name: string; quantity: number; line_total_paise: number; invoices?: { status: string; issued_at: string } | null }>}
      movements={movements ?? []}
      timezone={ctx.settings.timezone}
    />
  );
}
