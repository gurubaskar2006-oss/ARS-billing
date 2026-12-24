import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { FUNCTION_ORDER_CATALOGUE } from '@/lib/catalogue/function-catalogue';

export async function POST() {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role === 'viewer') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const supabase = await createClient();

  const { data: existingProducts, error: fetchErr } = await supabase
    .from('products')
    .select('product_code, name')
    .eq('business_id', ctx.businessId);

  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }

  const existingCodes = new Set(
    (existingProducts ?? []).map((p) => (p.product_code ?? '').toUpperCase())
  );

  const missingRows = FUNCTION_ORDER_CATALOGUE.filter(
    (item) => !existingCodes.has(item.productCode.toUpperCase())
  ).map((item) => ({
    business_id: ctx.businessId,
    product_code: item.productCode,
    name: item.name,
    tamil_name: item.tamilName,
    category: item.category,
    aliases: item.aliases,
    tamil_verified: item.tamilVerified,
    billing_module: item.billingModule,
    unit: item.defaultUnit,
    current_price_paise: 0,
    current_stock: 0,
    track_inventory: item.category === 'onions',
    low_stock_threshold: 10,
    sort_order: item.sortOrder,
    is_active: true,
  }));

  if (missingRows.length === 0) {
    return NextResponse.json({ inserted: 0, skipped: FUNCTION_ORDER_CATALOGUE.length });
  }

  const { error: insertErr } = await supabase.from('products').insert(missingRows);
  if (insertErr) {
    return NextResponse.json({ error: insertErr.message }, { status: 400 });
  }

  return NextResponse.json({
    inserted: missingRows.length,
    skipped: FUNCTION_ORDER_CATALOGUE.length - missingRows.length,
  });
}
