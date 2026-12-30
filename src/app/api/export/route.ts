import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';

const PAGE_SIZE = 1000;

async function fetchAllRows<T>(
  supabase: Awaited<ReturnType<typeof createClient>>,
  table: string,
  businessId: string
): Promise<T[]> {
  const rows: T[] = [];
  let from = 0;

  while (true) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq('business_id', businessId)
      .range(from, to);

    if (error) {
      throw new Error(`Failed to export "${table}": ${error.message}`);
    }

    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return rows;
}

async function fetchOptionalRows<T>(
  supabase: Awaited<ReturnType<typeof createClient>>,
  table: string,
  businessId: string
): Promise<T[]> {
  try {
    return await fetchAllRows<T>(supabase, table, businessId);
  } catch {
    return [];
  }
}

/**
 * Complete Versioned Business Backup Export (v2.5 — Paginated, Includes Suppliers)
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

  try {
    const supabase = await createClient();

    const [
      customers,
      products,
      invoices,
      invoiceItems,
      payments,
      ledger,
      inventoryMovements,
      priceHistory,
      customerProductPrices,
      idempotencyKeys,
      suppliers,
      supplierSupplies,
      supplierPayments,
      supplierLedger,
    ] = await Promise.all([
      fetchAllRows(supabase, 'customers', ctx.businessId),
      fetchAllRows(supabase, 'products', ctx.businessId),
      fetchAllRows(supabase, 'invoices', ctx.businessId),
      fetchAllRows(supabase, 'invoice_items', ctx.businessId),
      fetchAllRows(supabase, 'payments', ctx.businessId),
      fetchAllRows(supabase, 'customer_ledger', ctx.businessId),
      fetchAllRows(supabase, 'inventory_movements', ctx.businessId),
      fetchAllRows(supabase, 'product_price_history', ctx.businessId),
      fetchAllRows(supabase, 'customer_product_prices', ctx.businessId),
      fetchAllRows(supabase, 'idempotency_keys', ctx.businessId),
      fetchOptionalRows(supabase, 'suppliers', ctx.businessId),
      fetchOptionalRows(supabase, 'supplier_supplies', ctx.businessId),
      fetchOptionalRows(supabase, 'supplier_payments', ctx.businessId),
      fetchOptionalRows(supabase, 'supplier_ledger', ctx.businessId),
    ]);

    const records = {
      business: ctx.business,
      settings: ctx.settings,
      customers,
      products,
      invoices,
      invoice_items: invoiceItems,
      payments,
      customer_ledger: ledger,
      inventory_movements: inventoryMovements,
      product_price_history: priceHistory,
      customer_product_prices: customerProductPrices,
      idempotency_keys: idempotencyKeys,
      suppliers,
      supplier_supplies: supplierSupplies,
      supplier_payments: supplierPayments,
      supplier_ledger: supplierLedger,
    };

    const counts = {
      customers: customers.length,
      products: products.length,
      invoices: invoices.length,
      invoice_items: invoiceItems.length,
      payments: payments.length,
      customer_ledger: ledger.length,
      inventory_movements: inventoryMovements.length,
      product_price_history: priceHistory.length,
      customer_product_prices: customerProductPrices.length,
      idempotency_keys: idempotencyKeys.length,
      suppliers: suppliers.length,
      supplier_supplies: supplierSupplies.length,
      supplier_payments: supplierPayments.length,
      supplier_ledger: supplierLedger.length,
    };

    const serializedRecords = JSON.stringify(records);
    const checksumSha256 = crypto.createHash('sha256').update(serializedRecords).digest('hex');

    const payload = {
      backupVersion: '2.5',
      schemaVersion: '0011',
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
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Backup export failed' },
      { status: 500 }
    );
  }
}
