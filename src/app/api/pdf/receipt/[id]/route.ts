import React from 'react';
import { NextResponse } from 'next/server';
import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { ReceiptPdfDocument } from '@/components/pdf/ReceiptPdf';
import type { Customer, Payment } from '@/types/database';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const supabase = await createClient();

  const { data: payment, error } = await supabase
    .from('payments')
    .select('*')
    .eq('id', id)
    .eq('business_id', ctx.businessId)
    .single();

  if (error || !payment) {
    return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
  }

  const { data: customer } = await supabase
    .from('customers')
    .select('*')
    .eq('id', payment.customer_id)
    .eq('business_id', ctx.businessId)
    .single();

  if (!customer) {
    return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
  }

  const pdfBuffer = await renderToBuffer(
    React.createElement(ReceiptPdfDocument, {
      business: ctx.business,
      settings: ctx.settings,
      customer: customer as Customer,
      payment: payment as Payment,
    }) as unknown as React.ReactElement<DocumentProps>
  );

  const fileName = `Receipt-${payment.receipt_number}.pdf`;
  const storagePath = `${ctx.businessId}/receipts/${fileName}`;

  try {
    const { error: uploadErr } = await supabase.storage
      .from('documents')
      .upload(storagePath, pdfBuffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (!uploadErr) {
      await supabase.from('payment_documents').insert({
        business_id: ctx.businessId,
        payment_id: payment.id,
        storage_path: storagePath,
        file_name: fileName,
        version: 1,
      });
    }
  } catch {
    // Best-effort storage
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
