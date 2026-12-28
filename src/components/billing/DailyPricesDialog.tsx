'use client';

import * as React from 'react';
import { toast } from 'sonner';
import { IndianRupee, CheckCircle2, Clock, AlertTriangle } from 'lucide-react';
import { GlassButton, GlassDialog } from '@/components/glass';
import { formatINR, paiseToRupeesNumber, rupeesToPaise } from '@/lib/financial/money';
import { formatBusinessDateTime } from '@/lib/financial/date';
import {
  isSuspiciousLegacySackRate,
  matchCanonicalOnionProduct,
} from '@/lib/catalogue/onion-products';
import type { Product } from '@/types/database';

function sanitizeDecimal(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  return parts.length <= 2 ? cleaned : `${parts[0]}.${parts.slice(1).join('')}`;
}

export function DailyPricesDialog({
  open,
  onOpenChange,
  products,
  lastUpdatedMap,
  timezone,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: Product[];
  lastUpdatedMap: Record<string, string>;
  timezone: string;
  onSaved: (updatedProducts: Product[]) => void;
}) {
  const [inputs, setInputs] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);

  const getDisplayInput = (p: Product) => {
    if (p.id in inputs) return inputs[p.id];
    // Never prefill a legacy per-sack price (e.g. ₹2,400/sack) as a ₹/kg price!
    if (isSuspiciousLegacySackRate(p.current_price_paise, p.unit, p.pricing_basis)) {
      return '';
    }
    return p.current_price_paise > 0 ? String(paiseToRupeesNumber(p.current_price_paise)) : '';
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) setInputs({});
    onOpenChange(nextOpen);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const updates: Array<{ productId: string; priceRupees: string }> = [];

    for (const p of products) {
      const val = getDisplayInput(p).trim();
      const canon = matchCanonicalOnionProduct(p);
      const label = canon?.displayName ?? p.name;
      if (!val) {
        toast.error(`Please enter today's ₹/kg price for "${label}".`);
        return;
      }
      let paise = 0;
      try {
        paise = rupeesToPaise(val);
      } catch {
        toast.error(`Invalid ₹/kg price format for "${label}".`);
        return;
      }
      if (paise <= 0) {
        toast.error(`Price for "${label}" must be greater than ₹0/kg.`);
        return;
      }
      updates.push({ productId: p.id, priceRupees: val });
    }

    setSaving(true);
    try {
      const res = await fetch('/api/products/prices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          updates,
          defaultReason: 'Daily per-kg onion rate update',
        }),
      });
      const data = (await res.json()) as { updated_count?: number; error?: string };
      if (!res.ok) {
        toast.error(data.error ?? 'Failed to save daily per-kg prices.');
        return;
      }

      const nowIso = new Date().toISOString();
      const updatedProducts = products.map((p) => {
        const upd = updates.find((u) => u.productId === p.id);
        if (!upd) return p;
        return {
          ...p,
          current_price_paise: rupeesToPaise(upd.priceRupees),
          pricing_basis: 'per_kg' as const,
          updated_at: nowIso,
        };
      });

      toast.success(
        data.updated_count
          ? `Updated ${data.updated_count} daily ₹/kg rate(s). Customer-specific & past bills remain unchanged.`
          : 'Daily ₹/kg rates confirmed for today.'
      );
      onSaved(updatedProducts);
      setInputs({});
      onOpenChange(false);
    } catch {
      toast.error('Network error while saving daily prices.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <GlassDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Update Daily Onion Prices (₹/kg)"
      description="Enter today's selling rate per kilogram for the 3 active onion varieties. Legacy per-sack rates are never converted automatically."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="divide-y divide-[var(--glass-border)] rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]">
          {products.map((p) => {
            const canon = matchCanonicalOnionProduct(p);
            const displayName = canon?.displayName ?? p.name;
            const tamil = canon?.tamilName ?? p.tamil_name ?? '';
            const lastUpdated = lastUpdatedMap[p.id] || p.updated_at;
            const legacySack = isSuspiciousLegacySackRate(
              p.current_price_paise,
              p.unit,
              p.pricing_basis
            );

            return (
              <div
                key={p.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-[var(--text-primary)]">{displayName}</span>
                    <span className="rounded bg-[var(--accent-tint)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-primary)]">
                      ₹/kg
                    </span>
                  </div>
                  {tamil && <p className="text-xs text-[var(--text-secondary)]">{tamil}</p>}
                  {legacySack ? (
                    <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--status-warning)]">
                      <AlertTriangle className="h-3 w-3" />
                      Legacy rate ({formatINR(p.current_price_paise)}/{p.unit}) — enter new ₹/kg rate
                    </p>
                  ) : (
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                      <Clock className="h-3 w-3" />
                      Current:{' '}
                      <strong className="text-[var(--text-secondary)]">
                        {p.current_price_paise > 0 ? `${formatINR(p.current_price_paise)}/kg` : 'Set Price'}
                      </strong>
                      {lastUpdated && ` · ${formatBusinessDateTime(lastUpdated, timezone)}`}
                    </p>
                  )}
                </div>

                <div className="sm:w-40 shrink-0">
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-[var(--text-secondary)]">
                      ₹
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      aria-label={`Price per kg for ${displayName}`}
                      placeholder="e.g. 45"
                      value={getDisplayInput(p)}
                      onChange={(e) =>
                        setInputs((prev) => ({
                          ...prev,
                          [p.id]: sanitizeDecimal(e.target.value),
                        }))
                      }
                      className="w-full min-h-11 rounded-lg border border-[var(--glass-border)] bg-[var(--bg-elevated)] pl-7 pr-9 text-right text-base font-bold text-[var(--text-primary)] tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                    />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[var(--text-muted)]">
                      /kg
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
            <IndianRupee className="h-3.5 w-3.5" />
            Manual rates on an active unsaved bill are never overwritten.
          </span>
          <div className="flex gap-2">
            <GlassButton type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit" loading={saving}>
              <CheckCircle2 className="h-4 w-4" />
              Save Prices
            </GlassButton>
          </div>
        </div>
      </form>
    </GlassDialog>
  );
}
