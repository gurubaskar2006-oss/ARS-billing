import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { normalizeIndianPhone } from '@/lib/financial/phone';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const supabase = await createClient();

  const [
    { data: customer, error },
    { data: ledger },
    { data: invoices },
    { data: payments },
    { data: preferredPrices },
  ] = await Promise.all([
    supabase.from('customers').select('*').eq('id', id).eq('business_id', ctx.businessId).single(),
    supabase
      .from('customer_ledger')
      .select('*')
      .eq('customer_id', id)
      .eq('business_id', ctx.businessId)
      .order('created_at', { ascending: false }),
    supabase
      .from('invoices')
      .select('*')
      .eq('customer_id', id)
      .eq('business_id', ctx.businessId)
      .order('issued_at', { ascending: false }),
    supabase
      .from('payments')
      .select('*')
      .eq('customer_id', id)
      .eq('business_id', ctx.businessId)
      .order('received_at', { ascending: false }),
    supabase
      .from('customer_product_prices')
      .select('*, products(name, product_code, current_price_paise)')
      .eq('customer_id', id)
      .eq('business_id', ctx.businessId),
  ]);

  if (error || !customer) {
    return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
  }

  return NextResponse.json({
    customer,
    ledger: ledger ?? [],
    invoices: invoices ?? [],
    payments: payments ?? [],
    preferredPrices: preferredPrices ?? [],
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role === 'viewer') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { id } = await context.params;
  try {
    const body = (await request.json()) as {
      name: string;
      shopName?: string;
      mobile?: string;
      whatsappNumber?: string;
      address?: string;
      notes?: string;
      isActive?: boolean;
    };

    if (!body.name || body.name.trim().length < 2) {
      return NextResponse.json({ error: 'Customer name is required' }, { status: 400 });
    }

    const mobile = body.mobile?.trim() ? normalizeIndianPhone(body.mobile) : '';
    const whatsappNumber = body.whatsappNumber?.trim()
      ? normalizeIndianPhone(body.whatsappNumber)
      : mobile;

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('customers')
      .update({
        name: body.name.trim(),
        shop_name: body.shopName?.trim() || null,
        mobile,
        whatsapp_number: whatsappNumber,
        address: body.address?.trim() || null,
        notes: body.notes?.trim() || null,
        is_active: body.isActive ?? true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('business_id', ctx.businessId)
      .select('*')
      .single();

    if (error || !data) {
      return NextResponse.json({ error: error?.message ?? 'Failed to update customer' }, { status: 400 });
    }
    return NextResponse.json({ customer: data });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Invalid update' }, { status: 400 });
  }
}
