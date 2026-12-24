'use client';

import * as React from 'react';
import { toast } from 'sonner';
import { Boxes, Plus, AlertTriangle, History } from 'lucide-react';
import {
  GlassButton,
  GlassCard,
  GlassDialog,
  GlassInput,
  GlassSelect,
  ProductCard,
} from '@/components/glass';
import { formatBusinessDateTime } from '@/lib/financial/date';
import type { InventoryMovement, Product } from '@/types/database';

interface MovementWithProduct extends InventoryMovement {
  products?: { name: string; product_code: string } | null;
}

export function InventoryClient({
  initialProducts,
  initialMovements,
  timezone,
}: {
  initialProducts: Product[];
  initialMovements: MovementWithProduct[];
  timezone: string;
}) {
  const [products, setProducts] = React.useState<Product[]>(initialProducts);
  const [movements, setMovements] = React.useState<MovementWithProduct[]>(initialMovements);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const [form, setForm] = React.useState({
    productId: initialProducts[0]?.id ?? '',
    movementType: 'stock_received' as 'stock_received' | 'damaged_stock' | 'spoiled_stock' | 'manual_adjustment',
    quantity: '',
    reason: '',
  });

  const refresh = async () => {
    const res = await fetch('/api/inventory');
    if (res.ok) {
      const data = (await res.json()) as { products: Product[]; movements: MovementWithProduct[] };
      setProducts(data.products);
      setMovements(data.movements);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseInt(form.quantity, 10);
    if (!qty || Number.isNaN(qty)) {
      toast.error('Enter a valid sack quantity');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: form.productId,
          movementType: form.movementType,
          quantity: qty,
          reason: form.reason,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? 'Failed to update stock');
        return;
      }
      toast.success('Inventory updated');
      setModalOpen(false);
      setForm((prev) => ({ ...prev, quantity: '', reason: '' }));
      await refresh();
    } catch {
      toast.error('Network error');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleTracking = async (p: Product) => {
    const res = await fetch('/api/products', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: p.id, trackInventory: !p.track_inventory }),
    });
    if (res.ok) {
      toast.success(`Stock tracking ${!p.track_inventory ? 'enabled' : 'disabled'} for ${p.name}`);
      await refresh();
    }
  };

  const lowStockProducts = products.filter(
    (p) => p.is_active && p.track_inventory && p.current_stock <= p.low_stock_threshold
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">Onion Stock Management</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Track available onion stock, incoming arrivals, sales deductions, and damaged/spoiled sacks.
          </p>
        </div>
        <GlassButton onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" />
          Add / Adjust Stock
        </GlassButton>
      </div>

      {lowStockProducts.length > 0 && (
        <div className="rounded-[var(--radius-glass)] bg-[var(--status-warning-bg)] border border-[var(--status-warning)]/30 p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-[var(--status-warning)] shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-semibold text-[var(--status-warning)]">Low Stock Alert</p>
            <p className="text-[var(--text-primary)] mt-0.5">
              {lowStockProducts.map((p) => `${p.name} (${p.current_stock} left)`).join(' · ')}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {products.map((p) => (
          <ProductCard
            key={p.id}
            name={p.name}
            code={p.product_code}
            pricePaise={p.current_price_paise}
            stock={p.current_stock}
            trackInventory={p.track_inventory}
            lowStockThreshold={p.low_stock_threshold}
            unit={p.unit}
            actions={
              <div className="flex items-center gap-2">
                <GlassButton
                  size="sm"
                  variant="outline"
                  onClick={() => toggleTracking(p)}
                >
                  {p.track_inventory ? 'Tracking On' : 'Tracking Off'}
                </GlassButton>
                <GlassButton
                  size="sm"
                  variant="glass"
                  onClick={() => {
                    setForm((prev) => ({ ...prev, productId: p.id, movementType: 'stock_received' }));
                    setModalOpen(true);
                  }}
                >
                  + Stock
                </GlassButton>
              </div>
            }
          />
        ))}
      </div>

      {/* Stock Movement Log */}
      <GlassCard className="p-5 space-y-4">
        <h3 className="text-base font-semibold text-[var(--text-primary)] flex items-center gap-2">
          <History className="h-4 w-4 text-[var(--accent-primary)]" />
          Stock Movement History
        </h3>
        {movements.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">No stock movements recorded yet.</p>
        ) : (
          <div className="divide-y divide-[var(--glass-border)]">
            {movements.map((m) => (
              <div key={m.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <div>
                  <p className="font-medium text-[var(--text-primary)]">
                    {m.products?.name ?? 'Product'}{' '}
                    <span className="text-xs uppercase rounded-full bg-[var(--accent-tint)] px-2 py-0.5 text-[var(--accent-primary)] ml-1">
                      {m.movement_type.replace('_', ' ')}
                    </span>
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {m.reason || 'Stock update'} · {formatBusinessDateTime(m.created_at, timezone)}
                  </p>
                </div>
                <div className="flex items-center gap-4 tabular-nums">
                  <span
                    className={`font-semibold ${
                      m.quantity_delta >= 0 ? 'text-[var(--status-success)]' : 'text-[var(--status-warning)]'
                    }`}
                  >
                    {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {m.previous_stock} → <strong className="text-[var(--text-primary)]">{m.updated_stock}</strong>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      <GlassDialog open={modalOpen} onOpenChange={setModalOpen} title="Update Inventory Stock">
        <form onSubmit={handleAdjust} className="space-y-4">
          <GlassSelect
            label="Product"
            value={form.productId}
            onChange={(e) => setForm({ ...form, productId: e.target.value })}
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} (Current: {p.current_stock})
              </option>
            ))}
          </GlassSelect>
          <GlassSelect
            label="Movement Type"
            value={form.movementType}
            onChange={(e) =>
              setForm({
                ...form,
                movementType: e.target.value as typeof form.movementType,
              })
            }
          >
            <option value="stock_received">Stock Received (Incoming)</option>
            <option value="damaged_stock">Damaged Stock (-)</option>
            <option value="spoiled_stock">Spoiled Stock (-)</option>
            <option value="manual_adjustment">Manual Adjustment (+/-)</option>
          </GlassSelect>
          <GlassInput
            label="Quantity (Sacks)"
            type="number"
            required
            placeholder="e.g. 50"
            value={form.quantity}
            onChange={(e) => setForm({ ...form, quantity: e.target.value })}
          />
          <GlassInput
            label="Reason / Truck Note (Optional)"
            placeholder="e.g. Lasalgaon morning arrival"
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <GlassButton type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit" loading={submitting}>
              <Boxes className="h-4 w-4" />
              Save Movement
            </GlassButton>
          </div>
        </form>
      </GlassDialog>
    </div>
  );
}
