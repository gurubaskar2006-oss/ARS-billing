'use client';

import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  Boxes,
  Plus,
  AlertTriangle,
  History,
  CheckCircle2,
  Scale,
  Search,
  PartyPopper,
  ShoppingBasket,
  SlidersHorizontal,
} from 'lucide-react';
import {
  GlassButton,
  GlassCard,
  GlassDialog,
  GlassInput,
  GlassSelect,
} from '@/components/glass';
import { formatBusinessDateTime } from '@/lib/financial/date';
import { formatINR, parseQuantityToMilli } from '@/lib/financial/money';
import {
  getTodayIstDateKey,
  isSuspiciousLegacySackRate,
  selectCanonicalSingleOnionProduct,
} from '@/lib/catalogue/onion-products';
import {
  DEFAULT_ONION_LOW_STOCK_THRESHOLD_MILLI,
  computeTodaySoldMilli,
  formatKgFromMilli,
  getMovementTypeLabel,
  getOnionStockState,
} from '@/lib/inventory/stock-math';
import type { InventoryMovement, Product } from '@/types/database';

interface MovementWithMeta extends InventoryMovement {
  products?: {
    name: string;
    tamil_name?: string | null;
    product_code: string;
    unit: string;
    stock_unit?: string;
  } | null;
  invoices?: { invoice_number: string } | null;
}

type StockFormMode = 'stock_received' | 'damaged_stock' | 'spoiled_stock' | 'set_balance' | 'reconciliation';

