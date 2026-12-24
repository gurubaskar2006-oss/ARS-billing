'use client';

import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  PlusCircle,
  IndianRupee,
  Download,
  Edit3,
  Phone,
  MapPin,
  FileText,
  BookOpen,
} from 'lucide-react';
import {
  GlassButton,
  GlassCard,
  GlassDialog,
  GlassInput,
  GlassTextarea,
  CurrencyDisplay,
  CustomerAvatar,
  PaymentStatus,
  StatCard,
} from '@/components/glass';
import { formatPhoneForDisplay } from '@/lib/financial/phone';
import { formatBusinessDateTime } from '@/lib/financial/date';
import type { Customer, CustomerLedgerEntry, Invoice, Payment } from '@/types/database';

export function CustomerProfileClient({
  initialCustomer,
  ledger,
  invoices,
  payments,
  timezone,
}: {
  initialCustomer: Customer;
  ledger: CustomerLedgerEntry[];
  invoices: Invoice[];
  payments: Payment[];
  timezone: string;
}) {
  const [customer, setCustomer] = React.useState(initialCustomer);
  const [tab, setTab] = React.useState<'ledger' | 'invoices' | 'payments'>('ledger');
  const [editOpen, setEditOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [editForm, setEditForm] = React.useState({
    name: customer.name,
    shopName: customer.shop_name ?? '',
    mobile: customer.mobile,
    whatsappNumber: customer.whatsapp_number,
    address: customer.address ?? '',
    notes: customer.notes ?? '',
  });

  const postedInvoices = invoices.filter((i) => i.status === 'posted');
  const totalPurchasesPaise = postedInvoices.reduce((s, i) => s + i.invoice_total_paise, 0);
  const activePayments = payments.filter((p) => !p.is_reversed);
  const totalPaymentsPaise = activePayments.reduce((s, p) => s + p.amount_paise, 0);
  const lastPurchase = postedInvoices[0]?.issued_at;
  const lastPayment = activePayments[0]?.received_at;

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/customers/${customer.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      });
      const data = (await res.json()) as { customer?: Customer; error?: string };
      if (!res.ok || !data.customer) {
        toast.error(data.error ?? 'Failed to update customer');
        return;
      }
      setCustomer(data.customer);
      setEditOpen(false);
      toast.success('Customer updated');
    } catch {
      toast.error('Network error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <GlassCard variant="strong" className="p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <CustomerAvatar name={customer.name} className="h-14 w-14 text-lg" />
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-bold text-[var(--text-primary)]">{customer.name}</h2>
                <span className="rounded-full bg-[var(--accent-tint)] px-2.5 py-0.5 text-xs font-mono text-[var(--accent-primary)]">
                  {customer.customer_code}
                </span>
              </div>
              {customer.shop_name && (
                <p className="text-sm font-medium text-[var(--text-secondary)]">{customer.shop_name}</p>
              )}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)] pt-1">
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5" />
                  {formatPhoneForDisplay(customer.mobile)}
                </span>
                {customer.address && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {customer.address}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/billing/new?customerId=${customer.id}`}>
              <GlassButton>
                <PlusCircle className="h-4 w-4" />
                Create Bill
              </GlassButton>
            </Link>
            <Link href={`/payments?customerId=${customer.id}`}>
              <GlassButton variant="glass">
                <IndianRupee className="h-4 w-4" />
                Record Payment
              </GlassButton>
            </Link>
            <a href={`/api/pdf/statement/${customer.id}`} target="_blank" rel="noreferrer">
              <GlassButton variant="outline">
                <Download className="h-4 w-4" />
                Statement PDF
              </GlassButton>
            </a>
            <GlassButton variant="ghost" onClick={() => setEditOpen(true)}>
              <Edit3 className="h-4 w-4" />
              Edit
            </GlassButton>
          </div>
        </div>
      </GlassCard>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Current Account Balance"
          value={<CurrencyDisplay paise={customer.current_balance_paise} classify />}
          tone="warning"
        />
        <StatCard
          title="Lifetime Purchases"
          value={<CurrencyDisplay paise={totalPurchasesPaise} />}
          subtitle={lastPurchase ? `Last: ${formatBusinessDateTime(lastPurchase, timezone)}` : 'No purchases yet'}
          tone="accent"
        />
        <StatCard
          title="Total Payments Received"
          value={<CurrencyDisplay paise={totalPaymentsPaise} />}
          subtitle={lastPayment ? `Last: ${formatBusinessDateTime(lastPayment, timezone)}` : 'No payments yet'}
          tone="success"
        />
        <StatCard
          title="Posted Invoices"
          value={postedInvoices.length}
          subtitle={`${ledger.length} ledger entries`}
        />
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2">
        {(
          [
            { id: 'ledger', label: `Financial Ledger (${ledger.length})`, icon: BookOpen },
            { id: 'invoices', label: `Purchases (${invoices.length})`, icon: FileText },
            { id: 'payments', label: `Payments (${payments.length})`, icon: IndianRupee },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <GlassButton
              key={t.id}
              variant={active ? 'primary' : 'glass'}
              size="sm"
              onClick={() => setTab(t.id)}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </GlassButton>
          );
        })}
      </div>

      {tab === 'ledger' && (
        <GlassCard className="p-4 sm:p-5">
          {ledger.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No ledger transactions yet.</p>
          ) : (
            <div className="divide-y divide-[var(--glass-border)]">
              {ledger.map((entry) => (
                <div
                  key={entry.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                >
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">{entry.description}</p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {formatBusinessDateTime(entry.created_at, timezone)}
                      {entry.reference_info ? ` · Ref: ${entry.reference_info}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 tabular-nums">
                    {entry.debit_paise > 0 && (
                      <span className="text-[var(--status-warning)] font-medium">
                        + <CurrencyDisplay paise={entry.debit_paise} />
                      </span>
                    )}
                    {entry.credit_paise > 0 && (
                      <span className="text-[var(--status-success)] font-medium">
                        - <CurrencyDisplay paise={entry.credit_paise} />
                      </span>
                    )}
                    <div className="text-right min-w-28">
                      <span className="text-[11px] block text-[var(--text-muted)]">Balance</span>
                      <CurrencyDisplay paise={entry.balance_after_paise} classify className="text-xs" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      {tab === 'invoices' && (
        <GlassCard className="p-4 sm:p-5">
          {invoices.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No invoices generated yet.</p>
          ) : (
            <div className="divide-y divide-[var(--glass-border)]">
              {invoices.map((inv) => (
                <Link
                  key={inv.id}
                  href={`/invoices/${inv.id}`}
                  className="py-3 flex items-center justify-between gap-3 hover:bg-[var(--accent-tint)]/40 rounded-lg px-2 transition-colors"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--text-primary)]">{inv.invoice_number}</span>
                      <PaymentStatus status={inv.status} />
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {formatBusinessDateTime(inv.issued_at, timezone)}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <CurrencyDisplay paise={inv.invoice_total_paise} />
                    <p className="text-xs text-[var(--text-secondary)]">
                      Paid: <CurrencyDisplay paise={inv.amount_received_paise} className="font-normal" />
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      {tab === 'payments' && (
        <GlassCard className="p-4 sm:p-5">
          {payments.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No payments recorded yet.</p>
          ) : (
            <div className="divide-y divide-[var(--glass-border)]">
              {payments.map((pay) => (
                <div key={pay.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-semibold text-[var(--text-primary)]">
                      {pay.receipt_number}{' '}
                      <span className="text-xs uppercase font-normal text-[var(--text-secondary)]">
                        ({pay.payment_method})
                      </span>
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {formatBusinessDateTime(pay.received_at, timezone)}
                      {pay.reference_number ? ` · Ref: ${pay.reference_number}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <CurrencyDisplay paise={pay.amount_paise} className="text-[var(--status-success)]" />
                    <a href={`/api/pdf/receipt/${pay.id}`} target="_blank" rel="noreferrer">
                      <GlassButton size="sm" variant="outline">
                        <Download className="h-3.5 w-3.5" />
                        PDF
                      </GlassButton>
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      <GlassDialog open={editOpen} onOpenChange={setEditOpen} title="Edit Customer">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <GlassInput
            label="Customer Name"
            required
            value={editForm.name}
            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
          />
          <GlassInput
            label="Shop Name"
            value={editForm.shopName}
            onChange={(e) => setEditForm({ ...editForm, shopName: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <GlassInput
              label="Mobile"
              required
              value={editForm.mobile}
              onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })}
            />
            <GlassInput
              label="WhatsApp"
              value={editForm.whatsappNumber}
              onChange={(e) => setEditForm({ ...editForm, whatsappNumber: e.target.value })}
            />
          </div>
          <GlassInput
            label="Address"
            value={editForm.address}
            onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
          />
          <GlassTextarea
            label="Notes"
            value={editForm.notes}
            onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <GlassButton type="button" variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit" loading={saving}>
              Save Changes
            </GlassButton>
          </div>
        </form>
      </GlassDialog>
    </div>
  );
}
