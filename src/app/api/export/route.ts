import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const supabase = await createClient();
  const [{ data: customers }, { data: products }, { data: invoices }, { data: payments }, { data: ledger }] =
    await Promise.all([
      supabase.from('customers').select('*').eq('business_id', ctx.businessId),
      supabase.from('products').select('*').eq('business_id', ctx.businessId),
      supabase.from('invoices').select('*').eq('business_id', ctx.businessId),
      supabase.from('payments').select('*').eq('business_id', ctx.businessId),
      supabase.from('customer_ledger').select('*').eq('business_id', ctx.businessId),
    ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    business: ctx.business,
    settings: ctx.settings,
    customers: customers ?? [],
    products: products ?? [],
    invoices: invoices ?? [],
    payments: payments ?? [],
    customer_ledger: ledger ?? [],
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="shop-backup-${ctx.businessId.slice(0, 8)}.json"`,
    },
  });
}
