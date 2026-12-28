/**
 * Pure Integer Kilogram Stock Math (ARS Garden Billing)
 *
 * Uses integer milli-kg (1 kg = 1,000 milli-kg) so decimal weights such as
 * 168.5 kg, 52.25 kg, and 0.75 kg never suffer IEEE-754 floating-point drift.
 */

import type { InventoryMovement, Product } from '@/types/database';
import { formatQuantityFromMilli } from '@/lib/financial/money';

export const DEFAULT_ONION_LOW_STOCK_THRESHOLD_MILLI = 100_000; // 100 kg

export type OnionStockState = 'reconciliation_required' | 'negative' | 'low' | 'healthy';

export function formatKgFromMilli(milli: number | null | undefined): string {
  if (typeof milli !== 'number' || Number.isNaN(milli)) return '0';
  const sign = milli < 0 ? '-' : '';
  return `${sign}${formatQuantityFromMilli(Math.abs(milli))}`;
}

export function getOnionStockState(
  product: Pick<
    Product,
    'stock_reconciled' | 'current_stock_milli' | 'low_stock_threshold_milli' | 'track_inventory'
  >
): OnionStockState {
  if (!product.stock_reconciled) return 'reconciliation_required';
  const current = product.current_stock_milli ?? 0;
  if (current < 0) return 'negative';
  const threshold = product.low_stock_threshold_milli ?? DEFAULT_ONION_LOW_STOCK_THRESHOLD_MILLI;
  if (product.track_inventory && current <= threshold) return 'low';
  return 'healthy';
}

/**
 * Available stock = Opening/Reconciled + Incoming − Sold − Damaged + Net Adjustments
 * Computed strictly in integer milli-kg from a product's movement history.
 */
export function computeAvailableStockMilliFromMovements(
  movements: Array<Pick<InventoryMovement, 'movement_type' | 'quantity_milli'>>
): number {
  let total = 0;
  for (const m of movements) {
    if (typeof m.quantity_milli !== 'number') continue;
    total += Math.trunc(m.quantity_milli);
  }
  return total;
}

/**
 * Computes today's sold weight (in milli-kg) for a list of movements using Asia/Kolkata date key.
 */
export function computeTodaySoldMilli(
  movements: Array<Pick<InventoryMovement, 'movement_type' | 'quantity_milli' | 'created_at'>>,
  todayIstDateKey: string
): number {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  let sold = 0;
  for (const m of movements) {
    if (typeof m.quantity_milli !== 'number') continue;
    const dateKey = formatter.format(new Date(m.created_at));
    if (dateKey !== todayIstDateKey) continue;
    if (m.movement_type === 'sale') {
      sold += Math.abs(Math.trunc(m.quantity_milli));
    } else if (m.movement_type === 'sale_reversal') {
      sold = Math.max(0, sold - Math.abs(Math.trunc(m.quantity_milli)));
    }
  }
  return sold;
}

export function getMovementTypeLabel(type: string): string {
  switch (type) {
    case 'reconciliation':
      return 'Opening Reconciliation';
    case 'opening_stock':
      return 'Opening Stock';
    case 'stock_received':
      return 'New Stock Arrival';
    case 'sale':
      return 'Sold (Bill)';
    case 'sale_reversal':
      return 'Cancelled Bill Restore';
    case 'damaged_stock':
      return 'Damaged Stock';
    case 'spoiled_stock':
      return 'Spoiled Stock';
    case 'manual_adjustment':
      return 'Stock Correction';
    default:
      return type.replace(/_/g, ' ');
  }
}
