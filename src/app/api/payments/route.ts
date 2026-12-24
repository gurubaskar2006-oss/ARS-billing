import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { recordPaymentSchema } from '@/lib/validators/schemas';

export async function GET(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const method = searchParams.get('method');
  const customerId = searchParams.get('customerId');

  const supabase = await createClient();
  let query = supabase
    .from('payments')
    .select('*, customers(name, shop_name, mobile, whatsapp_number)')
    .eq('business_id', ctx.businessId)
    .order('received_at', { ascending: false })
    .limit(100);

  if (method && method !== 'all') {
    query = query.eq('payment_method', method);
  }
  if (customerId) {
    query = query.eq('customer_id', customerId);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ payments: data ?? [] });
}

export async function POST(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role === 'viewer') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const body = await request.json();
    const parsed = recordPaymentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid payment' },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('record_payment_tx', {
      p_business_id: ctx.businessId,
      p_user_id: ctx.userId,
      p_customer_id: d.customerId,
      p_idempotency_key: d.idempotencyKey,
      p_amount_paise: d.amountPaise,
      p_payment_method: d.paymentMethod,
      p_reference_number: d.referenceNumber || null,
      p_notes: d.notes || null,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to record payment' },
      { status: 500 }
    );
  }
}
