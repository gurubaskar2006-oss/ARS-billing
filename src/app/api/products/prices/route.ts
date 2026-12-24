import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { rupeesToPaise } from '@/lib/financial/money';

export async function POST(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role === 'viewer') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const body = (await request.json()) as {
      updates: Array<{ productId: string; priceRupees: string; reason?: string }>;
      defaultReason?: string;
    };

    if (!Array.isArray(body.updates) || body.updates.length === 0) {
      return NextResponse.json({ error: 'No price updates provided' }, { status: 400 });
    }

    const formatted = body.updates.map((u) => ({
      product_id: u.productId,
      new_price_paise: rupeesToPaise(u.priceRupees),
      reason: u.reason ?? body.defaultReason ?? 'Daily price update',
    }));

    const supabase = await createClient();
    const { data, error } = await supabase.rpc('update_product_prices_tx', {
      p_business_id: ctx.businessId,
      p_user_id: ctx.userId,
      p_updates: formatted,
      p_default_reason: body.defaultReason ?? 'Daily price update',
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Invalid price input' }, { status: 400 });
  }
}
