import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateLineTotalPaise,
  parseQuantityToMilli,
  rupeesToPaise,
} from '@/lib/financial/money';
import {
  computeWeighingChargePaise,
  selectCanonicalSingleOnionProduct,
} from '@/lib/catalogue/onion-products';
import { createInvoiceSchema } from '@/lib/validators/schemas';
import { getPaymentStatusLabel, computeOnionBillCanvasHeight } from '@/lib/billing/bill-image';

const ROOT = process.cwd();

describe('ARS Garden Client Feedback — Single Onion, Weighing Charges & English-Only (Scenarios A–R)', () => {
  it('Scenario A: selects a single canonical Onion product (prefers exact "Onion", excludes Garlic)', () => {
    const withExact = [
      { id: 'g1', name: 'Garlic', product_code: 'FN-017', category: 'other' as const, billing_module: 'both' as const },
      { id: 'o-lg', name: 'Large Onion', product_code: 'FN-001', category: 'onions' as const, billing_module: 'both' as const },
      { id: 'o-single', name: 'Onion', product_code: 'ONION', category: 'onions' as const, billing_module: 'onion' as const },
    ];
    expect(selectCanonicalSingleOnionProduct(withExact)?.id).toBe('o-single');

    const legacyOnly = [
      { id: 'g1', name: 'Garlic', product_code: 'FN-017', category: 'other' as const, billing_module: 'both' as const },
      { id: 'o-sm', name: 'Small Onion', product_code: 'FN-002', category: 'onions' as const, billing_module: 'both' as const },
      { id: 'o-lg', name: 'Large Onion', product_code: 'FN-001', category: 'onions' as const, billing_module: 'both' as const },
    ];
    expect(selectCanonicalSingleOnionProduct(legacyOnly)?.id).toBe('o-lg');
  });

  it('Scenario B, C, D & E: calculates 5 sacks, 250 kg × ₹45/kg = ₹11,250 + ₹50 weighing = ₹11,300 (zero/blank safe)', () => {
    const weightMilli = parseQuantityToMilli('250');
    const ratePaise = rupeesToPaise('45');
    const purchasePaise = calculateLineTotalPaise(weightMilli, ratePaise);
    expect(purchasePaise).toBe(1_125_000); // ₹11,250

    // ₹10/sack × 5 sacks = ₹50
    const weighingPaise = computeWeighingChargePaise(5, rupeesToPaise('10'));
    expect(weighingPaise).toBe(5_000); // ₹50
    expect(purchasePaise + weighingPaise).toBe(1_130_000); // ₹11,300

    // Zero weighing charge -> ₹0
    expect(computeWeighingChargePaise(5, 0)).toBe(0);
    // Negative charge clamped safely to 0
    expect(computeWeighingChargePaise(5, -500)).toBe(0);
  });

  it('Scenario F, G & H: multiple Onion rows sum weight and sacks independently without multiplying weight × sacks', () => {
    const r1 = calculateLineTotalPaise(parseQuantityToMilli('120'), rupeesToPaise('40')); // ₹4,800
    const r2 = calculateLineTotalPaise(parseQuantityToMilli('130.5'), rupeesToPaise('42.50')); // ₹5,546.25
    const totalSacks = 2 + 3;
    const weighing = computeWeighingChargePaise(totalSacks, rupeesToPaise('10')); // ₹50
    expect(r1).toBe(480_000);
    expect(r2).toBe(554_625);
    expect(r1 + r2 + weighing).toBe(1_039_625); // ₹10,396.25
  });

  it('Scenario I: exact client example — ₹11,250 + ₹50 + ₹2,000 prev - ₹10,000 received = ₹3,300 remaining', () => {
    const onionSubtotal = calculateLineTotalPaise(parseQuantityToMilli('250'), rupeesToPaise('45'));
    const weighingTotal = computeWeighingChargePaise(5, rupeesToPaise('10'));
    const currentBillTotal = onionSubtotal + weighingTotal;
    const previousPending = 200_000; // ₹2,000
    const totalPayable = currentBillTotal + previousPending; // ₹13,300
    const paymentReceived = 1_000_000; // ₹10,000
    const remainingPending = totalPayable - paymentReceived; // ₹3,300

    expect(currentBillTotal).toBe(1_130_000);
    expect(totalPayable).toBe(1_330_000);
    expect(remainingPending).toBe(330_000);
  });

  it('Scenario M & N: English-only UI, no LanguageSwitcher, no spinner arrows, direct-typing inputs', () => {
    const appShell = fs.readFileSync(path.join(ROOT, 'src/components/layout/AppShell.tsx'), 'utf8');
    expect(appShell).not.toContain('LanguageSwitcher');

    const settingsClient = fs.readFileSync(path.join(ROOT, 'src/components/settings/SettingsClient.tsx'), 'utf8');
    expect(settingsClient).not.toContain('Tamil Mode');
    expect(settingsClient).not.toContain('Languages');

    const onionClient = fs.readFileSync(path.join(ROOT, 'src/components/billing/OnionBillClient.tsx'), 'utf8');
    expect(onionClient).not.toContain('DailyPricesDialog');
    expect(onionClient).not.toContain('QUICK_BAG_WEIGHTS_KG');
    expect(onionClient).toContain('Weighing Charge per Sack (₹)');
    expect(onionClient).toContain('inputMode="decimal"');
    expect(onionClient).toContain('inputMode="numeric"');

    const paymentPanel = fs.readFileSync(path.join(ROOT, 'src/components/billing/PaymentDetailsPanel.tsx'), 'utf8');
    expect(paymentPanel).toContain('type="text"');
    expect(paymentPanel).toContain('inputMode="decimal"');

    const globalsCss = fs.readFileSync(path.join(ROOT, 'src/app/globals.css'), 'utf8');
    expect(globalsCss).toContain('-webkit-inner-spin-button');
    expect(globalsCss).toContain('textfield');

    expect(getPaymentStatusLabel(1_130_000, 1_130_000)).toBe('PAID');
    expect(getPaymentStatusLabel(1_130_000, 500_000)).toBe('PARTIALLY PAID');
    expect(getPaymentStatusLabel(1_130_000, 0)).toBe('UNPAID');
  });

  it('Scenario Q: Zod validates weighingChargePerSackPaise and rejects negative charges', () => {
    const base = {
      customerId: '00000000-0000-4000-8000-000000000001',
      idempotencyKey: 'weighing-test-key-0001',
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

    expect(createInvoiceSchema.safeParse({ ...base, weighingChargePerSackPaise: 1000 }).success).toBe(true);
    expect(createInvoiceSchema.safeParse({ ...base, weighingChargePerSackPaise: 0 }).success).toBe(true);
    expect(createInvoiceSchema.safeParse({ ...base, weighingChargePerSackPaise: -100 }).success).toBe(false);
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
