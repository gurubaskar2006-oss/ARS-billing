import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { adjustInventorySchema } from '@/lib/validators/schemas';

export async function GET() {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const supabase = await createClient();
  const [{ data: products }, { data: movements }] = await Promise.all([
    supabase
      .from('products')
      .select('*')
      .eq('business_id', ctx.businessId)
      .order('sort_order', { ascending: true }),
    supabase
      .from('inventory_movements')
      .select('*, products(name, tamil_name, product_code, unit, stock_unit), invoices(invoice_number)')
      .eq('business_id', ctx.businessId)
      .order('created_at', { ascending: false })
      .limit(200),
  ]);

  return NextResponse.json({ products: products ?? [], movements: movements ?? [] });
}

export async function POST(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role === 'viewer') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const raw = await request.json();
  const parsed = adjustInventorySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid stock adjustment request' },
      { status: 400 }
    );
  }
  const body = parsed.data;

  // Support exact decimal milli-kg when provided, or convert legacy quantity cleanly
  const weightMilli =
    typeof body.weightMilli === 'number'
      ? body.weightMilli
      : typeof body.quantity === 'number'
        ? Math.round(body.quantity * 1000)
        : null;

  if (weightMilli === null) {
    return NextResponse.json({ error: 'Enter a valid weight in kilograms' }, { status: 400 });
  }

  if (body.movementType !== 'reconciliation' && body.mode !== 'set_balance' && weightMilli === 0) {
    return NextResponse.json({ error: 'Stock weight cannot be zero' }, { status: 400 });
  }

  if ((body.movementType === 'reconciliation' || body.mode === 'set_balance') && weightMilli < 0) {
    return NextResponse.json({ error: 'Physical stock weight cannot be negative' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('adjust_inventory_weight_tx', {
    p_business_id: ctx.businessId,
    p_user_id: ctx.userId,
    p_product_id: body.productId,
    p_movement_type: body.movementType,
    p_weight_milli: weightMilli,
    p_bag_count: body.bagCount ?? null,
    p_reason: body.reason || null,
    p_mode: body.mode ?? 'delta',
    p_occurred_at: body.occurredAt || null,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(data, { status: 201 });
}

export async function PATCH(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role === 'viewer') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = (await request.json()) as {
    productId?: string;
    lowStockThresholdKg?: number;
    trackInventory?: boolean;
  };

  if (!body.productId) {
    return NextResponse.json({ error: 'Product ID is required' }, { status: 400 });
  }

  const updateFields: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.lowStockThresholdKg === 'number') {
    if (body.lowStockThresholdKg < 0 || Number.isNaN(body.lowStockThresholdKg)) {
      return NextResponse.json({ error: 'Threshold must be 0 or greater' }, { status: 400 });
    }
    updateFields.low_stock_threshold_milli = Math.round(body.lowStockThresholdKg * 1000);
  }
  if (typeof body.trackInventory === 'boolean') {
    updateFields.track_inventory = body.trackInventory;
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('products')
    .update(updateFields)
    .eq('id', body.productId)
    .eq('business_id', ctx.businessId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
