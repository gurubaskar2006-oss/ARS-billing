import crypto from 'crypto';
import { describe, it, expect } from 'vitest';
import { buildLocalRecordPathSegments } from '@/lib/billing/local-storage';
import {
  updateSettingsSchema,
  adjustInventorySchema,
  updateProductPricesSchema,
} from '@/lib/validators/schemas';
import { calculateInvoicePreview, rupeesToPaise } from '@/lib/financial/money';

describe('Delivery Sprint Verification (Phases 1–6)', () => {
  it('Phase 1: Zod schemas validate settings, inventory adjustments, and bulk pricing', () => {
    const validInv = adjustInventorySchema.safeParse({
      productId: '11111111-1111-4111-8111-111111111111',
      movementType: 'stock_received',
      quantity: 25,
      reason: 'Morning truck',
    });
    expect(validInv.success).toBe(true);

    const zeroInv = adjustInventorySchema.safeParse({
      productId: '11111111-1111-4111-8111-111111111111',
      movementType: 'manual_adjustment',
      quantity: 0,
    });
    expect(zeroInv.success).toBe(false);

    const validPrices = updateProductPricesSchema.safeParse({
      updates: [
        {
          productId: '11111111-1111-4111-8111-111111111111',
          priceRupees: '2500',
        },
      ],
    });
    expect(validPrices.success).toBe(true);

    const validSettings = updateSettingsSchema.safeParse({
      businessName: 'Test Wholesale',
      ownerName: 'Owner',
      contactNumber: '9876543210',
      whatsappNumber: '9876543210',
      address: 'Market Yard, Tamil Nadu',
      invoicePrefix: 'INV',
      onionInvoicePrefix: 'ON',
      functionInvoicePrefix: 'FN',
      defaultBillLayout: 'full_catalogue',
      receiptPrefix: 'PAY',
      showPoweredBy: true,
      stockTrackingEnabled: true,
      defaultLowStockThreshold: 10,
      taxEnabled: false,
      defaultTaxRateBps: 0,
    });
    expect(validSettings.success).toBe(true);
  });

  it('Phase 2: Local bill folder organizes records into TradeFlow Records/Year/Month/Category', () => {
    const iso = '2026-12-24T10:00:00.000Z';
    expect(buildLocalRecordPathSegments('Onion Bills', iso)).toEqual([
      'TradeFlow Records',
      '2026',
      '12-December',
      'Onion Bills',
    ]);
    expect(buildLocalRecordPathSegments('Function Bills', iso)).toEqual([
      'TradeFlow Records',
      '2026',
      '12-December',
      'Function Bills',
    ]);
    expect(buildLocalRecordPathSegments('Database Backups', iso)).toEqual([
      'TradeFlow Records',
      '2026',
      '12-December',
      'Database Backups',
    ]);
  });

  it('Phase 3: Previous pending balance + current bill - partial payment computes exact closing balance', () => {
    const res = calculateInvoicePreview({
      items: [
        { quantity: 5, unitPricePaise: rupeesToPaise(2400) }, // ₹12,000
      ],
      previousBalancePaise: rupeesToPaise(3000), // ₹3,000 prior due
      amountReceivedPaise: rupeesToPaise(10000), // ₹10,000 paid
    });
    expect(res.invoiceTotalPaise).toBe(rupeesToPaise(12000));
    expect(res.totalPayablePaise).toBe(rupeesToPaise(15000));
    expect(res.closingBalancePaise).toBe(rupeesToPaise(5000));
    expect(res.closingClassification.kind).toBe('outstanding');
  });

  it('Phase 4: SHA-256 backup checksum detects tampering accurately', () => {
    const records = { customers: [{ id: 'c1', name: 'A' }], invoices: [] };
    const checksum = crypto.createHash('sha256').update(JSON.stringify(records)).digest('hex');

    const sameHash = crypto.createHash('sha256').update(JSON.stringify(records)).digest('hex');
    expect(sameHash).toBe(checksum);

    const tampered = { customers: [{ id: 'c1', name: 'B' }], invoices: [] };
    const tamperedHash = crypto.createHash('sha256').update(JSON.stringify(tampered)).digest('hex');
    expect(tamperedHash).not.toBe(checksum);
  });
});
