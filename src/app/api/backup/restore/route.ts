import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getApiBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';

const backupEnvelopeSchema = z.object({
  backupVersion: z.string(),
  schemaVersion: z.string().optional(),
  exportedAt: z.string(),
  businessId: z.string().uuid(),
  counts: z.record(z.string(), z.number().int().nonnegative()).optional(),
  integrity: z
    .object({
      algorithm: z.literal('sha256'),
      checksum: z.string().min(32),
    })
    .optional(),
  records: z.object({
    business: z.record(z.string(), z.unknown()).optional(),
    settings: z.record(z.string(), z.unknown()).optional(),
    customers: z.array(z.record(z.string(), z.unknown())).default([]),
    products: z.array(z.record(z.string(), z.unknown())).default([]),
    invoices: z.array(z.record(z.string(), z.unknown())).default([]),
    invoice_items: z.array(z.record(z.string(), z.unknown())).default([]),
    payments: z.array(z.record(z.string(), z.unknown())).default([]),
    customer_ledger: z.array(z.record(z.string(), z.unknown())).default([]),
    inventory_movements: z.array(z.record(z.string(), z.unknown())).default([]),
    product_price_history: z.array(z.record(z.string(), z.unknown())).default([]),
    customer_product_prices: z.array(z.record(z.string(), z.unknown())).default([]),
    idempotency_keys: z.array(z.record(z.string(), z.unknown())).default([]),
  }),
});

/**
 * Owner-only Safe Backup Validation & Non-Destructive Restoration Endpoint (v2.1).
 * - Rejects ANY row whose `business_id` does not match the authenticated business.
 * - Supports `dryRun: true` (default) for preview & checksum verification.
 * - Accurately reports `inserted`, `skipped`, and `failed` counts per table.
 * - Safely bumps invoice/receipt sequence numbers forward if backup sequence is higher
 *   so new bills never collide with restored bill numbers.
 */