function toLocalDateTimeInput(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function InventoryClient({
  initialProducts,
  initialMovements,
  timezone,
}: {
  initialProducts: Product[];
  initialMovements: MovementWithMeta[];
  timezone: string;
}) {
  const [products, setProducts] = React.useState<Product[]>(initialProducts);
  const [movements, setMovements] = React.useState<MovementWithMeta[]>(initialMovements);
  const [activeTab, setActiveTab] = React.useState<'onion' | 'function'>('onion');

  // Stock adjustment / reconciliation dialog
  const [modalOpen, setModalOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [formProductId, setFormProductId] = React.useState('');
  const [formMode, setFormMode] = React.useState<StockFormMode>('stock_received');
  const [formWeightKg, setFormWeightKg] = React.useState('');
  const [formBags, setFormBags] = React.useState('');
  const [formReason, setFormReason] = React.useState('');
  const [formDateTime, setFormDateTime] = React.useState(() => toLocalDateTimeInput());

  // Low-stock threshold editor dialog
  const [thresholdProduct, setThresholdProduct] = React.useState<Product | null>(null);
  const [thresholdValueKg, setThresholdValueKg] = React.useState('');
  const [savingThreshold, setSavingThreshold] = React.useState(false);

  // Movement history filters
  const [historyProductFilter, setHistoryProductFilter] = React.useState('all');
  const [historyTypeFilter, setHistoryTypeFilter] = React.useState('all');
  const [historyDateFilter, setHistoryDateFilter] = React.useState('');

  // Function stock filters
  const [fnSearch, setFnSearch] = React.useState('');
  const [fnCategory, setFnCategory] = React.useState('all');
  const [showUntracked, setShowUntracked] = React.useState(false);

  // Single canonical Onion product (English-only; preserves historical rows in DB)
  const onionProducts = React.useMemo(() => {
    const single = selectCanonicalSingleOnionProduct(products);
    return single ? [single] : [];
  }, [products]);
  const onionProductIds = React.useMemo(() => new Set(onionProducts.map((p) => p.id)), [onionProducts]);

  // Function stock (excludes the 3 canonical onion varieties)
  const functionProducts = React.useMemo(
    () => products.filter((p) => p.is_active && !onionProductIds.has(p.id)),
    [products, onionProductIds]
  );

  const filteredFunctionProducts = React.useMemo(() => {
    const q = fnSearch.trim().toLowerCase();
    return functionProducts.filter((p) => {
      if (!showUntracked && !p.track_inventory) return false;
      if (fnCategory !== 'all' && (p.category ?? 'other') !== fnCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.tamil_name ?? '').toLowerCase().includes(q)
      );
    });
  }, [functionProducts, fnSearch, fnCategory, showUntracked]);

  const todayIstKey = React.useMemo(() => getTodayIstDateKey(), []);

  const totalOnionStockMilli = React.useMemo(
    () =>
      onionProducts.reduce((sum, p) => {
        if (!p.stock_reconciled) return sum;
        return sum + (p.current_stock_milli ?? 0);
      }, 0),
    [onionProducts]
  );

  const onionMovements = React.useMemo(
    () => movements.filter((m) => onionProductIds.has(m.product_id)),
    [movements, onionProductIds]
  );

  const todaySoldMilli = React.useMemo(
    () => computeTodaySoldMilli(onionMovements, todayIstKey),
    [onionMovements, todayIstKey]
  );

  const unreconciledCount = onionProducts.filter((p) => !p.stock_reconciled).length;
  const negativeOnionProducts = onionProducts.filter((p) => getOnionStockState(p) === 'negative');
  const lowOnionProducts = onionProducts.filter((p) => getOnionStockState(p) === 'low');

  const filteredMovements = React.useMemo(() => {
    const pool = activeTab === 'onion' ? onionMovements : movements.filter((m) => !onionProductIds.has(m.product_id));
    return pool.filter((m) => {
      if (historyProductFilter !== 'all' && m.product_id !== historyProductFilter) return false;
      if (historyTypeFilter !== 'all' && m.movement_type !== historyTypeFilter) return false;
      if (historyDateFilter) {
        const dKey = new Intl.DateTimeFormat('en-CA', {
          timeZone: timezone || 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date(m.created_at));
        if (dKey !== historyDateFilter) return false;
      }
      return true;
    });
  }, [activeTab, onionMovements, movements, onionProductIds, historyProductFilter, historyTypeFilter, historyDateFilter, timezone]);

  const refresh = async () => {
    const res = await fetch('/api/inventory');
    if (res.ok) {
      const data = (await res.json()) as { products: Product[]; movements: MovementWithMeta[] };
      setProducts(data.products);
      setMovements(data.movements);
    }
  };

  const openStockDialog = (product: Product, mode: StockFormMode) => {
    setFormProductId(product.id);
    setFormMode(mode);
    setFormWeightKg(
      mode === 'set_balance' && product.stock_reconciled
        ? formatKgFromMilli(product.current_stock_milli ?? 0)
        : ''
    );
    setFormBags('');
    setFormReason('');
    setFormDateTime(toLocalDateTimeInput());
    setModalOpen(true);
  };

  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    const weightMilli = parseQuantityToMilli(formWeightKg);
    if (formMode === 'reconciliation' || formMode === 'set_balance') {
      if (formWeightKg.trim() === '' || Number.isNaN(weightMilli) || weightMilli < 0) {
        toast.error('Enter a valid non-negative weight in kilograms');
        return;
      }
    } else if (weightMilli <= 0) {
      toast.error('Enter a valid weight greater than 0 kg');
      return;
    }

    const parsedBags = formBags.trim() ? parseInt(formBags, 10) : null;
    if (formBags.trim() && (!parsedBags || parsedBags <= 0)) {
      toast.error('Bag count must be a positive whole number');
      return;
    }

    const movementType = formMode === 'set_balance' ? 'manual_adjustment' : formMode;
    const mode = formMode === 'set_balance' ? 'set_balance' : 'delta';

    setSubmitting(true);
    try {
      const res = await fetch('/api/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: formProductId,
          movementType,
          weightMilli,
          mode,
          bagCount: parsedBags,
          reason: formReason.trim() || undefined,
          occurredAt: formDateTime ? new Date(formDateTime).toISOString() : undefined,
        }),
      });
      const data = (await res.json()) as { error?: string; is_negative?: boolean };
      if (!res.ok) {
        toast.error(data.error ?? 'Failed to update stock');
        return;
      }
      if (formMode === 'reconciliation') {
        toast.success('Opening kilogram stock reconciled successfully.');
      } else if (data.is_negative) {
        toast.warning('Stock saved. Balance is now negative — please verify physical stock.');
      } else {
        toast.success('Stock updated successfully.');
      }
      setModalOpen(false);
      await refresh();
    } catch {
      toast.error('Network error while updating stock.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleTracking = async (p: Product) => {
    const res = await fetch('/api/inventory', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: p.id, trackInventory: !p.track_inventory }),
    });
    if (res.ok) {
      toast.success(`Tracking ${!p.track_inventory ? 'enabled' : 'disabled'} for ${p.name}`);
      await refresh();
    } else {
      toast.error('Could not update tracking status');
    }
  };

  const handleSaveThreshold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!thresholdProduct) return;
    const kg = parseFloat(thresholdValueKg);
    if (Number.isNaN(kg) || kg < 0) {
      toast.error('Enter a valid non-negative threshold in kg');
      return;
    }
    setSavingThreshold(true);
    try {
      const res = await fetch('/api/inventory', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: thresholdProduct.id, lowStockThresholdKg: kg }),
      });
      if (!res.ok) {
        toast.error('Could not save threshold');
        return;
      }
      toast.success(`Low-stock alert updated to ${kg} kg`);
      setThresholdProduct(null);
      await refresh();
    } finally {
      setSavingThreshold(false);
    }
  };

  const selectedModalProduct = products.find((p) => p.id === formProductId);

  return (
    <div className="space-y-6">
      {/* Header & Section Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
            {activeTab === 'onion' ? 'Onion Stock (Kg)' : 'Function Stock'}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {activeTab === 'onion'
              ? 'Weight-based kilogram inventory synchronized with ARS Garden Onion Billing & daily ₹/kg prices.'
              : 'Vegetables, Chinese items, and fruits catalogue for Marriage & Function Orders.'}
          </p>
        </div>
        {activeTab === 'onion' && onionProducts.length > 0 && (
          <GlassButton
            onClick={() => {
              const first = onionProducts[0];
              openStockDialog(first, first.stock_reconciled ? 'stock_received' : 'reconciliation');
            }}
          >
            <Plus className="h-4 w-4" />
            Add / Adjust Stock
          </GlassButton>
        )}
      </div>

      {/* Clearly Separated Category Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setActiveTab('onion');
            setHistoryProductFilter('all');
          }}
          className={`min-h-11 px-4 rounded-xl text-sm font-semibold border inline-flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'onion'
              ? 'bg-[#7A1E24] text-white border-transparent'
              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--glass-border)] hover:border-[#7A1E24]/50'
          }`}
        >
          <ShoppingBasket className="h-4 w-4" />
          Onion Stock ({onionProducts.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('function');
            setHistoryProductFilter('all');
          }}
          className={`min-h-11 px-4 rounded-xl text-sm font-semibold border inline-flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'function'
              ? 'bg-amber-600 text-white border-transparent'
              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--glass-border)] hover:border-amber-500/50'
          }`}
        >
          <PartyPopper className="h-4 w-4" />
          Function Stock ({functionProducts.length})
        </button>
      </div>

      {activeTab === 'onion' && (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <GlassCard className="p-4">
              <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wide">
                Total Available Onion Stock
              </p>
              <p className="text-2xl font-bold text-[var(--text-primary)] mt-1 tabular-nums">
                {unreconciledCount === onionProducts.length
                  ? 'Reconciliation Needed'
                  : `${formatKgFromMilli(totalOnionStockMilli)} kg`}
              </p>
            </GlassCard>
            <GlassCard className="p-4">
              <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wide">
                Today&apos;s Sold Weight (IST)
              </p>
              <p className="text-2xl font-bold text-[#7A1E24] dark:text-rose-400 mt-1 tabular-nums">
                {formatKgFromMilli(todaySoldMilli)} kg
              </p>
            </GlassCard>
            <GlassCard className="p-4">
              <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wide">
                Daily Rates Sync
              </p>
              <div className="mt-1.5">
                <Link
                  href="/billing/onion"
                  className="text-sm font-semibold text-[var(--accent-primary)] hover:underline"
                >
                  Update ₹/kg Rates in Onion Billing →
                </Link>
              </div>
            </GlassCard>
          </div>

          {/* Alerts */}
          {unreconciledCount > 0 && (
            <div className="rounded-[var(--radius-glass)] bg-amber-500/10 border border-amber-500/35 p-4 flex items-start gap-3">
              <Scale className="h-5 w-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-amber-800 dark:text-amber-300">
                  Stock Reconciliation Required ({unreconciledCount} variety)
                </p>
                <p className="text-[var(--text-secondary)] mt-0.5">
                  Legacy sack counts are never automatically converted to kilograms. Click <strong>Reconcile Stock</strong> on each onion variety to set its true opening weight in kg once.
                </p>
              </div>
            </div>
          )}

          {negativeOnionProducts.length > 0 && (
            <div className="rounded-[var(--radius-glass)] bg-[var(--status-error-bg)] border border-[var(--status-error)]/35 p-4 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-[var(--status-error)] shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-[var(--status-error)]">
                  Negative Stock Discrepancy Detected
                </p>
                <p className="text-[var(--text-primary)] mt-0.5">
                  {negativeOnionProducts
                    .map((p) => `${p.name} (${formatKgFromMilli(p.current_stock_milli ?? 0)} kg)`)
                    .join(' · ')}{' '}
                  — billing is not blocked, but please verify and correct the physical weight.
                </p>
              </div>
            </div>
          )}

          {lowOnionProducts.length > 0 && (
            <div className="rounded-[var(--radius-glass)] bg-[var(--status-warning-bg)] border border-[var(--status-warning)]/35 p-4 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-[var(--status-warning)] shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-[var(--status-warning)]">Low Stock Alert (Kg)</p>
                <p className="text-[var(--text-primary)] mt-0.5">
                  {lowOnionProducts
                    .map((p) => `${p.name} (${formatKgFromMilli(p.current_stock_milli ?? 0)} kg left)`)
                    .join(' · ')}
                </p>
              </div>
            </div>
          )}

          {/* Single Canonical Onion Card */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {onionProducts.map((p) => {
              const displayName = 'Onion';
              const state = getOnionStockState(p);
              const suspiciousRate = isSuspiciousLegacySackRate(
                p.current_price_paise,
                p.unit,
                p.pricing_basis
              );
              const thresholdMilli = p.low_stock_threshold_milli ?? DEFAULT_ONION_LOW_STOCK_THRESHOLD_MILLI;

              return (
                <GlassCard key={p.id} variant="strong" className="p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-bold text-[var(--text-primary)]">{displayName}</h3>
                        <p className="text-xs text-[var(--text-secondary)]">Kilogram-based stock</p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold shrink-0 ${
                          state === 'reconciliation_required'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                            : state === 'negative'
                              ? 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300'
                              : state === 'low'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                        }`}
                      >
                        {state === 'reconciliation_required'
                          ? 'Needs Setup'
                          : state === 'negative'
                            ? 'Discrepancy'
                            : state === 'low'
                              ? 'Low Stock'
                              : 'Active'}
                      </span>
                    </div>

                    {/* Available Stock */}
                    <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--glass-border)] p-3.5">
                      <p className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                        Available Stock
                      </p>
                      {p.stock_reconciled ? (
                        <p
                          className={`text-2xl font-extrabold tabular-nums mt-0.5 ${
                            state === 'negative'
                              ? 'text-[var(--status-error)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {formatKgFromMilli(p.current_stock_milli ?? 0)}{' '}
                          <span className="text-base font-semibold text-[var(--text-secondary)]">kg</span>
                        </p>
                      ) : (
                        <p className="text-sm font-bold text-amber-700 dark:text-amber-400 mt-1">
                          Stock Reconciliation Required
                        </p>
                      )}
                      {p.stock_reconciled && (
                        <p className="text-[11px] text-[var(--text-muted)] mt-1">
                          Alert below {formatKgFromMilli(thresholdMilli)} kg · Tracking{' '}
                          {p.track_inventory ? 'On' : 'Off'}
                        </p>
                      )}
                    </div>

                    {/* Current Daily Price */}
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-[var(--text-secondary)]">Daily Rate</span>
                      {p.current_price_paise > 0 && !suspiciousRate ? (
                        <span className="font-bold text-[#7A1E24] dark:text-rose-400 tabular-nums">
                          {formatINR(p.current_price_paise)}/kg
                        </span>
                      ) : (
                        <span className="text-xs font-bold text-amber-700 dark:text-amber-400">
                          Price Not Set
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--glass-border)]">
                    {!p.stock_reconciled ? (
                      <GlassButton
                        size="sm"
                        className="flex-1 bg-[#7A1E24] hover:bg-[#5E151A] text-white"
                        onClick={() => openStockDialog(p, 'reconciliation')}
                      >
                        <Scale className="h-4 w-4" />
                        Reconcile Stock
                      </GlassButton>
                    ) : (
                      <>
                        <GlassButton
                          size="sm"
                          className="flex-1"
                          onClick={() => openStockDialog(p, 'stock_received')}
                        >
                          <Plus className="h-4 w-4" />
                          Add Stock
                        </GlassButton>
                        <GlassButton
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setHistoryProductFilter(p.id);
                            document.getElementById('stock-history-panel')?.scrollIntoView({ behavior: 'smooth' });
                          }}
                        >
                          <History className="h-4 w-4" />
                          History
                        </GlassButton>
                        <button
                          type="button"
                          onClick={() => {
                            setThresholdProduct(p);
                            setThresholdValueKg(formatKgFromMilli(thresholdMilli));
                          }}
                          title="Set low-stock kg threshold"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--glass-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <SlidersHorizontal className="h-4 w-4" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleToggleTracking(p)}
                      className="text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] px-2 cursor-pointer"
                    >
                      {p.track_inventory ? 'Pause tracking' : 'Enable tracking'}
                    </button>
                  </div>
                </GlassCard>
              );
            })}
          </div>
        </>
      )}

      {activeTab === 'function' && (
        <GlassCard className="p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
            <div className="sm:col-span-5">
              <GlassInput
                placeholder="Search function products (English / தமிழ்)..."
                value={fnSearch}
                onChange={(e) => setFnSearch(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
              />
            </div>
            <div className="sm:col-span-4">
              <GlassSelect value={fnCategory} onChange={(e) => setFnCategory(e.target.value)}>
                <option value="all">All Categories</option>
                <option value="vegetables">Vegetables</option>
                <option value="chinese_exotic">Chinese &amp; Specialty</option>
                <option value="fruits">Fruits</option>
                <option value="leafy_vegetables">Leafy Vegetables</option>
                <option value="other">Other</option>
              </GlassSelect>
            </div>
            <div className="sm:col-span-3">
              <label className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showUntracked}
                  onChange={(e) => setShowUntracked(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent-primary)]"
                />
                Show Untracked Products
              </label>
            </div>
          </div>

          {filteredFunctionProducts.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)] py-6 text-center">
              {showUntracked
                ? 'No matching function products found.'
                : 'No tracked function products yet. Enable "Show Untracked Products" to view or track items.'}
            </p>
          ) : (
            <div className="divide-y divide-[var(--glass-border)]">
              {filteredFunctionProducts.map((p) => (
                <div
                  key={p.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-[var(--text-primary)]">
                      {p.tamil_name ? `${p.tamil_name} — ` : ''}
                      {p.name}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Unit: {p.unit} · {p.current_price_paise > 0 ? formatINR(p.current_price_paise) : 'Price Not Set'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {p.track_inventory ? (
                      <span className="font-bold tabular-nums text-[var(--text-primary)]">
                        {p.stock_reconciled
                          ? `${formatKgFromMilli(p.current_stock_milli ?? 0)} kg`
                          : `${p.current_stock} ${p.unit}`}
                      </span>
                    ) : (
                      <span className="text-xs text-[var(--text-muted)]">Untracked</span>
                    )}
                    <GlassButton
                      size="sm"
                      variant="outline"
                      onClick={() => void handleToggleTracking(p)}
                    >
                      {p.track_inventory ? 'Tracking On' : 'Track'}
                    </GlassButton>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      {/* Compact Stock Movement History */}
      <GlassCard id="stock-history-panel" className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--accent-primary)]" />
            Stock Movement History ({activeTab === 'onion' ? 'Onion Stock' : 'Function Stock'})
          </h3>
          <div className="flex flex-wrap gap-2">
            <GlassSelect
              aria-label="Filter by product"
              value={historyProductFilter}
              onChange={(e) => setHistoryProductFilter(e.target.value)}
              className="w-44"
            >
              <option value="all">All Products</option>
              {(activeTab === 'onion' ? onionProducts : functionProducts).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </GlassSelect>
            <GlassSelect
              aria-label="Filter by movement type"
              value={historyTypeFilter}
              onChange={(e) => setHistoryTypeFilter(e.target.value)}
              className="w-44"
            >
              <option value="all">All Movements</option>
              <option value="reconciliation">Reconciliation</option>
              <option value="stock_received">New Stock Arrival</option>
              <option value="sale">Sold (Bill)</option>
              <option value="sale_reversal">Cancelled Restore</option>
              <option value="damaged_stock">Damaged Stock</option>
              <option value="spoiled_stock">Spoiled Stock</option>
              <option value="manual_adjustment">Stock Correction</option>
            </GlassSelect>
            <GlassInput
              type="date"
              aria-label="Filter by date"
              value={historyDateFilter}
              onChange={(e) => setHistoryDateFilter(e.target.value)}
              className="w-40"
            />
          </div>
        </div>

        {filteredMovements.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">No stock movements match the selected filters.</p>
        ) : (
          <div className="divide-y divide-[var(--glass-border)]">
            {filteredMovements.map((m) => {
              const isWeight = typeof m.quantity_milli === 'number';
              const deltaValue = isWeight ? m.quantity_milli! : m.quantity_delta;
              const unitLabel = isWeight ? 'kg' : m.unit_snapshot || m.products?.unit || '';
              return (
                <div
                  key={m.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                >
                  <div className="space-y-0.5">
                    <p className="font-medium text-[var(--text-primary)] flex flex-wrap items-center gap-2">
                      <span>{m.products?.name ?? 'Product'}</span>
                      <span className="text-[10px] font-bold uppercase rounded-full bg-[var(--accent-tint)] px-2 py-0.5 text-[var(--accent-primary)]">
                        {getMovementTypeLabel(m.movement_type)}
                      </span>
                      {m.invoices?.invoice_number && (
                        <Link
                          href={`/invoices/${m.invoice_id}`}
                          className="text-xs font-semibold text-[#7A1E24] dark:text-rose-400 hover:underline"
                        >
                          {m.invoices.invoice_number}
                        </Link>
                      )}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {m.reason || 'Stock update'}
                      {m.bag_count ? ` · ${m.bag_count} bag(s)` : ''} ·{' '}
                      {formatBusinessDateTime(m.created_at, timezone)}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 tabular-nums shrink-0">
                    <span
                      className={`font-bold ${
                        deltaValue >= 0 ? 'text-[var(--status-success)]' : 'text-[var(--status-warning)]'
                      }`}
                    >
                      {isWeight
                        ? `${deltaValue >= 0 ? '+' : ''}${formatKgFromMilli(deltaValue)} kg`
                        : `${deltaValue >= 0 ? '+' : ''}${deltaValue} ${unitLabel}`}
                    </span>
                    <span className="text-xs text-[var(--text-secondary)]">
                      {isWeight
                        ? `${formatKgFromMilli(m.previous_stock_milli ?? 0)} → `
                        : `${m.previous_stock} → `}
                      <strong className="text-[var(--text-primary)]">
                        {isWeight
                          ? `${formatKgFromMilli(m.updated_stock_milli ?? 0)} kg`
                          : `${m.updated_stock} ${unitLabel}`}
                      </strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>

      {/* Add / Adjust / Reconcile Stock Dialog */}
      <GlassDialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={
          formMode === 'reconciliation'
            ? 'One-Time Opening Kilogram Stock Reconciliation'
            : 'Add / Adjust Onion Stock (Kg)'
        }
      >
        <form onSubmit={handleSaveMovement} className="space-y-4">
          <GlassSelect
            label="Onion Variety"
            value={formProductId}
            onChange={(e) => {
              const p = onionProducts.find((op) => op.id === e.target.value);
              setFormProductId(e.target.value);
              if (p && !p.stock_reconciled) setFormMode('reconciliation');
              else if (formMode === 'reconciliation') setFormMode('stock_received');
            }}
          >
            {onionProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} {p.stock_reconciled ? `(${formatKgFromMilli(p.current_stock_milli ?? 0)} kg)` : '(Reconciliation Required)'}
              </option>
            ))}
          </GlassSelect>

          <GlassSelect
            label="Movement Type"
            value={formMode}
            onChange={(e) => setFormMode(e.target.value as StockFormMode)}
          >
            {selectedModalProduct && !selectedModalProduct.stock_reconciled ? (
              <option value="reconciliation">One-Time Opening Reconciliation (Set Kg Balance)</option>
            ) : (
              <>
                <option value="stock_received">New Stock Arrival (+ kg)</option>
                <option value="damaged_stock">Damaged Stock (− kg)</option>
                <option value="spoiled_stock">Spoiled Stock (− kg)</option>
                <option value="set_balance">Stock Correction (Set Exact Physical Balance)</option>
              </>
            )}
          </GlassSelect>

          {formMode === 'reconciliation' && (
            <p className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-800 dark:text-amber-300">
              Enter the true physical weight currently inside your shop in kilograms. Legacy sack counts will NOT be added on top of this balance.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <GlassInput
              label={
                formMode === 'reconciliation' || formMode === 'set_balance'
                  ? 'Actual Physical Weight (kg)'
                  : 'Total Actual Weight (kg)'
              }
              type="text"
              inputMode="decimal"
              required
              placeholder="e.g. 500 or 168.5"
              value={formWeightKg}
              onChange={(e) => {
                const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                const parts = cleaned.split('.');
                setFormWeightKg(parts.length <= 2 ? cleaned : `${parts[0]}.${parts.slice(1).join('')}`);
              }}
            />
            <GlassInput
              label="Number of Sacks (Optional)"
              type="text"
              inputMode="numeric"
              placeholder="e.g. 10"
              value={formBags}
              onChange={(e) => setFormBags(e.target.value.replace(/[^0-9]/g, ''))}
            />
          </div>

          <GlassInput
            label="Date & Time"
            type="datetime-local"
            value={formDateTime}
            onChange={(e) => setFormDateTime(e.target.value)}
          />

          <GlassInput
            label="Remarks / Reason (Optional)"
            placeholder="e.g. Morning Nasik arrival, physical count verified"
            value={formReason}
            onChange={(e) => setFormReason(e.target.value)}
          />

          <div className="flex justify-end gap-2">
            <GlassButton type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit" loading={submitting}>
              {formMode === 'reconciliation' ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <Boxes className="h-4 w-4" />
              )}
              {formMode === 'reconciliation' ? 'Confirm Opening Stock' : 'Save Movement'}
            </GlassButton>
          </div>
        </form>
      </GlassDialog>

      {/* Low-Stock Threshold Dialog */}
      <GlassDialog
        open={Boolean(thresholdProduct)}
        onOpenChange={(o) => {
          if (!o) setThresholdProduct(null);
        }}
        title={`Low-Stock Alert — ${thresholdProduct?.name ?? ''}`}
      >
        <form onSubmit={handleSaveThreshold} className="space-y-4">
          <GlassInput
            label="Alert Threshold (kg)"
            type="text"
            inputMode="decimal"
            required
            placeholder="e.g. 100"
            value={thresholdValueKg}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/[^0-9.]/g, '');
              const parts = cleaned.split('.');
              setThresholdValueKg(parts.length <= 2 ? cleaned : `${parts[0]}.${parts.slice(1).join('')}`);
            }}
          />
          <div className="flex justify-end gap-2">
            <GlassButton type="button" variant="outline" onClick={() => setThresholdProduct(null)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit" loading={savingThreshold}>
              Save Threshold
            </GlassButton>
          </div>
        </form>
      </GlassDialog>
    </div>
  );
}
