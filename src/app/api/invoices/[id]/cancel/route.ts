import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { cancelInvoiceSchema } from '@/lib/validators/schemas';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role !== 'owner' && ctx.role !== 'manager') {
    return NextResponse.json({ error: 'Only owners or managers can cancel posted invoices' }, { status: 403 });
  }

  const { id } = await context.params;
  const body = await request.json();
  const parsed = cancelInvoiceSchema.safeParse({ invoiceId: id, reason: body.reason });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Cancellation reason is required' },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('cancel_invoice_tx', {
    p_business_id: ctx.businessId,
    p_user_id: ctx.userId,
    p_invoice_id: id,
    p_reason: parsed.data.reason,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(data);
}
