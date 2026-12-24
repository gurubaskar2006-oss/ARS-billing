import React from 'react';
import { NextResponse } from 'next/server';
import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { InvoicePdfDocument } from '@/components/pdf/InvoicePdf';
import type { Customer, Invoice, InvoiceItem } from '@/types/database';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const supabase = await createClient();

  const { data: invoice, error: invError } = await supabase
    .from('invoices')
    .select('*')
    .eq('id', id)
    .eq('business_id', ctx.businessId)
    .single();

  if (invError || !invoice) {
    return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
  }

  const [{ data: customer }, { data: items }] = await Promise.all([
    supabase
      .from('customers')
      .select('*')
      .eq('id', invoice.customer_id)
      .eq('business_id', ctx.businessId)
      .single(),
    supabase
      .from('invoice_items')
      .select('*')
      .eq('invoice_id', invoice.id)
      .eq('business_id', ctx.businessId)
      .order('created_at', { ascending: true }),
  ]);

  if (!customer) {
    return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
  }

  const pdfBuffer = await renderToBuffer(
    React.createElement(InvoicePdfDocument, {
      business: ctx.business,
      settings: ctx.settings,
      customer: customer as Customer,
      invoice: invoice as Invoice,
      items: (items ?? []) as InvoiceItem[],
    }) as unknown as React.ReactElement<DocumentProps>
  );

  const fileName = `Invoice-${invoice.invoice_number}.pdf`;
  const storagePath = `${ctx.businessId}/invoices/${fileName}`;

  // Persist in private Supabase Storage bucket (best-effort; never block PDF download)
  try {
    const { error: uploadErr } = await supabase.storage
      .from('documents')
      .upload(storagePath, pdfBuffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (!uploadErr) {
      await supabase.from('invoice_documents').insert({
        business_id: ctx.businessId,
        invoice_id: invoice.id,
        storage_path: storagePath,
        file_name: fileName,
        version: 1,
      });
    }
  } catch {
    // Storage bucket might not be provisioned yet in minimal setups
  }

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
