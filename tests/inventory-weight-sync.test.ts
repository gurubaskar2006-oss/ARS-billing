import { describe, it, expect } from 'vitest';
import {
  filterAndOrderOnionProducts,
  isSuspiciousLegacySackRate,
} from '@/lib/catalogue/onion-products';
import {
  computeAvailableStockMilliFromMovements,
  computeTodaySoldMilli,
  formatKgFromMilli,
  getMovementTypeLabel,
  getOnionStockState,
} from '@/lib/inventory/stock-math';
import { adjustInventorySchema } from '@/lib/validators/schemas';

describe('ARS Garden Kilogram-Based Inventory Synchronization', () => {
  const sampleProducts = [
    { id: 'garlic-1', name: 'Garlic', product_code: 'FN-017', category: 'other' as const, billing_module: 'both' as const },
    { id: 'tom-1', name: 'Tomato', product_code: 'FN-003', category: 'vegetables' as const, billing_module: 'function' as const },
    { id: 'big-1', name: 'Big Onion', product_code: 'FN-001', category: 'onions' as const, billing_module: 'both' as const },
    { id: 'lg-sack', name: 'Large Onion Sack', product_code: 'ONION-LG', category: 'onions' as const, billing_module: 'onion' as const },
    { id: 'med-sack', name: 'Medium Onion Sack', product_code: 'ONION-MD', category: 'onions' as const, billing_module: 'onion' as const },
    { id: 'sm-1', name: 'Small Onion', product_code: 'FN-002', category: 'onions' as const, billing_module: 'both' as const },
  ];

  it('1 & 2: returns EXACTLY the 3 canonical onion varieties in order and excludes Garlic & vegetables', () => {
    const onions = filterAndOrderOnionProducts(sampleProducts);
    expect(onions.map((p) => p.id)).toEqual(['sm-1', 'med-sack', 'big-1']);
    expect(onions.some((p) => p.name.toLowerCase().includes('garlic'))).toBe(false);
    expect(onions.some((p) => p.name.toLowerCase().includes('tomato'))).toBe(false);
  });

  it('3, 4, 5, 7 & 8: computes exact decimal kg stock balance (opening + incoming - sale + reversal - damaged)', () => {
    const movements = [
      // Reconciled opening stock: 1,000 kg
      { movement_type: 'reconciliation' as const, quantity_milli: 1_000_000 },
      // Add 500 kg arrival -> 1,500 kg
      { movement_type: 'stock_received' as const, quantity_milli: 500_000 },
      // Sell 168 kg (3 bags combined weight) -> 1,332 kg
      { movement_type: 'sale' as const, quantity_milli: -168_000 },
      // Cancel that sale -> restores exact 168 kg -> 1,500 kg
      { movement_type: 'sale_reversal' as const, quantity_milli: 168_000 },
      // Decimal sale: 52.5 kg -> 1,447.5 kg
      { movement_type: 'sale' as const, quantity_milli: -52_500 },
      // Damaged stock: 12.25 kg -> 1,435.25 kg
      { movement_type: 'damaged_stock' as const, quantity_milli: -12_250 },
    ];
    const available = computeAvailableStockMilliFromMovements(movements);
    expect(available).toBe(1_435_250);
    expect(formatKgFromMilli(available)).toBe('1435.25');
  });

  it('computes today sold weight in IST and nets cancelled sale reversals', () => {
    const movements = [
      { movement_type: 'sale' as const, quantity_milli: -168_000, created_at: '2026-12-28T06:00:00.000Z' },
      { movement_type: 'sale' as const, quantity_milli: -52_500, created_at: '2026-12-28T09:00:00.000Z' },
      { movement_type: 'sale_reversal' as const, quantity_milli: 52_500, created_at: '2026-12-28T10:00:00.000Z' },
      // Previous day in IST (should be excluded)
      { movement_type: 'sale' as const, quantity_milli: -200_000, created_at: '2026-12-27T06:00:00.000Z' },
    ];
    expect(computeTodaySoldMilli(movements, '2026-12-28')).toBe(168_000);
  });

  it('9 & 10: distinguishes unreconciled, negative, low, and healthy stock states without silent clamping', () => {
    expect(
      getOnionStockState({
        stock_reconciled: false,
        current_stock_milli: 0,
        low_stock_threshold_milli: 100_000,
        track_inventory: true,
      })
    ).toBe('reconciliation_required');

    expect(
      getOnionStockState({
        stock_reconciled: true,
        current_stock_milli: -15_500,
        low_stock_threshold_milli: 100_000,
        track_inventory: true,
      })
    ).toBe('negative');
    expect(formatKgFromMilli(-15_500)).toBe('-15.5');

    expect(
      getOnionStockState({
        stock_reconciled: true,
        current_stock_milli: 80_000,
        low_stock_threshold_milli: 100_000,
        track_inventory: true,
      })
    ).toBe('low');

    expect(
      getOnionStockState({
        stock_reconciled: true,
        current_stock_milli: 832_000,
        low_stock_threshold_milli: 100_000,
        track_inventory: true,
      })
    ).toBe('healthy');

    // Legacy sack rate flagged instead of displayed as ₹/kg
    expect(isSuspiciousLegacySackRate(240000, 'Sack', 'per_unit')).toBe(true);
    expect(isSuspiciousLegacySackRate(4500, 'Kg', 'per_kg')).toBe(false);
  });

  it('validates reconciliation and kg stock adjustment payloads via Zod', () => {
    const ok = adjustInventorySchema.safeParse({
      productId: '00000000-0000-4000-8000-000000000001',
      movementType: 'reconciliation',
      weightMilli: 1_000_000,
      bagCount: 20,
      mode: 'delta',
      reason: 'Opening physical count',
    });
    expect(ok.success).toBe(true);

    const setBal = adjustInventorySchema.safeParse({
      productId: '00000000-0000-4000-8000-000000000001',
      movementType: 'manual_adjustment',
      weightMilli: 832_500,
      mode: 'set_balance',
      reason: 'Evening physical verification',
    });
    expect(setBal.success).toBe(true);

    expect(getMovementTypeLabel('reconciliation')).toBe('Opening Reconciliation');
    expect(getMovementTypeLabel('stock_received')).toBe('New Stock Arrival');
    expect(getMovementTypeLabel('sale_reversal')).toBe('Cancelled Bill Restore');
  });
});
