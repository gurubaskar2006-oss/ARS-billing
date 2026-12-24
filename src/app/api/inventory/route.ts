import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';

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
      .select('*, products(name, product_code)')
      .eq('business_id', ctx.businessId)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  return NextResponse.json({ products: products ?? [], movements: movements ?? [] });
}

export async function POST(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role === 'viewer') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = (await request.json()) as {
    productId: string;
    movementType: 'stock_received' | 'damaged_stock' | 'spoiled_stock' | 'manual_adjustment' | 'opening_stock';
    quantity: number;
    reason?: string;
  };

  if (!body.productId || !Number.isInteger(body.quantity) || body.quantity === 0) {
    return NextResponse.json({ error: 'Enter a valid non-zero integer quantity' }, { status: 400 });
  }

  const delta =
    body.movementType === 'damaged_stock' || body.movementType === 'spoiled_stock'
      ? -Math.abs(body.quantity)
      : body.movementType === 'stock_received' || body.movementType === 'opening_stock'
        ? Math.abs(body.quantity)
        : body.quantity;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('adjust_inventory_tx', {
    p_business_id: ctx.businessId,
    p_user_id: ctx.userId,
    p_product_id: body.productId,
    p_movement_type: body.movementType,
    p_quantity_delta: delta,
    p_reason: body.reason || null,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(data, { status: 201 });
}
