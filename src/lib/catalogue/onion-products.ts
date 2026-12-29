/**
 * Confirmed 3-Variety Weight-Based Onion Billing Catalogue (ARS GARDEN VEGETABLES)
 *
 * Exact active varieties:
 *   1. Small Onion  — சின்ன வெங்காயம் (₹/kg)
 *   2. Medium Onion — நடுத்தர வெங்காயம் (₹/kg)
 *   3. Large Onion  — பெரிய வெங்காயம் (₹/kg)
 *
 * Billing calculation:
 *   Line Amount = Total Actual Weight (Kg) × Selling Rate per Kg
 *   NEVER multiply total weight by bag count!
 *
 * Legacy per-sack products and Garlic are excluded from regular Onion Billing UI
 * without deleting historical rows or affecting Marriage/Function Orders.
 */

import type { Product } from '@/types/database';

export interface CanonicalOnionProduct {
  key: 'small_onion' | 'medium_onion' | 'large_onion';
  exactNames: string[];
  legacyFallbackNames: string[];
  exactCodes: string[];
  displayName: string;
  tamilName: string;
  order: number;
}

export const QUICK_BAG_WEIGHTS_KG = [45, 50, 55, 65, 68] as const;

export const CANONICAL_ONION_PRODUCTS: CanonicalOnionProduct[] = [
  {
    key: 'small_onion',
    exactNames: ['small onion'],
    legacyFallbackNames: ['small onion sack'],
    exactCodes: ['FN-002', 'ON-SML', 'ONION-SM'],
    displayName: 'Small Onion',
    tamilName: 'சின்ன வெங்காயம்',
    order: 1,
  },
  {
    key: 'medium_onion',
    exactNames: ['medium onion'],
    legacyFallbackNames: ['medium onion sack'],
    exactCodes: ['ON-MED', 'ONION-MD'],
    displayName: 'Medium Onion',
    tamilName: 'நடுத்தர வெங்காயம்',
    order: 2,
  },
  {
    key: 'large_onion',
    exactNames: ['large onion', 'big onion'],
    legacyFallbackNames: ['large onion sack'],
    exactCodes: ['FN-001', 'ON-BIG', 'ON-LRG', 'ONION-LG'],
    displayName: 'Large Onion',
    tamilName: 'பெரிய வெங்காயம்',
    order: 3,
  },
];

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function matchCanonicalOnionProduct(
  product: Pick<Product, 'name' | 'product_code' | 'category'>
): CanonicalOnionProduct | null {
  const normName = normalizeName(product.name);
  const normCode = (product.product_code ?? '').trim().toUpperCase();

  // Strictly exclude Garlic and non-onion items
  if (
    normName.includes('garlic') ||
    normName.includes('பூண்டு') ||
    normCode === 'FN-017' ||
    normCode === 'OT-GAR'
  ) {
    return null;
  }

  for (const canon of CANONICAL_ONION_PRODUCTS) {
    if (
      canon.exactNames.includes(normName) ||
      canon.legacyFallbackNames.includes(normName) ||
      canon.exactCodes.includes(normCode)
    ) {
      return canon;
    }
  }
  return null;
}

/**
 * Returns EXACTLY the 3 active onion varieties in order:
 *   Small Onion, Medium Onion, Large Onion
 * Prefers exact per-kg names over legacy "* Sack" rows if both exist in DB.
 */
export function filterAndOrderOnionProducts<
  T extends Pick<Product, 'id' | 'name' | 'product_code' | 'category' | 'billing_module'>,
>(products: T[]): T[] {
  const matched = new Map<string, T>();

  for (const product of products) {
    const canon = matchCanonicalOnionProduct(product);
    if (!canon) continue;
    const existing = matched.get(canon.key);
    if (!existing) {
      matched.set(canon.key, product);
    } else {
      const currExact = canon.exactNames.includes(normalizeName(product.name));
      const prevExact = canon.exactNames.includes(normalizeName(existing.name));
      if (currExact && !prevExact) {
        matched.set(canon.key, product);
      }
    }
  }

  return CANONICAL_ONION_PRODUCTS
    .map((canon) => matched.get(canon.key))
    .filter((p): p is T => Boolean(p));
}

