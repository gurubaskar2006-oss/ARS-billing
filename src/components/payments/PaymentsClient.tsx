'use client';

import * as React from 'react';
import { toast } from 'sonner';
import { IndianRupee, Download, Share2, CheckCircle2 } from 'lucide-react';
import {
  GlassButton,
  GlassCard,
  GlassInput,
  GlassSelect,
  CurrencyDisplay,
  DataTable,
  EmptyState,
} from '@/components/glass';
import { rupeesToPaise } from '@/lib/financial/money';
import { formatBusinessDateTime } from '@/lib/financial/date';
import { buildPaymentWhatsAppText, buildWaMeUrl, sharePdfViaWebShare } from '@/lib/whatsapp/provider';
import type { Customer, Payment, PaymentMethod } from '@/types/database';

interface PaymentWithCustomer extends Payment {
  customers?: { name: string; shop_name: string | null; mobile: string; whatsapp_number: string } | null;
}

export function PaymentsClient({
  businessName,
  initialCustomers,
  initialPayments,
  preselectedCustomerId,
  timezone,
}: {
  businessName: string;
  initialCustomers: Customer[];
  initialPayments: PaymentWithCustomer[];
  preselectedCustomerId?: string;
  timezone: string;
}) {
  const [customers, setCustomers] = React.useState<Customer[]>(initialCustomers);
  const [payments, setPayments] = React.useState<PaymentWithCustomer[]>(initialPayments);
  const [customerId, setCustomerId] = React.useState(preselectedCustomerId ?? '');
  const [amountRupees, setAmountRupees] = React.useState('');
  const [method, setMethod] = React.useState<PaymentMethod>('cash');
  const [referenceNumber, setReferenceNumber] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [methodFilter, setMethodFilter] = React.useState('all');
  const [submitting, setSubmitting] = React.useState(false);
  const [idempotencyKey, setIdempotencyKey] = React.useState(() => crypto.randomUUID());

  const selectedCustomer = customers.find((c) => c.id === customerId) ?? null;

  const filteredPayments = React.useMemo(() => {
    if (methodFilter === 'all') return payments;
    return payments.filter((p) => p.payment_method === methodFilter);
  }, [payments, methodFilter]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) {
      toast.error('Select a customer');
      return;
    }
    let amountPaise = 0;
    try {
      amountPaise = rupeesToPaise(amountRupees);
    } catch {
      toast.error('Enter a valid INR amount');
      return;
    }
    if (amountPaise <= 0) {
      toast.error('Payment amount must be greater than ₹0');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: selectedCustomer.id,
          idempotencyKey,
          amountPaise,
          paymentMethod: method,
          referenceNumber,
          notes,
        }),
      });
      const data = (await res.json()) as {
        receipt_number?: string;
        closing_balance_paise?: number;
        error?: string;
      };
      if (!res.ok) {
        toast.error(data.error ?? 'Failed to record payment');
        return;
      }
      toast.success(`Payment ${data.receipt_number} recorded!`);
      setIdempotencyKey(crypto.randomUUID());
      setAmountRupees('');
      setReferenceNumber('');
      setNotes('');

      if (typeof data.closing_balance_paise === 'number') {
        setCustomers((prev) =>
          prev.map((c) =>
            c.id === selectedCustomer.id
              ? { ...c, current_balance_paise: data.closing_balance_paise! }
              : c
          )
        );
      }

      const listRes = await fetch('/api/payments');
      if (listRes.ok) {
        const listData = (await listRes.json()) as { payments: PaymentWithCustomer[] };
        setPayments(listData.payments);
      }
    } catch {
      toast.error('Network error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleShareReceipt = async (pay: PaymentWithCustomer) => {
    const phone = pay.customers?.whatsapp_number ?? pay.customers?.mobile ?? '';
    const text = buildPaymentWhatsAppText({
      businessName,
      customerName: pay.customers?.name ?? 'Customer',
      customerPhone: phone,
      receiptNumber: pay.receipt_number,
      amountPaise: pay.amount_paise,
      previousBalancePaise: pay.previous_balance_paise,
      closingBalancePaise: pay.closing_balance_paise,
      paymentMethod: pay.payment_method,
    });

    try {
      const res = await fetch(`/api/pdf/receipt/${pay.id}`);
      if (res.ok) {
        const blob = await res.blob();
        const shared = await sharePdfViaWebShare({
          pdfBlob: blob,
          filename: `Receipt-${pay.receipt_number}.pdf`,
          title: `Receipt ${pay.receipt_number}`,
          text,
        });
        if (shared === 'shared' || shared === 'cancelled') return;
      }
    } catch {
      // Fallback below
    }

    window.open(buildWaMeUrl(phone, text), '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--text-primary)]">Payment Collections</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Collect pending customer payments and issue digital receipts.
        </p>
      </div>

      {/* Record Payment Form */}
      <GlassCard variant="strong" className="p-5">
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <GlassSelect
              label="Customer"
              required
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            >
              <option value="">Select customer...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.shop_name ? `(${c.shop_name})` : ''}
                </option>
              ))}
            </GlassSelect>

            <GlassInput
              label="Amount Received (₹)"
              type="number"
              step="0.01"
              min="1"
              required
              placeholder="0.00"
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              className="text-lg font-semibold tabular-nums"
            />

            <GlassSelect
              label="Payment Method"
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="other">Other</option>
            </GlassSelect>
          </div>

          {selectedCustomer && (
            <div className="rounded-[var(--radius-control)] bg-[var(--accent-tint)] px-4 py-2.5 flex items-center justify-between text-sm">
              <span className="text-[var(--text-secondary)]">Current Account Balance:</span>
              <CurrencyDisplay paise={selectedCustomer.current_balance_paise} classify />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <GlassInput
              label="Reference / UTR Number (Optional)"
              placeholder="e.g. UPI Ref 412345678"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
            />
            <GlassInput
              label="Notes (Optional)"
              placeholder="e.g. Settled weekly dues"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end">
            <GlassButton type="submit" size="lg" loading={submitting}>
              <CheckCircle2 className="h-4 w-4" />
              Confirm Payment & Issue Receipt
            </GlassButton>
          </div>
        </form>
      </GlassCard>

      {/* Payment History */}
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-[var(--text-primary)]">Payment History</h3>
        <div className="w-44">
          <GlassSelect value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)}>
            <option value="all">All Methods</option>
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
            <option value="bank_transfer">Bank Transfer</option>
            <option value="other">Other</option>
          </GlassSelect>
        </div>
      </div>

      <DataTable
        data={filteredPayments}
        keyExtractor={(p) => p.id}
        emptyState={
          <EmptyState
            icon={<IndianRupee className="h-6 w-6" />}
            title="No payments recorded"
            description="Payments received during billing or via this page appear here."
          />
        }
        columns={[
          {
            key: 'receipt',
            header: 'Receipt',
            render: (p) => (
              <div>
                <p className="font-semibold text-[var(--text-primary)]">{p.receipt_number}</p>
                <p className="text-xs text-[var(--text-secondary)]">
                  {formatBusinessDateTime(p.received_at, timezone)}
                </p>
              </div>
            ),
          },
          {
            key: 'customer',
            header: 'Customer',
            render: (p) => (
              <span className="font-medium text-[var(--text-primary)]">
                {p.customers?.name ?? 'Customer'}
              </span>
            ),
          },
          {
            key: 'method',
            header: 'Method',
            render: (p) => (
              <span className="uppercase text-xs font-medium text-[var(--text-secondary)]">
                {p.payment_method.replace('_', ' ')}
              </span>
            ),
          },
          {
            key: 'amount',
            header: 'Amount',
            align: 'right',
            render: (p) => (
              <CurrencyDisplay paise={p.amount_paise} className="text-[var(--status-success)]" />
            ),
          },
          {
            key: 'actions',
            header: '',
            align: 'right',
            render: (p) => (
              <div className="flex items-center justify-end gap-2">
                <a href={`/api/pdf/receipt/${p.id}`} target="_blank" rel="noreferrer">
                  <GlassButton size="sm" variant="outline">
                    <Download className="h-3.5 w-3.5" />
                    PDF
                  </GlassButton>
                </a>
                <GlassButton size="sm" variant="glass" onClick={() => handleShareReceipt(p)}>
                  <Share2 className="h-3.5 w-3.5" />
                </GlassButton>
              </div>
            ),
          },
        ]}
        mobileCardRender={(p) => (
          <GlassCard className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[var(--text-primary)]">{p.receipt_number}</span>
              <CurrencyDisplay paise={p.amount_paise} className="text-[var(--status-success)]" />
            </div>
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>{p.customers?.name}</span>
              <span className="uppercase">{p.payment_method.replace('_', ' ')}</span>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <a href={`/api/pdf/receipt/${p.id}`} target="_blank" rel="noreferrer">
                <GlassButton size="sm" variant="outline">
                  <Download className="h-3.5 w-3.5" />
                  PDF
                </GlassButton>
              </a>
              <GlassButton size="sm" variant="glass" onClick={() => handleShareReceipt(p)}>
                <Share2 className="h-3.5 w-3.5" />
                Share
              </GlassButton>
            </div>
          </GlassCard>
        )}
      />
    </div>
  );
}
