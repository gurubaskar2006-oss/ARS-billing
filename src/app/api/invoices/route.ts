import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { createInvoiceSchema } from '@/lib/validators/schemas';

export async function GET(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status');
  const billType = searchParams.get('billType');
  const q = searchParams.get('q')?.trim();

  const supabase = await createClient();
  let query = supabase
    .from('invoices')
    .select('*, customers(name, shop_name, mobile)')
    .eq('business_id', ctx.businessId)
    .order('issued_at', { ascending: false })
    .limit(150);

  if (status && status !== 'all') {
    query = query.eq('status', status);
  }
  if (billType && (billType === 'onion' || billType === 'function')) {
    query = query.eq('bill_type', billType);
  }
  if (q) {
    query = query.ilike('invoice_number', `%${q.replace(/[%_]/g, '')}%`);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ invoices: data ?? [] });
}

export async function POST(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role === 'viewer') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const body = await request.json();
    const parsed = createInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid invoice payload' },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (d.amountReceivedPaise > 0 && !d.paymentMethod) {
      return NextResponse.json(
        { error: 'Please select a payment method when recording a payment' },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // Verify unit compatibility for inventory-tracked products (prevent silent stock drift)
    const productIds = Array.from(new Set(d.items.map((it) => it.productId)));
    const { data: prodRows } = await supabase
      .from('products')
      .select('id, name, unit, track_inventory')
      .eq('business_id', ctx.businessId)
      .in('id', productIds);

    const { data: settingsRow } = await supabase
      .from('business_settings')
      .select('stock_tracking_enabled')
      .eq('business_id', ctx.businessId)
      .single();

    if (settingsRow?.stock_tracking_enabled && prodRows) {
      const prodMap = new Map(prodRows.map((p) => [p.id, p]));
      for (const item of d.items) {
        const p = prodMap.get(item.productId);
        // Allow per_kg weight billing on legacy Sack products without blocking sale
        if (item.pricingBasis === 'per_kg') continue;
        if (
          p &&
          p.track_inventory &&
          item.unit &&
          item.unit.trim().toLowerCase() !== p.unit.trim().toLowerCase()
        ) {
          return NextResponse.json(
            {
              error: `"${p.name}" tracks stock in "${p.unit}". Please bill in "${p.unit}" (or disable stock tracking for this product in Products & Rates) to prevent inventory mismatch.`,
            },
            { status: 400 }
          );
        }
      }
    }

    const { data, error } = await supabase.rpc('create_invoice_tx', {
      p_business_id: ctx.businessId,
      p_user_id: ctx.userId,
      p_customer_id: d.customerId,
      p_idempotency_key: d.idempotencyKey,
      p_items: d.items.map((item) => ({
        product_id: item.productId,
        quantity: Math.max(1, Math.round(item.quantity)),
        quantity_milli: item.quantityMilli ?? Math.round(item.quantity * 1000),
        bag_count: item.bagCount ?? null,
        bag_weights_kg: item.bagWeightsKg ?? null,
        pricing_basis: item.pricingBasis ?? (d.billType === 'onion' ? 'per_kg' : 'per_unit'),
        unit: item.unit,
        unit_price_paise: item.unitPricePaise,
        save_preferred_price: item.savePreferredPrice ?? false,
      })),
      p_amount_received_paise: d.amountReceivedPaise,
      p_payment_method: d.amountReceivedPaise > 0 ? d.paymentMethod : null,
      p_discount_paise: d.discountPaise,
      p_notes: d.notes || null,
      p_bill_type: d.billType ?? 'onion',
      p_event_type: d.eventType ?? null,
      p_function_name: d.functionName || null,
      p_function_date: d.functionDate || null,
      p_delivery_date: d.deliveryDate || null,
      p_delivery_location: d.deliveryLocation || null,
      p_weighing_charge_paise: d.billType === 'function' ? 0 : d.weighingChargePaise ?? 0,
    });

    if (error) {
      const msg = error.message ?? '';
      if (msg.includes('INSUFFICIENT_STOCK|')) {
        const parts = msg.split('INSUFFICIENT_STOCK|')[1]?.split('|') ?? [];
        const prodName = parts[0] || 'Product';
        const avail = parts[1] || '0';
        const req = parts[2] || '0';
        const unit = parts[3] || '';
        return NextResponse.json(
          {
            code: 'INSUFFICIENT_STOCK',
            error: `Insufficient stock for ${prodName}. Available: ${avail} ${unit}, Required: ${req} ${unit}. Add incoming stock in Inventory or disable stock tracking for this item and retry.`,
          },
          { status: 400 }
        );
      }
      if (msg.includes('products_current_stock_check')) {
        return NextResponse.json(
          {
            code: 'INSUFFICIENT_STOCK',
            error:
              'Insufficient stock for one or more tracked items on this bill. Please add incoming stock in Inventory (or disable stock tracking for untracked items) and retry. Your bill entries are preserved.',
          },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create invoice' },
      { status: 500 }
    );
  }
}
