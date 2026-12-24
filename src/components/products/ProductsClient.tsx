'use client';

import * as React from 'react';
import { toast } from 'sonner';
import {
  IndianRupee,
  Plus,
  History,
  CheckCircle2,
  Power,
  Search,
  Download,
  Edit3,
  AlertTriangle,
} from 'lucide-react';
import {
  GlassButton,
  GlassCard,
  GlassDialog,
  GlassInput,
  GlassSelect,
  CurrencyDisplay,
  EmptyState,
} from '@/components/glass';
import { paiseToRupeesNumber } from '@/lib/financial/money';
import { formatBusinessDateTime } from '@/lib/financial/date';
import { BILLING_UNITS, CATEGORY_LABELS } from '@/lib/catalogue/function-catalogue';
import type { Product, ProductCategory, ProductPriceHistory } from '@/types/database';

interface PriceHistoryRow extends ProductPriceHistory {
  products?: { name: string; product_code: string } | null;
}

export function ProductsClient({
  initialProducts,
  initialHistory,
  timezone,
}: {
  initialProducts: Product[];
  initialHistory: PriceHistoryRow[];
  timezone: string;
}) {
  const [products, setProducts] = React.useState<Product[]>(initialProducts);
  const [history, setHistory] = React.useState<PriceHistoryRow[]>(initialHistory);
  const [search, setSearch] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState<ProductCategory | 'all'>('all');
  const [importing, setImporting] = React.useState(false);

  const [priceInputs, setPriceInputs] = React.useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    initialProducts.forEach((p) => {
      map[p.id] = String(paiseToRupeesNumber(p.current_price_paise));
    });
    return map;
  });
  const [reason, setReason] = React.useState('Market rate update');
  const [savingPrices, setSavingPrices] = React.useState(false);

  const [addOpen, setAddOpen] = React.useState(false);
  const [creating, setCreating] = React.useState(false);
  const [newProd, setNewProd] = React.useState({
    name: '',
    tamilName: '',
    category: 'vegetables' as ProductCategory,
    productCode: '',
    aliases: '',
    unit: 'Kg',
    priceRupees: '0',
    currentStock: '0',
    lowStockThreshold: '10',
  });

  const [editingProduct, setEditingProduct] = React.useState<Product | null>(null);
  const [editForm, setEditForm] = React.useState({
    name: '',
    tamilName: '',
    category: 'vegetables' as ProductCategory,
    unit: 'Kg',
    aliases: '',
    tamilVerified: true,
  });
  const [savingEdit, setSavingEdit] = React.useState(false);

  const refreshData = async () => {
    const res = await fetch('/api/products');
    if (res.ok) {
      const data = (await res.json()) as { products: Product[]; history: PriceHistoryRow[] };
      setProducts(data.products);
      setHistory(data.history);
      const nextInputs: Record<string, string> = {};
      data.products.forEach((p) => {
        nextInputs[p.id] = String(paiseToRupeesNumber(p.current_price_paise));
      });
      setPriceInputs(nextInputs);
    }
  };

  const handleImportCatalogue = async () => {
    setImporting(true);
    try {
      const res = await fetch('/api/products/import-catalogue', { method: 'POST' });
      const data = (await res.json()) as { inserted?: number; skipped?: number; error?: string };
      if (!res.ok) {
        toast.error(data.error ?? 'Failed to import starter catalogue');
        return;
      }
      toast.success(
        data.inserted
          ? `Added ${data.inserted} bilingual products (${data.skipped ?? 0} already existed).`
          : 'All starter catalogue products are already in your list.'
      );
      await refreshData();
    } catch {
      toast.error('Network error while importing catalogue');
    } finally {
      setImporting(false);
    }
  };

  const filteredProducts = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && (p.category ?? 'onions') !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.tamil_name ?? '').toLowerCase().includes(q) ||
        p.product_code.toLowerCase().includes(q) ||
        (p.aliases ?? []).some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [products, search, categoryFilter]);

  const handleBulkSavePrices = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrices(true);
    try {
      const updates = filteredProducts
        .filter((p) => p.is_active)
        .map((p) => ({
          productId: p.id,
          priceRupees: priceInputs[p.id] ?? String(paiseToRupeesNumber(p.current_price_paise)),
        }));

      const res = await fetch('/api/products/prices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates, defaultReason: reason }),
      });
      const data = (await res.json()) as { updated_count?: number; error?: string };
      if (!res.ok) {
        toast.error(data.error ?? 'Failed to update prices');
        return;
      }
      toast.success(
        data.updated_count
          ? `Updated ${data.updated_count} product price(s). Historical bills remain unchanged.`
          : 'No price changes detected.'
      );
      await refreshData();
    } catch {
      toast.error('Failed to update prices');
    } finally {
      setSavingPrices(false);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newProd.name,
          tamilName: newProd.tamilName,
          category: newProd.category,
          productCode: newProd.productCode,
          aliases: newProd.aliases
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean),
          billingModule: newProd.category === 'onions' ? 'both' : 'function',
          unit: newProd.unit,
          priceRupees: newProd.priceRupees || '0',
          currentStock: Number(newProd.currentStock) || 0,
          lowStockThreshold: Number(newProd.lowStockThreshold) || 10,
          trackInventory: newProd.category === 'onions',
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? 'Failed to add product');
        return;
      }
      toast.success('Bilingual product added');
      setAddOpen(false);
      setNewProd({
        name: '',
        tamilName: '',
        category: 'vegetables',
        productCode: '',
        aliases: '',
        unit: 'Kg',
        priceRupees: '0',
        currentStock: '0',
        lowStockThreshold: '10',
      });
      await refreshData();
    } catch {
      toast.error('Network error');
    } finally {
      setCreating(false);
    }
  };

  const openEdit = (p: Product) => {
    setEditingProduct(p);
    setEditForm({
      name: p.name,
      tamilName: p.tamil_name ?? '',
      category: (p.category ?? 'onions') as ProductCategory,
      unit: p.unit,
      aliases: (p.aliases ?? []).join(', '),
      tamilVerified: p.tamil_verified !== false,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    setSavingEdit(true);
    try {
      const res = await fetch('/api/products', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: editingProduct.id,
          name: editForm.name,
          tamilName: editForm.tamilName,
          category: editForm.category,
          unit: editForm.unit,
          aliases: editForm.aliases
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean),
          tamilVerified: editForm.tamilVerified,
        }),
      });
      if (!res.ok) {
        toast.error('Failed to update product');
        return;
      }
      toast.success('Product updated');
      setEditingProduct(null);
      await refreshData();
    } finally {
      setSavingEdit(false);
    }
  };

  const toggleProductActive = async (product: Product) => {
    const res = await fetch('/api/products', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: product.id, isActive: !product.is_active }),
    });
    if (res.ok) {
      toast.success(`${product.name} ${!product.is_active ? 'enabled' : 'disabled'}`);
      await refreshData();
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
            Product Catalogue &amp; Rates
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Manage bilingual (English + தமிழ்) products and standard selling rates. Historical bills never change.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <GlassButton variant="outline" loading={importing} onClick={handleImportCatalogue}>
            <Download className="h-4 w-4" />
            Import ~80 Veg &amp; Fruit Items
          </GlassButton>
          <GlassButton onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Product
          </GlassButton>
        </div>
      </div>

      {/* Search & Category Filter */}
      <GlassCard className="p-3.5 space-y-3">
        <GlassInput
          placeholder="Search English name, Tamil name (e.g. வெங்காயம், கேரட்), or code..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
        />
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`min-h-9 px-3 rounded-full text-xs font-semibold cursor-pointer ${
              categoryFilter === 'all'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'bg-[var(--bg-canvas)] border border-[var(--glass-border)] text-[var(--text-secondary)]'
            }`}
          >
            All ({products.length})
          </button>
          {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`min-h-9 px-3 rounded-full text-xs font-semibold cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                  : 'bg-[var(--bg-canvas)] border border-[var(--glass-border)] text-[var(--text-secondary)]'
              }`}
            >
              {CATEGORY_LABELS[cat].en}
            </button>
          ))}
        </div>
      </GlassCard>

      {/* Products & Rate Updater */}
      <GlassCard variant="strong" className="p-5">
        <form onSubmit={handleBulkSavePrices} className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <IndianRupee className="h-4 w-4 text-[var(--accent-primary)]" />
              Products ({filteredProducts.length})
            </h3>
          </div>

          {filteredProducts.length === 0 ? (
            <EmptyState
              icon={<IndianRupee className="h-6 w-6" />}
              title="No matching products"
              description="Try another search or import the starter vegetable & fruit catalogue."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredProducts.map((p) => (
                <GlassCard
                  key={p.id}
                  variant="subtle"
                  className={`p-4 space-y-2.5 ${!p.is_active ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-mono text-[var(--text-muted)]">
                          {p.product_code}
                        </span>
                        {p.tamil_verified === false && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--status-warning-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--status-warning)]">
                            <AlertTriangle className="h-2.5 w-2.5" />
                            Verify Tamil
                          </span>
                        )}
                      </div>
                      {p.tamil_name && (
                        <p className="font-bold text-[var(--text-primary)] truncate">{p.tamil_name}</p>
                      )}
                      <p className="text-sm font-medium text-[var(--text-secondary)] truncate">
                        {p.name}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        title="Edit bilingual details"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--accent-tint)] text-[var(--text-secondary)] cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleProductActive(p)}
                        title={p.is_active ? 'Deactivate product' : 'Activate product'}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--accent-tint)] text-[var(--text-secondary)] cursor-pointer"
                      >
                        <Power className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <GlassInput
                    label={`Rate per ${p.unit} (₹)`}
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={!p.is_active}
                    value={priceInputs[p.id] ?? ''}
                    onChange={(e) => setPriceInputs({ ...priceInputs, [p.id]: e.target.value })}
                    className="font-semibold tabular-nums"
                  />
                </GlassCard>
              ))}
            </div>
          )}

          {filteredProducts.some((p) => p.is_active) && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 pt-2">
              <div className="flex-1">
                <GlassInput
                  label="Rate Update Reason (Optional)"
                  placeholder="e.g. Morning market rate"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
              <GlassButton type="submit" size="lg" loading={savingPrices}>
                <CheckCircle2 className="h-4 w-4" />
                Save Shown Rates
              </GlassButton>
            </div>
          )}
        </form>
      </GlassCard>

      {/* Price History */}
      <GlassCard className="p-5 space-y-4">
        <h3 className="text-base font-semibold text-[var(--text-primary)] flex items-center gap-2">
          <History className="h-4 w-4 text-[var(--accent-primary)]" />
          Recent Price History
        </h3>
        {history.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">No price changes recorded yet.</p>
        ) : (
          <div className="divide-y divide-[var(--glass-border)]">
            {history.map((h) => (
              <div
                key={h.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
              >
                <div>
                  <p className="font-medium text-[var(--text-primary)]">
                    {h.products?.name ?? 'Product'}{' '}
                    <span className="text-xs font-mono text-[var(--text-muted)]">
                      ({h.products?.product_code})
                    </span>
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {h.reason || 'Price update'} · {formatBusinessDateTime(h.changed_at, timezone)}
                  </p>
                </div>
                <div className="flex items-center gap-2 tabular-nums">
                  <CurrencyDisplay
                    paise={h.previous_price_paise}
                    className="text-[var(--text-secondary)] line-through font-normal"
                  />
                  <span className="text-[var(--text-muted)]">→</span>
                  <CurrencyDisplay paise={h.new_price_paise} className="text-[var(--accent-primary)]" />
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      {/* Add Product Dialog */}
      <GlassDialog open={addOpen} onOpenChange={setAddOpen} title="Add Bilingual Product">
        <form onSubmit={handleCreateProduct} className="space-y-3.5">
          <GlassInput
            label="English Product Name"
            required
            placeholder="e.g. Carrot"
            value={newProd.name}
            onChange={(e) => setNewProd({ ...newProd, name: e.target.value })}
          />
          <GlassInput
            label="Tamil Product Name (தமிழ்)"
            placeholder="e.g. கேரட்"
            value={newProd.tamilName}
            onChange={(e) => setNewProd({ ...newProd, tamilName: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <GlassSelect
              label="Category"
              value={newProd.category}
              onChange={(e) => setNewProd({ ...newProd, category: e.target.value as ProductCategory })}
            >
              {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat].en}
                </option>
              ))}
            </GlassSelect>
            <GlassSelect
              label="Default Unit"
              value={newProd.unit}
              onChange={(e) => setNewProd({ ...newProd, unit: e.target.value })}
            >
              {BILLING_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </GlassSelect>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <GlassInput
              label="Product Code"
              required
              placeholder="VG-CAR"
              value={newProd.productCode}
              onChange={(e) => setNewProd({ ...newProd, productCode: e.target.value })}
            />
            <GlassInput
              label="Default Rate (₹, Optional)"
              type="number"
              step="0.01"
              value={newProd.priceRupees}
              onChange={(e) => setNewProd({ ...newProd, priceRupees: e.target.value })}
            />
          </div>
          <GlassInput
            label="Search Aliases (Comma-separated, Optional)"
            placeholder="e.g. ooty carrot, gajar"
            value={newProd.aliases}
            onChange={(e) => setNewProd({ ...newProd, aliases: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <GlassButton type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit" loading={creating}>
              Add Product
            </GlassButton>
          </div>
        </form>
      </GlassDialog>

      {/* Edit Product Dialog */}
      <GlassDialog
        open={Boolean(editingProduct)}
        onOpenChange={(open) => !open && setEditingProduct(null)}
        title="Edit Bilingual Product"
      >
        <form onSubmit={handleSaveEdit} className="space-y-3.5">
          <GlassInput
            label="English Product Name"
            required
            value={editForm.name}
            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
          />
          <GlassInput
            label="Tamil Product Name (தமிழ்)"
            value={editForm.tamilName}
            onChange={(e) => setEditForm({ ...editForm, tamilName: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <GlassSelect
              label="Category"
              value={editForm.category}
              onChange={(e) => setEditForm({ ...editForm, category: e.target.value as ProductCategory })}
            >
              {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat].en}
                </option>
              ))}
            </GlassSelect>
            <GlassSelect
              label="Default Unit"
              value={editForm.unit}
              onChange={(e) => setEditForm({ ...editForm, unit: e.target.value })}
            >
              {Array.from(new Set([editForm.unit, ...BILLING_UNITS])).map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </GlassSelect>
          </div>
          <GlassInput
            label="Search Aliases (Comma-separated)"
            value={editForm.aliases}
            onChange={(e) => setEditForm({ ...editForm, aliases: e.target.value })}
          />
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={editForm.tamilVerified}
              onChange={(e) => setEditForm({ ...editForm, tamilVerified: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent-primary)]"
            />
            Tamil name verified by owner
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <GlassButton type="button" variant="outline" onClick={() => setEditingProduct(null)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit" loading={savingEdit}>
              Save Changes
            </GlassButton>
          </div>
        </form>
      </GlassDialog>
    </div>
  );
}