export function getTodayIstDateKey(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now); // YYYY-MM-DD
}

export function resolveEffectiveRate(params: {
  manualRatePaise?: number | null;
  customerPreferredPaise?: number | null;
  standardPricePaise: number;
}): { ratePaise: number; source: 'manual' | 'customer' | 'standard' | 'unset' } {
  if (typeof params.manualRatePaise === 'number' && params.manualRatePaise > 0) {
    return { ratePaise: params.manualRatePaise, source: 'manual' };
  }
  if (typeof params.customerPreferredPaise === 'number' && params.customerPreferredPaise > 0) {
    return { ratePaise: params.customerPreferredPaise, source: 'customer' };
  }
  if (params.standardPricePaise > 0) {
    return { ratePaise: params.standardPricePaise, source: 'standard' };
  }
  return { ratePaise: 0, source: 'unset' };
}

/**
 * Guard against accidentally treating legacy per-sack prices (e.g. ₹2,400/sack)
 * as per-kg prices (₹2,400/kg!). Any onion product rate > ₹500/kg is flagged for explicit re-entry.
 */
export function isSuspiciousLegacySackRate(
  ratePaise: number,
  productUnit?: string | null,
  pricingBasis?: string | null
): boolean {
  if (pricingBasis === 'per_kg') return false;
  if (productUnit && productUnit.trim().toLowerCase().includes('sack') && ratePaise > 50000) {
    return true;
  }
  // Wholesale onion prices are normally well under ₹500/kg
  return ratePaise > 50000;
}

/**
 * Single Canonical Onion Product selector (supersedes 3-variety billing).
 * Prefers an exact "Onion" product row; otherwise safely falls back to the
 * primary existing onion row (never Garlic or unrelated vegetables).
 */
export function selectCanonicalSingleOnionProduct<
  T extends Pick<Product, 'id' | 'name' | 'product_code' | 'category' | 'billing_module'>,
>(products: T[]): T | null {
  const nonGarlic = products.filter((p) => {
    const n = normalizeName(p.name);
    const c = (p.product_code ?? '').trim().toUpperCase();
    return !n.includes('garlic') && c !== 'FN-017' && c !== 'OT-GAR';
  });

  // 1. Exact "Onion" product row
  const exactOnion = nonGarlic.find((p) => normalizeName(p.name) === 'onion');
  if (exactOnion) return exactOnion;

  // 2. Canonical Large / Big / Small / Medium Onion row fallback (never deletes historical rows)
  const ordered = filterAndOrderOnionProducts(nonGarlic);
  if (ordered.length > 0) {
    const large = ordered.find((p) => matchCanonicalOnionProduct(p)?.key === 'large_onion');
    return large ?? ordered[0];
  }

  return null;
}

/**
 * Pure integer weighing charge calculation:
 *   Total Weighing Charge = Total Sacks × Weighing Charge per Sack (paise)
 * Independent of onion weight and rate per kg.
 */
export function computeWeighingChargePaise(
  totalSacks: number,
  chargePerSackPaise: number
): number {
  const sacks = Math.max(0, Math.trunc(totalSacks));
  const rate = Math.max(0, Math.trunc(chargePerSackPaise));
  return sacks * rate;
}

/**
 * Pure integer sum of individual bag weights (in milli-kg) to avoid float drift.
 */
export function sumBagWeightsMilli(bagWeights: string[]): {
  totalBags: number;
  totalWeightMilli: number;
  validWeights: number[];
} {
  let totalMilli = 0;
  const validWeights: number[] = [];
  for (const raw of bagWeights) {
    const cleaned = raw.trim();
    if (!cleaned || !/^\d+(\.\d{1,3})?$/.test(cleaned)) continue;
    const [whole, frac = ''] = cleaned.split('.');
    const milli = parseInt(whole, 10) * 1000 + parseInt(frac.padEnd(3, '0'), 10);
    if (milli > 0) {
      totalMilli += milli;
      validWeights.push(milli / 1000);
    }
  }
  return {
    totalBags: validWeights.length,
    totalWeightMilli: totalMilli,
    validWeights,
  };
}
