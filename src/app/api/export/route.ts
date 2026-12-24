import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';

/**
 * Complete Versioned Business Backup Export (v2.0)
 *
 * Includes all business-owned records needed for full financial recovery.
 * NEVER includes auth secrets, service role keys, or access tokens.
 */
export async function GET() {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role !== 'owner' && ctx.role !== 'manager') {
    return NextResponse.json({ error: 'Only owners or managers can export backups' }, { status: 403 });
  }

  const supabase = await createClient();

  const [
    { data: customers },
    { data: products },
    { data: invoices },
    { data: invoiceItems },
    { data: payments },
    { data: ledger },
    { data: inventoryMovements },
    { data: priceHistory },
    { data: customerProductPrices },
    { data: idempotencyKeys },
  ] = await Promise.all([
    supabase.from('customers').select('*').eq('business_id', ctx.businessId),
    supabase.from('products').select('*').eq('business_id', ctx.businessId),
    supabase.from('invoices').select('*').eq('business_id', ctx.businessId),
    supabase.from('invoice_items').select('*').eq('business_id', ctx.businessId),
    supabase.from('payments').select('*').eq('business_id', ctx.businessId),
    supabase.from('customer_ledger').select('*').eq('business_id', ctx.businessId),
    supabase.from('inventory_movements').select('*').eq('business_id', ctx.businessId),
    supabase.from('product_price_history').select('*').eq('business_id', ctx.businessId),
    supabase.from('customer_product_prices').select('*').eq('business_id', ctx.businessId),
    supabase.from('idempotency_keys').select('*').eq('business_id', ctx.businessId),
  ]);

  const records = {
    business: ctx.business,
    settings: ctx.settings,
    customers: customers ?? [],
    products: products ?? [],
    invoices: invoices ?? [],
    invoice_items: invoiceItems ?? [],
    payments: payments ?? [],
    customer_ledger: ledger ?? [],
    inventory_movements: inventoryMovements ?? [],
    product_price_history: priceHistory ?? [],
    customer_product_prices: customerProductPrices ?? [],
    idempotency_keys: idempotencyKeys ?? [],
  };

  const counts = {
    customers: records.customers.length,
    products: records.products.length,
    invoices: records.invoices.length,
    invoice_items: records.invoice_items.length,
    payments: records.payments.length,
    customer_ledger: records.customer_ledger.length,
    inventory_movements: records.inventory_movements.length,
    product_price_history: records.product_price_history.length,
    customer_product_prices: records.customer_product_prices.length,
    idempotency_keys: records.idempotency_keys.length,
  };

  const serializedRecords = JSON.stringify(records);
  const checksumSha256 = crypto.createHash('sha256').update(serializedRecords).digest('hex');

  const payload = {
    backupVersion: '2.0',
    schemaVersion: '0006',
    exportedAt: new Date().toISOString(),
    businessId: ctx.businessId,
    counts,
    integrity: {
      algorithm: 'sha256',
      checksum: checksumSha256,
    },
    records,
  };

  const dateTag = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="tradeflow-backup-${ctx.businessId.slice(0, 8)}-${dateTag}.json"`,
    },
  });
}
