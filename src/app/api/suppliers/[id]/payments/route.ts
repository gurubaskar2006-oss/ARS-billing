import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { supplierPaymentSchema } from '@/lib/validators/schemas';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role === 'viewer') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { id } = await params;
  const raw = await request.json();
  const parsed = supplierPaymentSchema.safeParse({ ...raw, supplierId: id });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid supplier payment' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('record_supplier_payment_tx', {
    p_business_id: ctx.businessId,
    p_user_id: ctx.userId,
    p_supplier_id: id,
    p_idempotency_key: d.idempotencyKey,
    p_payment_date: d.paymentDate,
    p_amount_paise: d.amountPaise,
    p_payment_method: d.paymentMethod,
    p_reference_number: d.referenceNumber || null,
    p_notes: d.notes || null,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data, { status: 201 });
}
