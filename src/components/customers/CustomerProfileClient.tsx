'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
  MessageCircle,
  SlidersHorizontal,
  ArrowLeft,
  PartyPopper,
} from 'lucide-react';
import {
  GlassButton,
  GlassCard,
  GlassDialog,
  GlassInput,
  GlassSelect,
  GlassTextarea,
  CurrencyDisplay,
  CustomerAvatar,
  PaymentStatus,
  StatCard,
} from '@/components/glass';
import { formatPhoneForDisplay } from '@/lib/financial/phone';
import { formatBusinessDateTime } from '@/lib/financial/date';
import { formatINR, rupeesToPaise } from '@/lib/financial/money';
import { buildWaMeUrl } from '@/lib/whatsapp/provider';
import {
  buildCustomerReminderWhatsAppText,
  computeStatementForRange,
} from '@/lib/accounts/statement-math';
import type { Customer, CustomerLedgerEntry, Invoice, Payment } from '@/types/database';

function sanitizeDecimal(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  return parts.length <= 2 ? cleaned : `${parts[0]}.${parts.slice(1).join('')}`;
}

export function CustomerProfileClient({
  businessName,
  initialCustomer,
  ledger,
  invoices,
  payments,
  timezone,
}: {
  businessName: string;
  initialCustomer: Customer;
  ledger: CustomerLedgerEntry[];
  invoices: Invoice[];
  payments: Payment[];
  timezone: string;
}) {
  const router = useRouter();
  const [customer, setCustomer] = React.useState(initialCustomer);
  const [tab, setTab] = React.useState<'ledger' | 'invoices' | 'payments'>('ledger');
  const [dateRange, setDateRange] = React.useState<'all' | 'this_month' | 'last_month'>('all');
  const [editOpen, setEditOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [manualOpen, setManualOpen] = React.useState(false);
  const [savingManual, setSavingManual] = React.useState(false);
  const [manualForm, setManualForm] = React.useState({
    entryType: 'debit_adjustment' as 'debit_adjustment' | 'credit_note',
    amountRupees: '',
    reason: '',
  });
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

  const statementRange = React.useMemo(() => {
    const asc = [...ledger].sort((a, b) => a.created_at.localeCompare(b.created_at));
    if (dateRange === 'all') return computeStatementForRange(asc);
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (dateRange === 'this_month') {
      return computeStatementForRange(asc, fmt(new Date(y, m, 1)), fmt(new Date(y, m + 1, 0)));
    }
    return computeStatementForRange(asc, fmt(new Date(y, m - 1, 1)), fmt(new Date(y, m, 0)));
  }, [ledger, dateRange]);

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

  const handleManualEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    let amountPaise = 0;
    try {
      amountPaise = rupeesToPaise(manualForm.amountRupees);
    } catch {
      toast.error('Enter a valid amount');
      return;
    }
    if (amountPaise <= 0) {
      toast.error('Amount must be greater than ₹0');
      return;
    }
    if (manualForm.reason.trim().length < 2) {
      toast.error('Enter a reason for this adjustment');
      return;
    }
    setSavingManual(true);
    try {
      const res = await fetch(`/api/customers/${customer.id}/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: crypto.randomUUID(),
          entryType: manualForm.entryType,
          amountPaise,
          reason: manualForm.reason.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? 'Could not save manual entry');
        return;
      }
      toast.success('Manual entry saved');
      setManualOpen(false);
      setManualForm({ entryType: 'debit_adjustment', amountRupees: '', reason: '' });
      router.refresh();
    } catch {
      toast.error('Network error');
    } finally {
      setSavingManual(false);
    }
  };

  const handleSendReminder = () => {
    const phone = customer.whatsapp_number || customer.mobile;
    if (!phone) {
      toast.error('Add a WhatsApp number for this customer first.');
      return;
    }
    const text = buildCustomerReminderWhatsAppText({
      businessName,
      customerName: customer.name,
      balancePaise: customer.current_balance_paise,
    });
    window.open(buildWaMeUrl(phone, text), '_blank', 'noopener,noreferrer');
  };

  const handleExportCsv = () => {
    const rows = [
      ['Date', 'Description', 'Reference', 'Charged (INR)', 'Received (INR)', 'Balance (INR)'],
      ...statementRange.entries.map((e) => [
        formatBusinessDateTime(e.created_at, timezone),
        `"${e.description.replace(/"/g, '""')}"`,
        e.reference_info ?? '',
        (e.debit_paise / 100).toFixed(2),
        (e.credit_paise / 100).toFixed(2),
        (e.balance_after_paise / 100).toFixed(2),
      ]),
    ];
    const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${customer.name.replace(/\s+/g, '_')}_Statement.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <Link
        href="/customers"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent-primary)] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Customers &amp; Suppliers
      </Link>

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
                {customer.mobile && (
                  <a href={`tel:${customer.mobile}`} className="inline-flex items-center gap-1 hover:underline">
                    <Phone className="h-3.5 w-3.5" />
                    {formatPhoneForDisplay(customer.mobile)}
                  </a>
                )}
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
            <Link href={`/payments?customerId=${customer.id}`}>
              <GlassButton>
                <IndianRupee className="h-4 w-4" />
                Receive Payment
              </GlassButton>
            </Link>
            <GlassButton variant="glass" onClick={() => setManualOpen(true)}>
              <SlidersHorizontal className="h-4 w-4" />
              Add Manual Entry
            </GlassButton>
            <Link href={`/billing/onion?customerId=${customer.id}`}>
              <GlassButton variant="outline">
                <PlusCircle className="h-4 w-4" />
                Onion Bill
              </GlassButton>
            </Link>
            <Link href={`/billing/function?customerId=${customer.id}`}>
              <GlassButton variant="outline">
                <PartyPopper className="h-4 w-4" />
                Function Bill
              </GlassButton>
            </Link>
            <GlassButton variant="outline" onClick={handleSendReminder}>
              <MessageCircle className="h-4 w-4 text-emerald-600" />
              WhatsApp Reminder
            </GlassButton>
            <a href={`/api/pdf/statement/${customer.id}`} target="_blank" rel="noreferrer">
              <GlassButton variant="ghost" size="sm">
                <Download className="h-4 w-4" />
                PDF
              </GlassButton>
            </a>
            <GlassButton variant="ghost" size="sm" onClick={handleExportCsv}>
              CSV
            </GlassButton>
            <GlassButton variant="ghost" size="sm" onClick={() => setEditOpen(true)}>
              <Edit3 className="h-4 w-4" />
              Edit
            </GlassButton>
          </div>
        </div>
      </GlassCard>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Outstanding Balance"
          value={<CurrencyDisplay paise={customer.current_balance_paise} classify />}
          tone={customer.current_balance_paise > 0 ? 'warning' : 'success'}
        />
        <StatCard
          title="Total Purchases"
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

      {/* Tabs + Date Range Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {(
            [
              { id: 'ledger', label: `Account Ledger (${ledger.length})`, icon: BookOpen },
              { id: 'invoices', label: `Bills (${invoices.length})`, icon: FileText },
              { id: 'payments', label: `Payments (${payments.length})`, icon: IndianRupee },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <GlassButton
                key={t.id}
                variant={tab === t.id ? 'primary' : 'glass'}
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
          <GlassSelect
            aria-label="Statement range"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as typeof dateRange)}
            className="w-40"
          >
            <option value="all">All Time</option>
            <option value="this_month">This Month</option>
            <option value="last_month">Last Month</option>
          </GlassSelect>
        )}
      </div>

      {tab === 'ledger' && (
        <GlassCard className="p-4 sm:p-5 space-y-3">
          {dateRange !== 'all' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--glass-border)] p-3 text-xs">
              <div>
                <p className="text-[var(--text-muted)]">Opening</p>
                <p className="font-bold">{formatINR(statementRange.openingBalancePaise)}</p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Charged</p>
                <p className="font-bold text-red-600">{formatINR(statementRange.totalDebitPaise)}</p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Received</p>
                <p className="font-bold text-emerald-700">{formatINR(statementRange.totalCreditPaise)}</p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Closing</p>
                <p className="font-bold">{formatINR(statementRange.closingBalancePaise)}</p>
              </div>
            </div>
          )}

          {statementRange.entries.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No ledger transactions in this range.</p>
          ) : (
            <div className="divide-y divide-[var(--glass-border)]">
              {[...statementRange.entries].reverse().map((entry) => {
                const content = (
                  <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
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
                          − <CurrencyDisplay paise={entry.credit_paise} />
                        </span>
                      )}
                      <div className="text-right min-w-28">
                        <span className="text-[11px] block text-[var(--text-muted)]">Balance</span>
                        <CurrencyDisplay paise={entry.balance_after_paise} classify className="text-xs" />
                      </div>
                    </div>
                  </div>
                );
                return entry.invoice_id ? (
                  <Link
                    key={entry.id}
                    href={`/invoices/${entry.invoice_id}`}
                    className="block hover:bg-[var(--accent-tint)]/30 rounded-lg px-2 transition-colors"
                  >
                    {content}
                  </Link>
                ) : (
                  <div key={entry.id}>{content}</div>
                );
              })}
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

      {/* Controlled Manual Entry Dialog */}
      <GlassDialog open={manualOpen} onOpenChange={setManualOpen} title="Add Manual Balance Entry">
        <form onSubmit={handleManualEntry} className="space-y-4">
          <GlassSelect
            label="Entry Type"
            value={manualForm.entryType}
            onChange={(e) =>
              setManualForm({ ...manualForm, entryType: e.target.value as typeof manualForm.entryType })
            }
          >
            <option value="debit_adjustment">Add Charge (Customer owes more)</option>
            <option value="credit_note">Reduce Balance (Discount / Adjustment)</option>
          </GlassSelect>
          <GlassInput
            label="Amount (₹)"
            type="text"
            inputMode="decimal"
            required
            placeholder="e.g. 500"
            value={manualForm.amountRupees}
            onChange={(e) =>
              setManualForm({ ...manualForm, amountRupees: sanitizeDecimal(e.target.value) })
            }
          />
          <GlassInput
            label="Reason (Required)"
            required
            placeholder="e.g. Old pending balance correction"
            value={manualForm.reason}
            onChange={(e) => setManualForm({ ...manualForm, reason: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <GlassButton type="button" variant="outline" onClick={() => setManualOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit" loading={savingManual}>
              Save Entry
            </GlassButton>
          </div>
        </form>
      </GlassDialog>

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
              type="tel"
              value={editForm.mobile}
              onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })}
            />
            <GlassInput
              label="WhatsApp"
              type="tel"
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
