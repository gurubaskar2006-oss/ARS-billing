import { describe, it, expect } from 'vitest';
import {
  calculateInvoicePreview,
  classifyBalance,
  formatINR,
  rupeesToPaise,
} from '@/lib/financial/money';
import { normalizeIndianPhone } from '@/lib/financial/phone';

/**
 * Stateful transactional ledger & inventory simulator mirroring PostgreSQL RPCs
 * (create_invoice_tx, record_payment_tx, cancel_invoice_tx, update_product_prices_tx)
 */
class LedgerEngine {
  private businesses = new Map<string, Set<string>>(); // businessId -> userIds
  private products = new Map<string, { businessId: string; pricePaise: number; stock: number; track: boolean }>();
  private customers = new Map<string, { businessId: string; balancePaise: number }>();
  private ledger: Array<{
    businessId: string;
    customerId: string;
    type: string;
    debitPaise: number;
    creditPaise: number;
    balanceAfterPaise: number;
  }> = [];
  private invoices = new Map<
    string,
    {
      id: string;
      businessId: string;
      customerId: string;
      status: 'posted' | 'cancelled';
      items: Array<{ productId: string; qty: number; unitPricePaise: number }>;
      totalPaise: number;
      receivedPaise: number;
      prevBalancePaise: number;
      closingBalancePaise: number;
    }
  >();
  private idempotency = new Map<string, string>();
  private lockQueue = Promise.resolve();

  seedBusiness(businessId: string, ownerUserId: string) {
    this.businesses.set(businessId, new Set([ownerUserId]));
  }

  seedProduct(id: string, businessId: string, pricePaise: number, stock: number, track = true) {
    this.products.set(id, { businessId, pricePaise, stock, track });
  }

  seedCustomer(id: string, businessId: string, openingPaise = 0) {
    this.customers.set(id, { businessId, balancePaise: openingPaise });
    if (openingPaise !== 0) {
      this.ledger.push({
        businessId,
        customerId: id,
        type: 'opening_balance',
        debitPaise: openingPaise > 0 ? openingPaise : 0,
        creditPaise: openingPaise < 0 ? Math.abs(openingPaise) : 0,
        balanceAfterPaise: openingPaise,
      });
    }
  }

  private assertAccess(businessId: string, userId: string) {
    const members = this.businesses.get(businessId);
    if (!members || !members.has(userId)) {
      throw new Error('Unauthorized: cross-business access denied');
    }
  }

  updateProductPrice(businessId: string, userId: string, productId: string, newPricePaise: number) {
    this.assertAccess(businessId, userId);
    const p = this.products.get(productId);
    if (!p || p.businessId !== businessId) throw new Error('Product not found');
    p.pricePaise = newPricePaise;
  }

