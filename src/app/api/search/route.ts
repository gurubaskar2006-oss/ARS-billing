import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) {
    return NextResponse.json({ results: [] }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q')?.trim() ?? '';
  if (q.length < 2) {
    return NextResponse.json({ results: [] });
  }

  const supabase = await createClient();
  const safeQ = q.replace(/[%_]/g, '');

  const [{ data: customers }, { data: invoices }] = await Promise.all([
    supabase
      .from('customers')
      .select('id, name, shop_name, mobile, customer_code')
      .eq('business_id', ctx.businessId)
      .or(`name.ilike.%${safeQ}%,mobile.ilike.%${safeQ}%,shop_name.ilike.%${safeQ}%,customer_code.ilike.%${safeQ}%`)
      .limit(5),
    supabase
      .from('invoices')
      .select('id, invoice_number, invoice_total_paise')
      .eq('business_id', ctx.businessId)
      .ilike('invoice_number', `%${safeQ}%`)
      .limit(5),
  ]);

  const results = [
    ...(customers ?? []).map((c) => ({
      id: `cust-${c.id}`,
      label: c.name,
      sublabel: [c.shop_name, c.mobile, c.customer_code].filter(Boolean).join(' · '),
      href: `/customers/${c.id}`,
      category: 'Customer' as const,
    })),
    ...(invoices ?? []).map((inv) => ({
      id: `inv-${inv.id}`,
      label: inv.invoice_number,
      sublabel: `Invoice`,
      href: `/invoices/${inv.id}`,
      category: 'Invoice' as const,
    })),
  ];

  return NextResponse.json({ results });
}
