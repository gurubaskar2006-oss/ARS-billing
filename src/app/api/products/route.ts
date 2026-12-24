import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { productSchema } from '@/lib/validators/schemas';
import { rupeesToPaise } from '@/lib/financial/money';

export async function GET() {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const supabase = await createClient();
  const [{ data: products, error }, { data: history }] = await Promise.all([
    supabase
      .from('products')
      .select('*')
      .eq('business_id', ctx.businessId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('product_price_history')
      .select('*, products(name, product_code)')
      .eq('business_id', ctx.businessId)
      .order('changed_at', { ascending: false })
      .limit(30),
  ]);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ products: products ?? [], history: history ?? [] });
}

export async function POST(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role === 'viewer') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const body = await request.json();
    const parsed = productSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid product' }, { status: 400 });
    }

    const pricePaise = rupeesToPaise(parsed.data.priceRupees);
    if (pricePaise < 0) {
      return NextResponse.json({ error: 'Price cannot be negative' }, { status: 400 });
    }

    const supabase = await createClient();
    const { data: product, error } = await supabase
      .from('products')
      .insert({
        business_id: ctx.businessId,
        name: parsed.data.name,
        tamil_name: parsed.data.tamilName || null,
        category: parsed.data.category ?? 'onions',
        aliases: parsed.data.aliases ?? [],
        tamil_verified: parsed.data.tamilVerified ?? true,
        billing_module: parsed.data.billingModule ?? 'both',
        product_code: parsed.data.productCode.toUpperCase(),
        description: parsed.data.description || null,
        unit: parsed.data.unit,
        current_price_paise: pricePaise,
        current_stock: parsed.data.currentStock,
        track_inventory: parsed.data.trackInventory,
        low_stock_threshold: parsed.data.lowStockThreshold,
        sort_order: parsed.data.category === 'onions' ? 5 : 50,
      })
      .select('*')
      .single();

    if (error || !product) {
      return NextResponse.json({ error: error?.message ?? 'Failed to create product' }, { status: 400 });
    }

    await supabase.from('product_price_history').insert({
      business_id: ctx.businessId,
      product_id: product.id,
      previous_price_paise: pricePaise,
      new_price_paise: pricePaise,
      reason: 'Initial product price',
      changed_by: ctx.userId,
    });

    if (parsed.data.currentStock > 0) {
      await supabase.from('inventory_movements').insert({
        business_id: ctx.businessId,
        product_id: product.id,
        movement_type: 'opening_stock',
        quantity_delta: parsed.data.currentStock,
        previous_stock: 0,
        updated_stock: parsed.data.currentStock,
        reason: 'Opening stock on product creation',
        created_by: ctx.userId,
      });
    }

    return NextResponse.json({ product }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Invalid input' }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role === 'viewer') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = (await request.json()) as {
    productId: string;
    name?: string;
    tamilName?: string;
    category?: string;
    unit?: string;
    aliases?: string[];
    tamilVerified?: boolean;
    billingModule?: string;
    isActive?: boolean;
    trackInventory?: boolean;
    lowStockThreshold?: number;
  };

  const supabase = await createClient();
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.name === 'string' && body.name.trim()) updates.name = body.name.trim();
  if (typeof body.tamilName === 'string') updates.tamil_name = body.tamilName.trim() || null;
  if (typeof body.category === 'string') updates.category = body.category;
  if (typeof body.unit === 'string' && body.unit.trim()) updates.unit = body.unit.trim();
  if (Array.isArray(body.aliases)) updates.aliases = body.aliases.map((a) => a.trim()).filter(Boolean);
  if (typeof body.tamilVerified === 'boolean') updates.tamil_verified = body.tamilVerified;
  if (typeof body.billingModule === 'string') updates.billing_module = body.billingModule;
  if (typeof body.isActive === 'boolean') updates.is_active = body.isActive;
  if (typeof body.trackInventory === 'boolean') updates.track_inventory = body.trackInventory;
  if (typeof body.lowStockThreshold === 'number') updates.low_stock_threshold = Math.max(0, Math.trunc(body.lowStockThreshold));

  const { data, error } = await supabase
    .from('products')
    .update(updates)
    .eq('id', body.productId)
    .eq('business_id', ctx.businessId)
    .select('*')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ product: data });
}
