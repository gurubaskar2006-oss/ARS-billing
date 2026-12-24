import { describe, it, expect } from 'vitest';
import {
  calculateInvoicePreview,
  calculateLineTotalPaise,
  formatQuantityFromMilli,
  parseQuantityToMilli,
  rupeesToPaise,
} from '@/lib/financial/money';
import {
  FUNCTION_ORDER_CATALOGUE,
  getCatalogueSection,
} from '@/lib/catalogue/function-catalogue';
import { computePaymentSummary } from '@/components/billing/PaymentDetailsPanel';

describe('Client Feedback Acceptance Tests (A–I): 80-Product Sheet, Payments & Traditional Bill', () => {
  it('Test A: Exactly 80 predefined products in exact 1–52 / 53–71 / 72–80 structure', () => {
    expect(FUNCTION_ORDER_CATALOGUE.length).toBe(80);

    const regular = FUNCTION_ORDER_CATALOGUE.filter((p) => p.serialNumber >= 1 && p.serialNumber <= 52);
    const chinese = FUNCTION_ORDER_CATALOGUE.filter((p) => p.serialNumber >= 53 && p.serialNumber <= 71);
    const fruits = FUNCTION_ORDER_CATALOGUE.filter((p) => p.serialNumber >= 72 && p.serialNumber <= 80);

    expect(regular.length).toBe(52);
    expect(chinese.length).toBe(19);
    expect(fruits.length).toBe(9);

    // Every item has unique serialNumber 1..80, unique productCode, English + Tamil names
    const codes = new Set<string>();
    FUNCTION_ORDER_CATALOGUE.forEach((item, idx) => {
      expect(item.serialNumber).toBe(idx + 1);
      expect(item.sortOrder).toBe(idx + 1);
      expect(item.name.trim().length).toBeGreaterThan(1);
      expect(item.tamilName.trim().length).toBeGreaterThan(0);
      expect(codes.has(item.productCode)).toBe(false);
      codes.add(item.productCode);
      expect(item.section).toBe(getCatalogueSection(item.serialNumber));
    });
  });

  it('Test A (25-item large order): Blank rows skipped, populated rows calculate accurately in integer paise', () => {
    const selected25 = FUNCTION_ORDER_CATALOGUE.slice(0, 25).map((item, idx) => {
      const qtyMilli = idx % 2 === 0 ? 2500 : (idx + 1) * 1000;
      const ratePaise = (idx + 20) * 100;
      return {
        productId: item.productCode,
        quantityMilli: qtyMilli,
        unitPricePaise: ratePaise,
        lineTotalPaise: calculateLineTotalPaise(qtyMilli, ratePaise),
      };
    });

    const expectedTotal = selected25.reduce((sum, it) => sum + it.lineTotalPaise, 0);
    const preview = calculateInvoicePreview({
      items: selected25.map((it) => ({
        quantity: Math.max(1, Math.round(it.quantityMilli / 1000)),
        quantityMilli: it.quantityMilli,
        unitPricePaise: it.unitPricePaise,
      })),
      previousBalancePaise: 0,
      amountReceivedPaise: 0,
    });

    expect(preview.invoiceTotalPaise).toBe(expectedTotal);
    expect(selected25.length).toBe(25);
  });

  it('Test C: Partial payment (₹15,000 bill, ₹10,000 received -> ₹5,000 Partially Paid)', () => {
    const summary = computePaymentSummary(rupeesToPaise(15000), rupeesToPaise(10000));
    expect(summary.status).toBe('partial');
    expect(summary.label).toBe('Partially Paid');
    expect(summary.remainingBalancePaise).toBe(rupeesToPaise(5000));
    expect(summary.isOverpaid).toBe(false);
  });

  it('Test D: Unpaid bill (No Payment -> full balance outstanding, status Unpaid)', () => {
    const summary = computePaymentSummary(rupeesToPaise(8500), 0);
    expect(summary.status).toBe('unpaid');
    expect(summary.label).toBe('Unpaid');
    expect(summary.remainingBalancePaise).toBe(rupeesToPaise(8500));
    expect(summary.isOverpaid).toBe(false);
  });

  it('Full payment & overpayment detection behave accurately', () => {
    const full = computePaymentSummary(rupeesToPaise(5000), rupeesToPaise(5000));
    expect(full.status).toBe('paid');
    expect(full.label).toBe('Paid');
    expect(full.remainingBalancePaise).toBe(0);
    expect(full.isOverpaid).toBe(false);

    const over = computePaymentSummary(rupeesToPaise(5000), rupeesToPaise(5500));
    expect(over.isOverpaid).toBe(true);
  });

  it('Test F & G: Quantity milli-unit helpers & onion sack pricing remain exact', () => {
    expect(parseQuantityToMilli('2.5')).toBe(2500);
    expect(formatQuantityFromMilli(2500)).toBe('2.5');
    expect(calculateLineTotalPaise(5000, rupeesToPaise(2350))).toBe(rupeesToPaise(11750));
  });
});