  async createInvoiceTx(params: {
    businessId: string;
    userId: string;
    customerId: string;
    idempotencyKey: string;
    items: Array<{ productId: string; qty: number; unitPricePaise?: number }>;
    amountReceivedPaise: number;
  }) {
    // Serialize like PostgreSQL SELECT ... FOR UPDATE on customer/product rows
    const run = this.lockQueue.then(() => {
      this.assertAccess(params.businessId, params.userId);
      const idemKey = `${params.businessId}:${params.idempotencyKey}`;
      const existingId = this.idempotency.get(idemKey);
      if (existingId) return this.invoices.get(existingId)!;

      const cust = this.customers.get(params.customerId);
      if (!cust || cust.businessId !== params.businessId) throw new Error('Customer not found');

      const prevBalance = this.ledger
        .filter((l) => l.customerId === params.customerId)
        .reduce((s, l) => s + l.debitPaise - l.creditPaise, 0);

      const resolvedItems = params.items.map((it) => {
        const prod = this.products.get(it.productId);
        if (!prod || prod.businessId !== params.businessId) throw new Error('Product not found');
        if (prod.track && prod.stock < it.qty) throw new Error('Insufficient stock');
        return {
          productId: it.productId,
          qty: it.qty,
          unitPricePaise: it.unitPricePaise ?? prod.pricePaise,
        };
      });

      const preview = calculateInvoicePreview({
        items: resolvedItems.map((i) => ({ quantity: i.qty, unitPricePaise: i.unitPricePaise })),
        previousBalancePaise: prevBalance,
        amountReceivedPaise: params.amountReceivedPaise,
      });

      for (const it of resolvedItems) {
        const prod = this.products.get(it.productId)!;
        if (prod.track) prod.stock -= it.qty;
      }

      const afterInvoice = prevBalance + preview.invoiceTotalPaise;
      if (preview.invoiceTotalPaise > 0) {
        this.ledger.push({
          businessId: params.businessId,
          customerId: params.customerId,
          type: 'invoice_debit',
          debitPaise: preview.invoiceTotalPaise,
          creditPaise: 0,
          balanceAfterPaise: afterInvoice,
        });
      }
      if (params.amountReceivedPaise > 0) {
        this.ledger.push({
          businessId: params.businessId,
          customerId: params.customerId,
          type: 'payment_credit',
          debitPaise: 0,
          creditPaise: params.amountReceivedPaise,
          balanceAfterPaise: preview.closingBalancePaise,
        });
      }

      cust.balancePaise = preview.closingBalancePaise;
      const invId = `inv-${this.invoices.size + 1}`;
      const inv = {
        id: invId,
        businessId: params.businessId,
        customerId: params.customerId,
        status: 'posted' as const,
        items: resolvedItems,
        totalPaise: preview.invoiceTotalPaise,
        receivedPaise: params.amountReceivedPaise,
        prevBalancePaise: prevBalance,
        closingBalancePaise: preview.closingBalancePaise,
      };
      this.invoices.set(invId, inv);
      this.idempotency.set(idemKey, invId);
      return inv;
    });

    this.lockQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  recordPaymentTx(params: {
    businessId: string;
    userId: string;
    customerId: string;
    amountPaise: number;
  }) {
    this.assertAccess(params.businessId, params.userId);
    const cust = this.customers.get(params.customerId);
    if (!cust || cust.businessId !== params.businessId) throw new Error('Customer not found');
    const prev = cust.balancePaise;
    const next = prev - params.amountPaise;
    this.ledger.push({
      businessId: params.businessId,
      customerId: params.customerId,
      type: 'payment_credit',
      debitPaise: 0,
      creditPaise: params.amountPaise,
      balanceAfterPaise: next,
    });
    cust.balancePaise = next;
    return next;
  }

  cancelInvoiceTx(businessId: string, userId: string, invoiceId: string) {
    this.assertAccess(businessId, userId);
    const inv = this.invoices.get(invoiceId);
    if (!inv || inv.businessId !== businessId || inv.status !== 'posted') {
      throw new Error('Cannot cancel invoice');
    }
    const cust = this.customers.get(inv.customerId)!;
    let bal = cust.balancePaise - inv.totalPaise;
    this.ledger.push({
      businessId,
      customerId: inv.customerId,
      type: 'invoice_reversal',
      debitPaise: 0,
      creditPaise: inv.totalPaise,
      balanceAfterPaise: bal,
    });
    if (inv.receivedPaise > 0) {
      bal += inv.receivedPaise;
      this.ledger.push({
        businessId,
        customerId: inv.customerId,
        type: 'refund',
        debitPaise: inv.receivedPaise,
        creditPaise: 0,
        balanceAfterPaise: bal,
      });
    }
    for (const it of inv.items) {
      const prod = this.products.get(it.productId)!;
      if (prod.track) prod.stock += it.qty;
    }
    inv.status = 'cancelled';
    cust.balancePaise = bal;
    return inv;
  }

  getCustomerBalance(id: string) {
    return this.customers.get(id)!.balancePaise;
  }

  getProduct(id: string) {
    return this.products.get(id)!;
  }

  getInvoiceCount() {
    return this.invoices.size;
  }
}

describe('TradeFlow Mandatory Financial & Security Scenarios (1–12, 15)', () => {
  it('Scenario 1: Fully paid purchase (0 + 10000 - 10000 = 0)', () => {
    const res = calculateInvoicePreview({
      items: [{ quantity: 4, unitPricePaise: rupeesToPaise(2500) }],
      previousBalancePaise: 0,
      amountReceivedPaise: rupeesToPaise(10000),
    });
    expect(res.invoiceTotalPaise).toBe(1000000);
    expect(res.closingBalancePaise).toBe(0);
    expect(res.closingClassification.kind).toBe('settled');
  });

  it('Scenario 2: Partial payment (0 + 10000 - 8000 = 2000)', () => {
    const res = calculateInvoicePreview({
      items: [{ quantity: 4, unitPricePaise: rupeesToPaise(2500) }],
      previousBalancePaise: 0,
      amountReceivedPaise: rupeesToPaise(8000),
    });
    expect(res.closingBalancePaise).toBe(rupeesToPaise(2000));
    expect(res.closingClassification.kind).toBe('outstanding');
  });

  it('Scenario 3 & 4: Carry-forward balance (2000 + 6000 - 5000 = 3000) & separate payment (3000 - 1500 = 1500)', async () => {
    const engine = new LedgerEngine();
    engine.seedBusiness('b1', 'u1');
    engine.seedProduct('p-md', 'b1', rupeesToPaise(3000), 100);
    engine.seedCustomer('c1', 'b1', rupeesToPaise(2000));

    const inv = await engine.createInvoiceTx({
      businessId: 'b1',
      userId: 'u1',
      customerId: 'c1',
      idempotencyKey: 'key-3',
      items: [{ productId: 'p-md', qty: 2 }],
      amountReceivedPaise: rupeesToPaise(5000),
    });
    expect(inv.closingBalancePaise).toBe(rupeesToPaise(3000));

    const afterPay = engine.recordPaymentTx({
      businessId: 'b1',
      userId: 'u1',
      customerId: 'c1',
      amountPaise: rupeesToPaise(1500),
    });
    expect(afterPay).toBe(rupeesToPaise(1500));
  });

  it('Scenario 5: Advance payment (0 + 5000 - 6000 = -1000 -> ₹1,000 Advance)', () => {
    const res = calculateInvoicePreview({
      items: [{ quantity: 2, unitPricePaise: rupeesToPaise(2500) }],
      previousBalancePaise: 0,
      amountReceivedPaise: rupeesToPaise(6000),
    });
    expect(res.closingBalancePaise).toBe(-100000);
    const cls = classifyBalance(res.closingBalancePaise);
    expect(cls.kind).toBe('advance');
    expect(cls.formatted).toBe('₹1,000 Advance');
  });

  it('Scenario 6 & 7: Customer-specific pricing & historical price integrity', async () => {
    const engine = new LedgerEngine();
    engine.seedBusiness('b1', 'u1');
    engine.seedProduct('p-md', 'b1', rupeesToPaise(3500), 50);
    engine.seedCustomer('c1', 'b1', 0);

    const inv1 = await engine.createInvoiceTx({
      businessId: 'b1',
      userId: 'u1',
      customerId: 'c1',
      idempotencyKey: 'key-6',
      items: [{ productId: 'p-md', qty: 3, unitPricePaise: rupeesToPaise(3300) }],
      amountReceivedPaise: 0,
    });
    expect(inv1.totalPaise).toBe(rupeesToPaise(9900));
    expect(engine.getProduct('p-md').pricePaise).toBe(rupeesToPaise(3500));

    // Change standard price to ₹4,000; historical invoice retains ₹3,300
    engine.updateProductPrice('b1', 'u1', 'p-md', rupeesToPaise(4000));
    expect(inv1.items[0].unitPricePaise).toBe(rupeesToPaise(3300));
  });

  it('Scenario 8: Inventory integrity (50 sacks - 3 sacks = 47 sacks)', async () => {
    const engine = new LedgerEngine();
    engine.seedBusiness('b1', 'u1');
    engine.seedProduct('p-lg', 'b1', rupeesToPaise(3800), 50);
    engine.seedCustomer('c1', 'b1', 0);

    await engine.createInvoiceTx({
      businessId: 'b1',
      userId: 'u1',
      customerId: 'c1',
      idempotencyKey: 'key-8',
      items: [{ productId: 'p-lg', qty: 3 }],
      amountReceivedPaise: 0,
    });
    expect(engine.getProduct('p-lg').stock).toBe(47);
  });

  it('Scenario 9: Duplicate submission with same idempotency key creates only 1 transaction', async () => {
    const engine = new LedgerEngine();
    engine.seedBusiness('b1', 'u1');
    engine.seedProduct('p-sm', 'b1', rupeesToPaise(2400), 50);
    engine.seedCustomer('c1', 'b1', 0);

    const first = await engine.createInvoiceTx({
      businessId: 'b1',
      userId: 'u1',
      customerId: 'c1',
      idempotencyKey: 'same-key-9',
      items: [{ productId: 'p-sm', qty: 2 }],
      amountReceivedPaise: 0,
    });
    const second = await engine.createInvoiceTx({
      businessId: 'b1',
      userId: 'u1',
      customerId: 'c1',
      idempotencyKey: 'same-key-9',
      items: [{ productId: 'p-sm', qty: 2 }],
      amountReceivedPaise: 0,
    });

    expect(first.id).toBe(second.id);
    expect(engine.getInvoiceCount()).toBe(1);
    expect(engine.getCustomerBalance('c1')).toBe(rupeesToPaise(4800));
  });

  it('Scenario 10: Concurrent transactions for the same customer remain consistent', async () => {
    const engine = new LedgerEngine();
    engine.seedBusiness('b1', 'u1');
    engine.seedProduct('p-sm', 'b1', rupeesToPaise(2000), 100);
    engine.seedCustomer('c1', 'b1', rupeesToPaise(1000));

    await Promise.all([
      engine.createInvoiceTx({
        businessId: 'b1',
        userId: 'u1',
        customerId: 'c1',
        idempotencyKey: 'conc-1',
        items: [{ productId: 'p-sm', qty: 2 }],
        amountReceivedPaise: rupeesToPaise(1000),
      }),
      engine.createInvoiceTx({
        businessId: 'b1',
        userId: 'u1',
        customerId: 'c1',
        idempotencyKey: 'conc-2',
        items: [{ productId: 'p-sm', qty: 3 }],
        amountReceivedPaise: rupeesToPaise(2000),
      }),
    ]);

    // 1000 + (4000 - 1000) + (6000 - 2000) = 8000
    expect(engine.getCustomerBalance('c1')).toBe(rupeesToPaise(8000));
    expect(engine.getProduct('p-sm').stock).toBe(95);
  });

  it('Scenario 12: Unauthorized cross-business access is denied', async () => {
    const engine = new LedgerEngine();
    engine.seedBusiness('b1', 'owner-1');
    engine.seedBusiness('b2', 'owner-2');
    engine.seedProduct('p1', 'b1', rupeesToPaise(2500), 10);
    engine.seedCustomer('c1', 'b1', 0);

    await expect(
      engine.createInvoiceTx({
        businessId: 'b1',
        userId: 'owner-2',
        customerId: 'c1',
        idempotencyKey: 'unauth-1',
        items: [{ productId: 'p1', qty: 1 }],
        amountReceivedPaise: 0,
      })
    ).rejects.toThrow(/Unauthorized/);
  });

  it('Scenario 15: Invoice cancellation reverses financials & inventory and preserves audit history', async () => {
    const engine = new LedgerEngine();
    engine.seedBusiness('b1', 'u1');
    engine.seedProduct('p1', 'b1', rupeesToPaise(3000), 50);
    engine.seedCustomer('c1', 'b1', rupeesToPaise(1000));

    const inv = await engine.createInvoiceTx({
      businessId: 'b1',
      userId: 'u1',
      customerId: 'c1',
      idempotencyKey: 'cancel-1',
      items: [{ productId: 'p1', qty: 4 }],
      amountReceivedPaise: rupeesToPaise(5000),
    });
    expect(engine.getCustomerBalance('c1')).toBe(rupeesToPaise(8000));
    expect(engine.getProduct('p1').stock).toBe(46);

    const cancelled = engine.cancelInvoiceTx('b1', 'u1', inv.id);
    expect(cancelled.status).toBe('cancelled');
    expect(engine.getCustomerBalance('c1')).toBe(rupeesToPaise(1000));
    expect(engine.getProduct('p1').stock).toBe(50);
    expect(engine.getInvoiceCount()).toBe(1);
  });

  it('Normalizes Indian phone numbers and formats INR cleanly', () => {
    expect(normalizeIndianPhone('9876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('09876543210')).toBe('+919876543210');
    expect(formatINR(1234500)).toBe('₹12,345');
  });
});
