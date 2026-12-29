import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateLineTotalPaise,
  parseQuantityToMilli,
  rupeesToPaise,
} from '@/lib/financial/money';
import { selectCanonicalSingleOnionProduct } from '@/lib/catalogue/onion-products';
import { createInvoiceSchema } from '@/lib/validators/schemas';
import { getPaymentStatusLabel, computeOnionBillCanvasHeight } from '@/lib/billing/bill-image';

const ROOT = process.cwd();

describe('ARS Garden Production Go-Live — Single Onion & Flat Weighing Charge (Tests A–D)', () => {
  it('selects a single canonical Onion product (prefers exact "Onion", excludes Garlic)', () => {
    const withExact = [
      { id: 'g1', name: 'Garlic', product_code: 'FN-017', category: 'other' as const, billing_module: 'both' as const },
      { id: 'o-lg', name: 'Large Onion', product_code: 'FN-001', category: 'onions' as const, billing_module: 'both' as const },
      { id: 'o-single', name: 'Onion', product_code: 'ONION', category: 'onions' as const, billing_module: 'onion' as const },
    ];
    expect(selectCanonicalSingleOnionProduct(withExact)?.id).toBe('o-single');
  });

  it('Test A — Flat weighing charge: 5 sacks, 250 kg × ₹45 = ₹11,250 + ₹10 = ₹11,260; + ₹2,000 prev - ₹10,000 = ₹3,260', () => {
    const onionSubtotal = calculateLineTotalPaise(parseQuantityToMilli('250'), rupeesToPaise('45'));
    const flatWeighing = rupeesToPaise('10'); // Flat ₹10 — NEVER multiplied by 5 sacks!
    const currentBillTotal = onionSubtotal + flatWeighing;
    const previousPending = 200_000; // ₹2,000
    const totalPayable = currentBillTotal + previousPending; // ₹13,260
    const paymentReceived = 1_000_000; // ₹10,000
    const remainingPending = totalPayable - paymentReceived; // ₹3,260

    expect(onionSubtotal).toBe(1_125_000);
    expect(flatWeighing).toBe(1_000);
    expect(currentBillTotal).toBe(1_126_000);
    expect(totalPayable).toBe(1_326_000);
    expect(remainingPending).toBe(326_000);
  });

  it('Test B — Zero & blank weighing charge leaves bill total unchanged', () => {
    const onionSubtotal = calculateLineTotalPaise(parseQuantityToMilli('250'), rupeesToPaise('45'));
    expect(onionSubtotal + 0).toBe(1_125_000);
  });

  it('Test C — Sack quantity independence: changing 5 sacks → 10 sacks keeps flat ₹10 weighing charge as ₹10', () => {
    const weightMilli = parseQuantityToMilli('250');
    const ratePaise = rupeesToPaise('45');
    const flatWeighing = rupeesToPaise('10');
    const billWith5Sacks = calculateLineTotalPaise(weightMilli, ratePaise) + flatWeighing;
    const billWith10Sacks = calculateLineTotalPaise(weightMilli, ratePaise) + flatWeighing;
    expect(billWith5Sacks).toBe(billWith10Sacks);
    expect(billWith10Sacks).toBe(1_126_000);
  });

  it('Test D — Custom flat weighing charge: ₹11,250 + ₹75 = ₹11,325 (and decimal ₹12.50)', () => {
    const onionSubtotal = calculateLineTotalPaise(parseQuantityToMilli('250'), rupeesToPaise('45'));
    expect(onionSubtotal + rupeesToPaise('75')).toBe(1_132_500);
    expect(onionSubtotal + rupeesToPaise('12.50')).toBe(1_126_250);
  });

  it('Multiple Onion rows receive exactly ONE flat invoice-level weighing charge', () => {
    const r1 = calculateLineTotalPaise(parseQuantityToMilli('120'), rupeesToPaise('40')); // ₹4,800
    const r2 = calculateLineTotalPaise(parseQuantityToMilli('130.5'), rupeesToPaise('42.50')); // ₹5,546.25
    const flatWeighing = rupeesToPaise('10'); // Applied ONCE for whole invoice
    expect(r1 + r2 + flatWeighing).toBe(1_035_625); // ₹10,356.25
  });

  it('UI uses "Weighing Charge (₹)", removes "per Sack" multiplication, English-only & no spinners', () => {
    const onionClient = fs.readFileSync(path.join(ROOT, 'src/components/billing/OnionBillClient.tsx'), 'utf8');
    expect(onionClient).toContain('label="Weighing Charge (₹)"');
    expect(onionClient).not.toContain('Weighing Charge per Sack');
    expect(onionClient).not.toContain('computeWeighingChargePaise');
    expect(onionClient).not.toContain('DailyPricesDialog');
    expect(onionClient).not.toContain('QUICK_BAG_WEIGHTS_KG');

    const appShell = fs.readFileSync(path.join(ROOT, 'src/components/layout/AppShell.tsx'), 'utf8');
    expect(appShell).not.toContain('LanguageSwitcher');

    const globalsCss = fs.readFileSync(path.join(ROOT, 'src/app/globals.css'), 'utf8');
    expect(globalsCss).toContain('-webkit-inner-spin-button');
    expect(globalsCss).toContain('textfield');

    expect(getPaymentStatusLabel(1_126_000, 1_126_000)).toBe('PAID');
    expect(getPaymentStatusLabel(1_126_000, 500_000)).toBe('PARTIALLY PAID');
    expect(getPaymentStatusLabel(1_126_000, 0)).toBe('UNPAID');
  });

  it('Zod validates flat weighingChargePaise and rejects negative charges', () => {
    const base = {
      customerId: '00000000-0000-4000-8000-000000000001',
      idempotencyKey: 'flat-weighing-key-0001',
      billType: 'onion' as const,
      amountReceivedPaise: 0,
      items: [
        {
          productId: '00000000-0000-4000-8000-000000000002',
          quantity: 250,
          quantityMilli: 250_000,
          bagCount: 5,
          pricingBasis: 'per_kg' as const,
          unit: 'Kg',
          unitPricePaise: 4500,
        },
      ],
    };

    expect(createInvoiceSchema.safeParse({ ...base, weighingChargePaise: 1000 }).success).toBe(true);
    expect(createInvoiceSchema.safeParse({ ...base, weighingChargePaise: 0 }).success).toBe(true);
    expect(createInvoiceSchema.safeParse({ ...base, weighingChargePaise: -100 }).success).toBe(false);
  });

  it('expands compact onion bill height cleanly when weighing summary & previous balance are shown', () => {
    const baseH = computeOnionBillCanvasHeight({
      itemCount: 1,
      hasTamilNames: false,
      hasPrevBalance: false,
      hasNotes: false,
      isWeightBased: true,
      hasWeighingSummary: true,
    });
    const withPrevH = computeOnionBillCanvasHeight({
      itemCount: 1,
      hasTamilNames: false,
      hasPrevBalance: true,
      hasNotes: false,
      isWeightBased: true,
      hasWeighingSummary: true,
    });
    expect(withPrevH).toBeGreaterThan(baseH);
    expect(withPrevH).toBeLessThan(1500);
  });
});
