import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { updateSupplierSchema } from '@/lib/validators/schemas';
import { normalizeIndianPhone } from '@/lib/financial/phone';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const supabase = await createClient();
  const [{ data: supplier }, { data: supplies }, { data: payments }, { data: ledger }] =
    await Promise.all([
      supabase.from('suppliers').select('*').eq('id', id).eq('business_id', ctx.businessId).single(),
      supabase
        .from('supplier_supplies')
        .select('*')
        .eq('supplier_id', id)
        .eq('business_id', ctx.businessId)
        .order('supply_date', { ascending: false }),
      supabase
        .from('supplier_payments')
        .select('*')
        .eq('supplier_id', id)
        .eq('business_id', ctx.businessId)
        .order('payment_date', { ascending: false }),
      supabase
        .from('supplier_ledger')
        .select('*')
        .eq('supplier_id', id)
        .eq('business_id', ctx.businessId)
        .order('created_at', { ascending: false }),
    ]);

  if (!supplier) return NextResponse.json({ error: 'Supplier not found' }, { status: 404 });
  return NextResponse.json({
    supplier,
    supplies: supplies ?? [],
    payments: payments ?? [],
    ledger: ledger ?? [],
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role === 'viewer') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { id } = await params;
  const raw = await request.json();
  const parsed = updateSupplierSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid supplier update' },
      { status: 400 }
    );
  }

  try {
    const updateData: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (parsed.data.name !== undefined) updateData.name = parsed.data.name;
    if (parsed.data.businessName !== undefined) updateData.business_name = parsed.data.businessName || null;
    if (parsed.data.mobile !== undefined) {
      updateData.mobile = parsed.data.mobile ? normalizeIndianPhone(parsed.data.mobile) : '';
    }
    if (parsed.data.whatsappNumber !== undefined) {
      updateData.whatsapp_number = parsed.data.whatsappNumber
        ? normalizeIndianPhone(parsed.data.whatsappNumber)
        : '';
    }
    if (parsed.data.address !== undefined) updateData.address = parsed.data.address || null;
    if (parsed.data.notes !== undefined) updateData.notes = parsed.data.notes || null;
    if (parsed.data.isActive !== undefined) updateData.is_active = parsed.data.isActive;

    const supabase = await createClient();
    const { data: supplier, error } = await supabase
      .from('suppliers')
      .update(updateData)
      .eq('id', id)
      .eq('business_id', ctx.businessId)
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ supplier });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update supplier' },
      { status: 400 }
    );
  }
}
