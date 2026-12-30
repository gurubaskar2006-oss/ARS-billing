import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { supplierSchema } from '@/lib/validators/schemas';
import { normalizeIndianPhone } from '@/lib/financial/phone';
import { rupeesToPaise } from '@/lib/financial/money';

export async function GET() {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('suppliers')
    .select('*')
    .eq('business_id', ctx.businessId)
    .order('name', { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ suppliers: data ?? [] });
}

export async function POST(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role === 'viewer') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const raw = await request.json();
    const parsed = supplierSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid supplier data' },
        { status: 400 }
      );
    }

    const mobile = parsed.data.mobile ? normalizeIndianPhone(parsed.data.mobile) : '';
    const whatsapp = parsed.data.whatsappNumber
      ? normalizeIndianPhone(parsed.data.whatsappNumber)
      : mobile;

    const rawOpening = parsed.data.openingBalanceRupees
      ? rupeesToPaise(parsed.data.openingBalanceRupees)
      : 0;
    const openingPaise =
      parsed.data.openingBalanceType === 'advance' ? -Math.abs(rawOpening) : Math.abs(rawOpening);

    const supabase = await createClient();
    const { data, error } = await supabase.rpc('create_supplier_with_opening_balance_tx', {
      p_business_id: ctx.businessId,
      p_user_id: ctx.userId,
      p_name: parsed.data.name,
      p_business_name: parsed.data.businessName || '',
      p_mobile: mobile,
      p_whatsapp_number: whatsapp,
      p_address: parsed.data.address || '',
      p_notes: parsed.data.notes || '',
      p_opening_balance_paise: openingPaise,
      p_opening_date: parsed.data.openingBalanceDate || null,
    });

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    const { data: supplier } = await supabase
      .from('suppliers')
      .select('*')
      .eq('id', (data as { id: string }).id)
      .single();

    return NextResponse.json({ supplier }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create supplier' },
      { status: 400 }
    );
  }
}
