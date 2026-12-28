import { describe, it, expect } from 'vitest';
import {
  filterAndOrderOnionProducts,
  getTodayIstDateKey,
  matchCanonicalOnionProduct,
  resolveEffectiveRate,
} from '@/lib/catalogue/onion-products';

describe('Onion Product Selection & Daily Price Hierarchy (3 Confirmed Varieties)', () => {
  const sampleDbProducts = [
    { id: 'g1', name: 'Garlic', product_code: 'FN-017', category: 'other' as const, billing_module: 'both' as const },
    { id: 'g2', name: 'Garlic', product_code: 'OT-GAR', category: 'other' as const, billing_module: 'both' as const },
    { id: 'p-big', name: 'Big Onion', product_code: 'FN-001', category: 'onions' as const, billing_module: 'both' as const },
    { id: 'p-lg-sack', name: 'Large Onion Sack', product_code: 'ONION-LG', category: 'onions' as const, billing_module: 'onion' as const },
    { id: 'p-sm-loose', name: 'Small Onion', product_code: 'FN-002', category: 'onions' as const, billing_module: 'both' as const },
    { id: 'p-md-sack', name: 'Medium Onion Sack', product_code: 'ONION-MD', category: 'onions' as const, billing_module: 'onion' as const },
    { id: 'p-sm-sack', name: 'Small Onion Sack', product_code: 'ONION-SM', category: 'onions' as const, billing_module: 'onion' as const },
    { id: 'p-car', name: 'Carrot', product_code: 'FN-007', category: 'vegetables' as const, billing_module: 'function' as const },
  ];

  it('returns EXACTLY the 3 active onion varieties in order, preferring per-kg rows, and excludes Garlic', () => {
    const filtered = filterAndOrderOnionProducts(sampleDbProducts);
    expect(filtered.map((p) => p.name)).toEqual([
      'Small Onion',
      'Medium Onion Sack',
      'Big Onion',
    ]);
    expect(filtered.map((p) => p.id)).toEqual(['p-sm-loose', 'p-md-sack', 'p-big']);
    // Garlic must NEVER appear in Onion Billing
    expect(filtered.some((p) => p.name.toLowerCase().includes('garlic'))).toBe(false);
    // Carrot must NEVER appear in Onion Billing
    expect(filtered.some((p) => p.name.toLowerCase().includes('carrot'))).toBe(false);
  });

  it('rejects Garlic even if marked billing_module=both or category=onions', () => {
    expect(matchCanonicalOnionProduct({ name: 'Garlic', product_code: 'FN-017', category: 'other' })).toBeNull();
    expect(matchCanonicalOnionProduct({ name: 'Garlic', product_code: 'OT-GAR', category: 'onions' })).toBeNull();
  });

  it('enforces exact pricing hierarchy: Manual > Customer-Specific > Standard > Unset', () => {
    expect(
      resolveEffectiveRate({
        manualRatePaise: 4000,
        customerPreferredPaise: 4200,
        standardPricePaise: 4500,
      })
    ).toEqual({ ratePaise: 4000, source: 'manual' });

    expect(
      resolveEffectiveRate({
        manualRatePaise: null,
        customerPreferredPaise: 4200,
        standardPricePaise: 4500,
      })
    ).toEqual({ ratePaise: 4200, source: 'customer' });

    expect(
      resolveEffectiveRate({
        manualRatePaise: null,
        customerPreferredPaise: null,
        standardPricePaise: 4500,
      })
    ).toEqual({ ratePaise: 4500, source: 'standard' });

    expect(
      resolveEffectiveRate({
        manualRatePaise: null,
        customerPreferredPaise: null,
        standardPricePaise: 0,
      })
    ).toEqual({ ratePaise: 0, source: 'unset' });
  });

  it('computes today IST date key in YYYY-MM-DD format', () => {
    // 2026-12-26T20:00:00Z is already 2026-12-27 in Asia/Kolkata (+05:30)
    expect(getTodayIstDateKey(new Date('2026-12-26T20:00:00.000Z'))).toBe('2026-12-27');
    expect(getTodayIstDateKey(new Date('2026-12-26T10:00:00.000Z'))).toBe('2026-12-26');
  });
});
