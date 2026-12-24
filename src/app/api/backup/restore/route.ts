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
 * Owner-only safe Backup Validation & Non-Destructive Restoration Endpoint.
 * - Supports `dryRun: true` (default) for preview & checksum verification.
 * - Never deletes or overwrites production financial rows silently.
 * - Uses `onConflict` + `ignoreDuplicates: true` to safely restore missing rows only.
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

    // Verify integrity checksum if present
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

    // Safe non-destructive restore in dependency order (missing records only; no deletes!)
    const supabase = await createClient();
    const restoreOrder: Array<{
      table: keyof typeof counts;
      conflict?: string;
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

    const results: Record<string, { attempted: number; error?: string }> = {};
    for (const step of restoreOrder) {
      const rows = env.records[step.table].map((row) => ({
        ...row,
        business_id: ctx.businessId,
      }));
      if (rows.length === 0) {
        results[step.table] = { attempted: 0 };
        continue;
      }
      const { error } = await supabase
        .from(step.table)
        .upsert(rows, { onConflict: step.conflict, ignoreDuplicates: true });
      if (error) {
        results[step.table] = { attempted: rows.length, error: error.message };
        return NextResponse.json(
          {
            error: `Restore paused at "${step.table}": ${error.message}. No existing records were deleted.`,
            results,
          },
          { status: 400 }
        );
      }
      results[step.table] = { attempted: rows.length };
    }

    return NextResponse.json({
      dryRun: false,
      restored: true,
      integrityValid,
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
