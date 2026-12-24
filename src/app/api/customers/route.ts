import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { customerSchema } from '@/lib/validators/schemas';
import { normalizeIndianPhone } from '@/lib/financial/phone';
import { rupeesToPaise } from '@/lib/financial/money';

export async function GET(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q')?.trim() ?? '';

  const supabase = await createClient();
  let query = supabase
    .from('customers')
    .select('*')
    .eq('business_id', ctx.businessId)
    .order('name', { ascending: true });

  if (q) {
    const safeQ = q.replace(/[%_]/g, '');
    query = query.or(
      `name.ilike.%${safeQ}%,mobile.ilike.%${safeQ}%,shop_name.ilike.%${safeQ}%,customer_code.ilike.%${safeQ}%`
    );
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ customers: data ?? [] });
}

export async function POST(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role === 'viewer') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const body = await request.json();
    const parsed = customerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid customer' }, { status: 400 });
    }

    const mobile = parsed.data.mobile ? normalizeIndianPhone(parsed.data.mobile) : '';
    const whatsappNumber = parsed.data.whatsappNumber
      ? normalizeIndianPhone(parsed.data.whatsappNumber)
      : mobile;

    const rawOpening = parsed.data.openingBalanceRupees
      ? rupeesToPaise(parsed.data.openingBalanceRupees)
      : 0;
    const openingBalancePaise =
      parsed.data.openingBalanceType === 'advance' ? -Math.abs(rawOpening) : Math.abs(rawOpening);

    const supabase = await createClient();

    // Check duplicate mobile warning unless forceConfirm=true or no mobile provided
    if (!body.forceConfirm && mobile) {
      const { data: dup } = await supabase
        .from('customers')
        .select('id, name, mobile')
        .eq('business_id', ctx.businessId)
        .eq('mobile', mobile)
        .limit(1)
        .maybeSingle();

      if (dup) {
        return NextResponse.json(
          {
            duplicateWarning: true,
            existingCustomer: dup,
            error: `A customer "${dup.name}" already uses ${mobile}. Confirm if you still want to create a separate account.`,
          },
          { status: 409 }
        );
      }
    }

    const { data, error } = await supabase.rpc('create_customer_with_opening_balance_tx', {
      p_business_id: ctx.businessId,
      p_user_id: ctx.userId,
      p_name: parsed.data.name,
      p_shop_name: parsed.data.shopName || '',
      p_mobile: mobile,
      p_whatsapp_number: whatsappNumber,
      p_address: parsed.data.address || '',
      p_notes: parsed.data.notes || '',
      p_opening_balance_paise: openingBalancePaise,
    });

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    const { data: customer } = await supabase
      .from('customers')
      .select('*')
      .eq('id', (data as { id: string }).id)
      .single();

    return NextResponse.json({ customer }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Invalid customer data' }, { status: 400 });
  }
}
