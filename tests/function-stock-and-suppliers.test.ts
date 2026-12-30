import { describe, it, expect } from 'vitest';
import {
  buildCustomerReminderWhatsAppText,
  buildSupplierStatementWhatsAppText,
  computeAccountSummaryMetrics,
  computeStatementForRange,
} from '@/lib/accounts/statement-math';
import {
  manualCustomerEntrySchema,
  supplierPaymentSchema,
  supplierSchema,
  supplierSupplySchema,
} from '@/lib/validators/schemas';

describe('Phase 1–8: Function Stock Fix & Customer/Supplier Account Book', () => {
  it('computes Money to Receive, Money to Pay, and separates advances accurately', () => {
    const summary = computeAccountSummaryMetrics(
      [
        { current_balance_paise: 400_000 },  // ₹4,000 receivable
        { current_balance_paise: 250_000 },  // ₹2,500 receivable
        { current_balance_paise: -100_000 }, // ₹1,000 advance credit
      ],
      [
        { current_balance_paise: 1_000_000 }, // ₹10,000 payable
        { current_balance_paise: -300_000 },  // ₹3,000 advance paid
      ]
    );
    expect(summary).toEqual({
      moneyToReceivePaise: 650_000,
      customerAdvancePaise: 100_000,
      moneyToPayPaise: 1_000_000,
      supplierAdvancePaise: 300_000,
    });
  });

  it('Scenarios 5, 6, 7 & 20: customer ledger opening ₹2,000 + bill ₹10,000 - paid ₹8,000 - standalone ₹1,500 = ₹2,500', () => {
    const entries = [
      {
        created_at: '2026-11-15T06:00:00.000Z',
        debit_paise: 200_000,
        credit_paise: 0,
        balance_after_paise: 200_000,
        description: 'Opening balance',
      },
      {
        created_at: '2026-12-05T06:00:00.000Z',
        debit_paise: 1_000_000,
        credit_paise: 0,
        balance_after_paise: 1_200_000,
        description: 'Function Bill FN-000001',
      },
      {
        created_at: '2026-12-05T06:01:00.000Z',
        debit_paise: 0,
        credit_paise: 800_000,
        balance_after_paise: 400_000,
        description: 'Payment received (CASH)',
      },
      {
        created_at: '2026-12-10T06:00:00.000Z',
        debit_paise: 0,
        credit_paise: 150_000,
        balance_after_paise: 250_000,
        description: 'Standalone payment',
      },
    ];

    const allTime = computeStatementForRange(entries);
    expect(allTime.openingBalancePaise).toBe(0);
    expect(allTime.closingBalancePaise).toBe(250_000); // ₹2,500

    const decOnly = computeStatementForRange(entries, '2026-12-01', '2026-12-31');
    expect(decOnly.openingBalancePaise).toBe(200_000); // ₹2,000 carried forward
    expect(decOnly.totalDebitPaise).toBe(1_000_000);
    expect(decOnly.totalCreditPaise).toBe(950_000);
    expect(decOnly.closingBalancePaise).toBe(250_000); // ₹2,500
  });

  it('Scenarios 11 & 12: supplier opening ₹5,000 + supply ₹25,000 - paid ₹20,000 = ₹10,000 payable', () => {
    const entries = [
      {
        created_at: '2026-12-01T06:00:00.000Z',
        debit_paise: 500_000,
        credit_paise: 0,
        balance_after_paise: 500_000,
        description: 'Opening balance',
      },
      {
        created_at: '2026-12-15T06:00:00.000Z',
        debit_paise: 2_500_000,
        credit_paise: 0,
        balance_after_paise: 3_000_000,
        description: 'Supply SP-000001 (Lot LOT-42)',
      },
      {
        created_at: '2026-12-15T06:01:00.000Z',
        debit_paise: 0,
        credit_paise: 2_000_000,
        balance_after_paise: 1_000_000,
        description: 'Payment made (UPI)',
      },
    ];
    const stmt = computeStatementForRange(entries);
    expect(stmt.closingBalancePaise).toBe(1_000_000); // ₹10,000
  });

  it('validates supplier, multi-lot supply, payment, and manual customer adjustment schemas', () => {
    expect(
      supplierSchema.safeParse({
        name: 'Nasik Onion Traders',
        mobile: '9840788756',
        openingBalanceRupees: '5000',
        openingBalanceType: 'payable',
      }).success
    ).toBe(true);

    expect(
      supplierSupplySchema.safeParse({
        supplierId: '00000000-0000-4000-8000-000000000001',
        idempotencyKey: 'supply-idem-key-0001',
        supplyDate: '2026-12-30',
        lotNumber: 'LOT-42',
        purchaseAmountPaise: 2_500_000,
        amountPaidPaise: 2_000_000,
        paymentMethod: 'upi',
        addToInventory: false,
      }).success
    ).toBe(true);

    expect(
      supplierPaymentSchema.safeParse({
        supplierId: '00000000-0000-4000-8000-000000000001',
        idempotencyKey: 'sup-pay-key-0001',
        paymentDate: '2026-12-30',
        amountPaise: 500_000,
        paymentMethod: 'cash',
      }).success
    ).toBe(true);

    expect(
      manualCustomerEntrySchema.safeParse({
        idempotencyKey: 'manual-cust-0001',
        entryType: 'debit_adjustment',
        amountPaise: 50_000,
        reason: 'Old balance correction',
      }).success
    ).toBe(true);
    // Reject empty reason
    expect(
      manualCustomerEntrySchema.safeParse({
        idempotencyKey: 'manual-cust-0002',
        entryType: 'debit_adjustment',
        amountPaise: 50_000,
        reason: '',
      }).success
    ).toBe(false);
  });

  it('builds concise English WhatsApp messages for customer reminder and supplier statement', () => {
    const custMsg = buildCustomerReminderWhatsAppText({
      businessName: 'ARS GARDEN VEGETABLES',
      customerName: 'Ramesh',
      balancePaise: 250_000,
    });
    expect(custMsg).toContain('Ramesh');
    expect(custMsg).toContain('₹2,500');
    expect(custMsg).toContain('ARS GARDEN VEGETABLES');

    const supMsg = buildSupplierStatementWhatsAppText({
      businessName: 'ARS GARDEN VEGETABLES',
      supplierName: 'Nasik Traders',
      balancePaise: 1_000_000,
    });
    expect(supMsg).toContain('Nasik Traders');
    expect(supMsg).toContain('₹10,000');
  });
});
