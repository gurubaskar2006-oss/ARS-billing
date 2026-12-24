import React from 'react';
import { NextResponse } from 'next/server';
import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { StatementPdfDocument } from '@/components/pdf/StatementPdf';
import type { Customer, CustomerLedgerEntry } from '@/types/database';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const supabase = await createClient();

  const [{ data: customer }, { data: ledger }] = await Promise.all([
    supabase.from('customers').select('*').eq('id', id).eq('business_id', ctx.businessId).single(),
    supabase
      .from('customer_ledger')
      .select('*')
      .eq('customer_id', id)
      .eq('business_id', ctx.businessId)
      .order('created_at', { ascending: true }),
  ]);

  if (!customer) {
    return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
  }

  const pdfBuffer = await renderToBuffer(
    React.createElement(StatementPdfDocument, {
      business: ctx.business,
      settings: ctx.settings,
      customer: customer as Customer,
      ledger: (ledger ?? []) as CustomerLedgerEntry[],
    }) as unknown as React.ReactElement<DocumentProps>
  );

  const fileName = `Statement-${customer.customer_code}.pdf`;

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
