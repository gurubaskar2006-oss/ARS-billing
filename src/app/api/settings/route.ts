import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { normalizeIndianPhone } from '@/lib/financial/phone';

export async function PATCH(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role !== 'owner' && ctx.role !== 'manager') {
    return NextResponse.json({ error: 'Only owners or managers can update settings' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      businessName: string;
      ownerName: string;
      contactNumber: string;
      whatsappNumber: string;
      email?: string;
      address: string;
      invoicePrefix: string;
      onionInvoicePrefix?: string;
      functionInvoicePrefix?: string;
      defaultBillLayout?: 'compact' | 'full_catalogue';
      receiptPrefix: string;
      invoiceFooter?: string;
      showPoweredBy: boolean;
      stockTrackingEnabled: boolean;
      defaultLowStockThreshold: number;
      gstin?: string;
      taxEnabled: boolean;
      defaultTaxRateBps: number;
    };

    const contactNumber = normalizeIndianPhone(body.contactNumber);
    const whatsappNumber = normalizeIndianPhone(body.whatsappNumber);

    const supabase = await createClient();

    const [{ error: bizErr }, { error: setErr }] = await Promise.all([
      supabase
        .from('businesses')
        .update({
          name: body.businessName.trim(),
          owner_name: body.ownerName.trim(),
          contact_number: contactNumber,
          whatsapp_number: whatsappNumber,
          email: body.email?.trim() || null,
          address: body.address.trim(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', ctx.businessId),
      supabase
        .from('business_settings')
        .update({
          invoice_prefix: body.invoicePrefix.trim().toUpperCase(),
          onion_invoice_prefix: (body.onionInvoicePrefix?.trim() || 'ON').toUpperCase(),
          function_invoice_prefix: (body.functionInvoicePrefix?.trim() || 'FN').toUpperCase(),
          default_bill_layout: body.defaultBillLayout === 'full_catalogue' ? 'full_catalogue' : 'compact',
          receipt_prefix: body.receiptPrefix.trim().toUpperCase(),
          invoice_footer: body.invoiceFooter?.trim() || null,
          show_powered_by: body.showPoweredBy,
          stock_tracking_enabled: body.stockTrackingEnabled,
          default_low_stock_threshold: Math.max(0, Math.trunc(body.defaultLowStockThreshold)),
          gstin: body.gstin?.trim().toUpperCase() || null,
          tax_enabled: body.taxEnabled,
          default_tax_rate_bps: body.taxEnabled ? Math.max(0, Math.trunc(body.defaultTaxRateBps)) : 0,
          updated_at: new Date().toISOString(),
        })
        .eq('business_id', ctx.businessId),
    ]);

    if (bizErr || setErr) {
      return NextResponse.json({ error: bizErr?.message ?? setErr?.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Invalid settings' }, { status: 400 });
  }
}
