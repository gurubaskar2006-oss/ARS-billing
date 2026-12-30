import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { supplierSupplySchema } from '@/lib/validators/schemas';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role === 'viewer') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { id } = await params;
  const raw = await request.json();
  const parsed = supplierSupplySchema.safeParse({ ...raw, supplierId: id });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid supply entry' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (d.amountPaidPaise > 0 && !d.paymentMethod) {
    return NextResponse.json(
      { error: 'Please select a payment method when recording an amount paid' },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('record_supplier_supply_tx', {
    p_business_id: ctx.businessId,
    p_user_id: ctx.userId,
    p_supplier_id: id,
    p_idempotency_key: d.idempotencyKey,
    p_supply_date: d.supplyDate,
    p_lot_number: d.lotNumber || null,
    p_purchase_amount_paise: d.purchaseAmountPaise,
    p_amount_paid_paise: d.amountPaidPaise,
    p_payment_method: d.amountPaidPaise > 0 ? d.paymentMethod : null,
    p_sack_quantity: d.sackQuantity ?? null,
    p_weight_milli: d.weightMilli ?? null,
    p_rate_per_kg_paise: d.ratePerKgPaise ?? null,
    p_add_to_inventory: Boolean(d.addToInventory),
    p_product_id: d.addToInventory ? d.productId ?? null : null,
    p_notes: d.notes || null,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data, { status: 201 });
}
