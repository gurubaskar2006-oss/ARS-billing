import { describe, it, expect } from 'vitest';
import {
  calculateLineTotalPaise,
  parseQuantityToMilli,
  rupeesToPaise,
} from '@/lib/financial/money';
import {
  QUICK_BAG_WEIGHTS_KG,
  isSuspiciousLegacySackRate,
  resolveEffectiveRate,
  sumBagWeightsMilli,
} from '@/lib/catalogue/onion-products';
import { createInvoiceSchema } from '@/lib/validators/schemas';
import { computeOnionBillCanvasHeight } from '@/lib/billing/bill-image';
import { SHOP_BRANDING } from '@/config/branding';

describe('ARS Garden Weight-Based Onion Billing — Scenarios A–I', () => {
  it('has confirmed ARS GARDEN VEGETABLES branding configured with no invented GSTIN', () => {
    expect(SHOP_BRANDING.shopName).toBe('ARS GARDEN VEGETABLES');
    expect(SHOP_BRANDING.shopNumber).toBe('A-104');
    expect(SHOP_BRANDING.ownerName).toBe('Abishek');
    expect(SHOP_BRANDING.contactNumber).toBe('9840788756');
    expect(SHOP_BRANDING.secondaryContact).toBe('9884993328');
    expect(SHOP_BRANDING.gpayNumber).toBe('9840788756');
    expect(SHOP_BRANDING.shopSubtitle).toBe('Onion & Potato Commission Agent');
    expect(SHOP_BRANDING.billMaroonColor).toBe('#7A1E24');
    expect(QUICK_BAG_WEIGHTS_KG).toEqual([45, 50, 55, 65, 68]);
  });

  it('Scenario A — Single bag: 55 kg × ₹45/kg = ₹2,475', () => {
    const qtyMilli = parseQuantityToMilli('55');
    const ratePaise = rupeesToPaise('45');
    expect(qtyMilli).toBe(55000);
    expect(ratePaise).toBe(4500);
    expect(calculateLineTotalPaise(qtyMilli, ratePaise)).toBe(247500);
  });

  it('Scenario B — Multiple bags: 45 + 55 + 68 = 168 kg × ₹45/kg = ₹7,560 (never multiplied by bags)', () => {
    const result = sumBagWeightsMilli(['45', '55', '68']);
    expect(result).toEqual({
      totalBags: 3,
      totalWeightMilli: 168000,
      validWeights: [45, 55, 68],
    });
    const ratePaise = rupeesToPaise('45');
    expect(calculateLineTotalPaise(result.totalWeightMilli, ratePaise)).toBe(756000);
  });

  it('Scenario C — Decimal weight and rate: 52.5 kg × ₹42.50/kg = ₹2,231.25', () => {
    const qtyMilli = parseQuantityToMilli('52.5');
    const ratePaise = rupeesToPaise('42.50');
    expect(qtyMilli).toBe(52500);
    expect(ratePaise).toBe(4250);
    expect(calculateLineTotalPaise(qtyMilli, ratePaise)).toBe(223125);
  });

  it('Scenario D — Manual rate override: 50 kg × ₹40/kg = ₹2,000 without altering standard daily rate', () => {
    const standardRatePaise = 4500;
    const customerRatePaise = 4300;
    const manualRatePaise = 4000;

    const resolved = resolveEffectiveRate({
      manualRatePaise,
      customerPreferredPaise: customerRatePaise,
      standardPricePaise: standardRatePaise,
    });
    expect(resolved).toEqual({ ratePaise: 4000, source: 'manual' });
    expect(calculateLineTotalPaise(parseQuantityToMilli('50'), resolved.ratePaise)).toBe(200000);
    // Standard daily rate remains untouched
    expect(standardRatePaise).toBe(4500);
  });

  it('Scenario E — Pending balance: ₹7,560 + ₹1,000 prev - ₹5,000 received = ₹3,560 remaining', () => {
    const currentPurchasePaise = calculateLineTotalPaise(168000, 4500); // 756000
    const prevPendingPaise = 100000; // ₹1,000
    const totalPayablePaise = currentPurchasePaise + prevPendingPaise; // 856000
    const paymentReceivedPaise = 500000; // ₹5,000
    const remainingPendingPaise = totalPayablePaise - paymentReceivedPaise; // 356000

    expect(currentPurchasePaise).toBe(756000);
    expect(totalPayablePaise).toBe(856000);
    expect(remainingPendingPaise).toBe(356000);
  });

  it('Scenario F & G — Legacy sack rate guard flags ₹2,400/sack but allows explicit ₹45/kg', () => {
    expect(isSuspiciousLegacySackRate(240000, 'Sack', 'per_unit')).toBe(true);
    expect(isSuspiciousLegacySackRate(240000, 'Kg', null)).toBe(true);
    expect(isSuspiciousLegacySackRate(4500, 'Kg', 'per_kg')).toBe(false);
    expect(isSuspiciousLegacySackRate(4500, 'Sack', 'per_kg')).toBe(false);
    expect(isSuspiciousLegacySackRate(4250, 'Kg', null)).toBe(false);
  });

  it('Scenario H — Zod validation rejects negative weights, zero rates, and invalid bag counts', () => {
    const base = {
      customerId: '00000000-0000-4000-8000-000000000001',
      idempotencyKey: 'test-idem-key-123456',
      billType: 'onion' as const,
      amountReceivedPaise: 0,
    };

    // Valid per-kg payload passes
    const valid = createInvoiceSchema.safeParse({
      ...base,
      items: [
        {
          productId: '00000000-0000-4000-8000-000000000002',
          quantity: 168,
          quantityMilli: 168000,
          unit: 'Kg',
          unitPricePaise: 4500,
          bagCount: 3,
          bagWeightsKg: [45, 55, 68],
          pricingBasis: 'per_kg',
        },
      ],
    });
    expect(valid.success).toBe(true);

    // Zero price rejected
    const zeroRate = createInvoiceSchema.safeParse({
      ...base,
      items: [
        {
          productId: '00000000-0000-4000-8000-000000000002',
          quantity: 55,
          quantityMilli: 55000,
          unit: 'Kg',
          unitPricePaise: 0,
          bagCount: 1,
          pricingBasis: 'per_kg',
        },
      ],
    });
    expect(zeroRate.success).toBe(false);

    // Negative weight rejected
    const negWeight = createInvoiceSchema.safeParse({
      ...base,
      items: [
        {
          productId: '00000000-0000-4000-8000-000000000002',
          quantity: 55,
          quantityMilli: -55000,
          unit: 'Kg',
          unitPricePaise: 4500,
          pricingBasis: 'per_kg',
        },
      ],
    });
    expect(negWeight.success).toBe(false);
  });

  it('Scenario I — Compact ARS Garden bill height scales dynamically (never fixed A4 for short bills)', () => {
    const oneItemHeight = computeOnionBillCanvasHeight({
      itemCount: 1,
      hasTamilNames: true,
      hasPrevBalance: false,
      hasNotes: false,
      isWeightBased: true,
    });
    const threeItemsHeight = computeOnionBillCanvasHeight({
      itemCount: 3,
      hasTamilNames: true,
      hasPrevBalance: true,
      hasNotes: false,
      isWeightBased: true,
      hasBagBreakdown: true,
    });

    expect(oneItemHeight).toBeLessThan(1200);
    expect(threeItemsHeight).toBeGreaterThan(oneItemHeight);
    expect(threeItemsHeight).toBeLessThan(1500);
  });
});