export async function POST(request: Request) {
  const ctx = await getApiBusinessContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (ctx.role !== 'owner') {
    return NextResponse.json({ error: 'Only the business owner can restore backups' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      backup: unknown;
      dryRun?: boolean;
      confirmed?: boolean;
    };

    const parsed = backupEnvelopeSchema.safeParse(body.backup);
    if (!parsed.success) {
      return NextResponse.json(
        { error: `Invalid backup format: ${parsed.error.issues[0]?.message ?? 'Malformed JSON'}` },
        { status: 400 }
      );
    }

    const env = parsed.data;
    if (env.businessId !== ctx.businessId) {
      return NextResponse.json(
        {
          error:
            'Ownership mismatch: this backup belongs to a different business account and cannot be restored here.',
        },
        { status: 403 }
      );
    }

    // Strict row-level business ownership check BEFORE doing any writes
    const tableNames = [
      'customers',
      'products',
      'customer_product_prices',
      'product_price_history',
      'invoices',
      'invoice_items',
      'payments',
      'customer_ledger',
      'inventory_movements',
      'idempotency_keys',
    ] as const;

    for (const table of tableNames) {
      for (const row of env.records[table]) {
        if ('business_id' in row && row.business_id !== ctx.businessId) {
          return NextResponse.json(
            {
              error: `Security check failed: a record in "${table}" belongs to another business (${String(row.business_id)}).`,
            },
            { status: 403 }
          );
        }
      }
    }

    // Verify SHA-256 integrity checksum if present
    let integrityValid: boolean | null = null;
    if (env.integrity?.checksum) {
      const computed = crypto
        .createHash('sha256')
        .update(JSON.stringify(env.records))
        .digest('hex');
      integrityValid = computed === env.integrity.checksum;
      if (!integrityValid) {
        return NextResponse.json(
          { error: 'Backup integrity checksum failed. The file may have been modified or corrupted.' },
          { status: 400 }
        );
      }
    }

    const counts = {
      customers: env.records.customers.length,
      products: env.records.products.length,
      invoices: env.records.invoices.length,
      invoice_items: env.records.invoice_items.length,
      payments: env.records.payments.length,
      customer_ledger: env.records.customer_ledger.length,
      inventory_movements: env.records.inventory_movements.length,
      product_price_history: env.records.product_price_history.length,
      customer_product_prices: env.records.customer_product_prices.length,
      idempotency_keys: env.records.idempotency_keys.length,
    };

    const dryRun = body.dryRun !== false;
    if (dryRun || !body.confirmed) {
      return NextResponse.json({
        dryRun: true,
        backupVersion: env.backupVersion,
        schemaVersion: env.schemaVersion ?? 'legacy',
        exportedAt: env.exportedAt,
        integrityValid,
        counts,
      });
    }

    const supabase = await createClient();
    const restoreOrder: Array<{
      table: (typeof tableNames)[number];
      conflict: string;
    }> = [
      { table: 'customers', conflict: 'id' },
      { table: 'products', conflict: 'id' },
      { table: 'customer_product_prices', conflict: 'id' },
      { table: 'product_price_history', conflict: 'id' },
      { table: 'invoices', conflict: 'id' },
      { table: 'invoice_items', conflict: 'id' },
      { table: 'payments', conflict: 'id' },
      { table: 'customer_ledger', conflict: 'id' },
      { table: 'inventory_movements', conflict: 'id' },
      { table: 'idempotency_keys', conflict: 'business_id,idempotency_key' },
    ];

    const results: Record<
      string,
      { attempted: number; inserted: number; skipped: number; error?: string }
    > = {};

    for (const step of restoreOrder) {
      const rows = env.records[step.table].map((row) => ({
        ...row,
        business_id: ctx.businessId,
      }));
      if (rows.length === 0) {
        results[step.table] = { attempted: 0, inserted: 0, skipped: 0 };
        continue;
      }

      const { count: beforeCount } = await supabase
        .from(step.table)
        .select('*', { count: 'exact', head: true })
        .eq('business_id', ctx.businessId);

      const { error } = await supabase
        .from(step.table)
        .upsert(rows, { onConflict: step.conflict, ignoreDuplicates: true });

      if (error) {
        results[step.table] = {
          attempted: rows.length,
          inserted: 0,
          skipped: 0,
          error: error.message,
        };
        return NextResponse.json(
          {
            error: `Restore paused at "${step.table}": ${error.message}. No existing records were deleted.`,
            results,
          },
          { status: 400 }
        );
      }

      const { count: afterCount } = await supabase
        .from(step.table)
        .select('*', { count: 'exact', head: true })
        .eq('business_id', ctx.businessId);

      const inserted = Math.max(0, (afterCount ?? 0) - (beforeCount ?? 0));
      results[step.table] = {
        attempted: rows.length,
        inserted,
        skipped: Math.max(0, rows.length - inserted),
      };
    }

    // Forward-only sequence recovery: ensure next invoice/receipt sequence never regresses
    let sequenceUpdated = false;
    if (env.records.settings) {
      const s = env.records.settings;
      const nextOnion = Math.max(
        ctx.settings.next_onion_seq ?? 1,
        typeof s.next_onion_seq === 'number' ? s.next_onion_seq : 1
      );
      const nextFn = Math.max(
        ctx.settings.next_function_seq ?? 1,
        typeof s.next_function_seq === 'number' ? s.next_function_seq : 1
      );
      const nextInv = Math.max(
        ctx.settings.next_invoice_seq ?? 1,
        typeof s.next_invoice_seq === 'number' ? s.next_invoice_seq : 1
      );
      const nextRec = Math.max(
        ctx.settings.next_receipt_seq ?? 1,
        typeof s.next_receipt_seq === 'number' ? s.next_receipt_seq : 1
      );

      const { error: seqErr } = await supabase
        .from('business_settings')
        .update({
          next_onion_seq: nextOnion,
          next_function_seq: nextFn,
          next_invoice_seq: nextInv,
          next_receipt_seq: nextRec,
          updated_at: new Date().toISOString(),
        })
        .eq('business_id', ctx.businessId);

      sequenceUpdated = !seqErr;
    }

    return NextResponse.json({
      dryRun: false,
      restored: true,
      integrityValid,
      sequenceUpdated,
      counts,
      results,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to parse backup file' },
      { status: 400 }
    );
  }
}
