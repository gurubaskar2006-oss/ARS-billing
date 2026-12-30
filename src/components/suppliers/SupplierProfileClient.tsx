'use client';

import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  ArrowLeft,
  PlusCircle,
  IndianRupee,
  Edit3,
  Phone,
  MapPin,
  MessageCircle,
  Download,
  BookOpen,
  Truck,
} from 'lucide-react';
import {
  GlassButton,
  GlassCard,
  GlassDialog,
  GlassInput,
  GlassSelect,
  GlassTextarea,
  StatCard,
} from '@/components/glass';
import { formatPhoneForDisplay } from '@/lib/financial/phone';
import { formatBusinessDateTime } from '@/lib/financial/date';
import { formatINR, formatQuantityFromMilli, parseQuantityToMilli, rupeesToPaise } from '@/lib/financial/money';
import { buildWaMeUrl } from '@/lib/whatsapp/provider';
import { buildSupplierStatementWhatsAppText } from '@/lib/accounts/statement-math';
import type {
  PaymentMethod,
  Supplier,
  SupplierLedgerEntry,
  SupplierPayment,
  SupplierSupply,
} from '@/types/database';

function sanitizeDecimal(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  return parts.length <= 2 ? cleaned : `${parts[0]}.${parts.slice(1).join('')}`;
}

function getTodayIsoDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function SupplierProfileClient({
  businessName,
  initialSupplier,
  initialSupplies,
  initialPayments,
  initialLedger,
  onionProductId,
  timezone,
}: {
  businessName: string;
  initialSupplier: Supplier;
  initialSupplies: SupplierSupply[];
  initialPayments: SupplierPayment[];
  initialLedger: SupplierLedgerEntry[];
  onionProductId: string | null;
  timezone: string;
}) {
  const [supplier, setSupplier] = React.useState(initialSupplier);
  const [supplies, setSupplies] = React.useState(initialSupplies);
  const [payments, setPayments] = React.useState(initialPayments);
  const [ledger, setLedger] = React.useState(initialLedger);
  const [tab, setTab] = React.useState<'ledger' | 'supplies' | 'payments'>('ledger');

  // Add Supply modal
  const [supplyOpen, setSupplyOpen] = React.useState(false);
  const [savingSupply, setSavingSupply] = React.useState(false);
  const [supplyForm, setSupplyForm] = React.useState({
    supplyDate: getTodayIsoDate(),
    lotNumber: '',
    purchaseAmountRupees: '',
    amountPaidRupees: '',
    paymentMethod: 'cash' as PaymentMethod,
    sackQuantity: '',
    weightKg: '',
    ratePerKg: '',
    addToInventory: false,
    notes: '',
  });

  // Record Payment modal
  const [payOpen, setPayOpen] = React.useState(false);
  const [savingPay, setSavingPay] = React.useState(false);
  const [payForm, setPayForm] = React.useState({
    paymentDate: getTodayIsoDate(),
    amountRupees: '',
    paymentMethod: 'cash' as PaymentMethod,
    referenceNumber: '',
    notes: '',
  });

  // Edit Supplier modal
  const [editOpen, setEditOpen] = React.useState(false);
  const [savingEdit, setSavingEdit] = React.useState(false);
  const [editForm, setEditForm] = React.useState({
    name: supplier.name,
    businessName: supplier.business_name ?? '',
    mobile: supplier.mobile,
    whatsappNumber: supplier.whatsapp_number,
    address: supplier.address ?? '',
    notes: supplier.notes ?? '',
  });

  const refresh = async () => {
    const res = await fetch(`/api/suppliers/${supplier.id}`);
    if (res.ok) {
      const data = (await res.json()) as {
        supplier: Supplier;
        supplies: SupplierSupply[];
        payments: SupplierPayment[];
        ledger: SupplierLedgerEntry[];
      };
      setSupplier(data.supplier);
      setSupplies(data.supplies);
      setPayments(data.payments);
      setLedger(data.ledger);
    }
  };

  const totalPurchasesPaise = supplies
    .filter((s) => !s.is_reversed)
    .reduce((sum, s) => sum + s.purchase_amount_paise, 0);
  const totalPaymentsPaise = payments
    .filter((p) => !p.is_reversed)
    .reduce((sum, p) => sum + p.amount_paise, 0);

  const handleAddSupply = async (e: React.FormEvent) => {
    e.preventDefault();
    let purchasePaise = 0;
    let paidPaise = 0;
    try {
      purchasePaise = supplyForm.purchaseAmountRupees.trim()
        ? rupeesToPaise(supplyForm.purchaseAmountRupees)
        : 0;
      paidPaise = supplyForm.amountPaidRupees.trim()
        ? rupeesToPaise(supplyForm.amountPaidRupees)
        : 0;
    } catch {
      toast.error('Enter valid currency amounts');
      return;
    }
    if (purchasePaise <= 0 && paidPaise <= 0) {
      toast.error('Enter a purchase amount');
      return;
    }

    const weightMilli = supplyForm.weightKg.trim() ? parseQuantityToMilli(supplyForm.weightKg) : null;
    if (supplyForm.addToInventory && (!onionProductId || !weightMilli || weightMilli <= 0)) {
      toast.error('Enter actual incoming Weight (kg) to add this supply to Onion Inventory');
      return;
    }

    setSavingSupply(true);
    try {
      const res = await fetch(`/api/suppliers/${supplier.id}/supplies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: crypto.randomUUID(),
          supplyDate: supplyForm.supplyDate,
          lotNumber: supplyForm.lotNumber,
          purchaseAmountPaise: purchasePaise,
          amountPaidPaise: paidPaise,
          paymentMethod: paidPaise > 0 ? supplyForm.paymentMethod : null,
          sackQuantity: supplyForm.sackQuantity.trim()
            ? parseInt(supplyForm.sackQuantity, 10) || null
            : null,
          weightMilli,
          ratePerKgPaise: supplyForm.ratePerKg.trim()
            ? rupeesToPaise(supplyForm.ratePerKg)
            : null,
          addToInventory: supplyForm.addToInventory,
          productId: supplyForm.addToInventory ? onionProductId : null,
          notes: supplyForm.notes,
        }),
      });
      const data = (await res.json()) as { error?: string; supply_number?: string };
      if (!res.ok) {
        toast.error(data.error ?? 'Could not save supply');
        return;
      }
      toast.success(`Recorded supply ${data.supply_number}`);
      setSupplyOpen(false);
      setSupplyForm({
        supplyDate: getTodayIsoDate(),
        lotNumber: '',
        purchaseAmountRupees: '',
        amountPaidRupees: '',
        paymentMethod: 'cash',
        sackQuantity: '',
        weightKg: '',
        ratePerKg: '',
        addToInventory: false,
        notes: '',
      });
      await refresh();
    } catch {
      toast.error('Network error');
    } finally {
      setSavingSupply(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    let amountPaise = 0;
    try {
      amountPaise = rupeesToPaise(payForm.amountRupees);
    } catch {
      toast.error('Enter a valid payment amount');
      return;
    }
    if (amountPaise <= 0) {
      toast.error('Payment amount must be greater than ₹0');
      return;
    }

    setSavingPay(true);
    try {
      const res = await fetch(`/api/suppliers/${supplier.id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: crypto.randomUUID(),
          paymentDate: payForm.paymentDate,
          amountPaise,
          paymentMethod: payForm.paymentMethod,
          referenceNumber: payForm.referenceNumber,
          notes: payForm.notes,
        }),
      });
      const data = (await res.json()) as { error?: string; payment_number?: string };
      if (!res.ok) {
        toast.error(data.error ?? 'Could not record payment');
        return;
      }
      toast.success(`Recorded payment ${data.payment_number}`);
      setPayOpen(false);
      setPayForm({
        paymentDate: getTodayIsoDate(),
        amountRupees: '',
        paymentMethod: 'cash',
        referenceNumber: '',
        notes: '',
      });
      await refresh();
    } catch {
      toast.error('Network error');
    } finally {
      setSavingPay(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/suppliers/${supplier.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      });
      const data = (await res.json()) as { supplier?: Supplier; error?: string };
      if (!res.ok || !data.supplier) {
        toast.error(data.error ?? 'Failed to update supplier');
        return;
      }
      setSupplier(data.supplier);
      setEditOpen(false);
      toast.success('Supplier updated');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSendWhatsApp = () => {
    const phone = supplier.whatsapp_number || supplier.mobile;
    if (!phone) {
      toast.error('Add a WhatsApp number for this supplier first.');
      return;
    }
    const text = buildSupplierStatementWhatsAppText({
      businessName,
      supplierName: supplier.name,
      balancePaise: supplier.current_balance_paise,
    });
    window.open(buildWaMeUrl(phone, text), '_blank', 'noopener,noreferrer');
  };

  const handleExportCsv = () => {
    const rows = [
      ['Date', 'Description', 'Lot Number', 'Reference', 'Purchase (INR)', 'Paid (INR)', 'Balance (INR)'],
      ...ledger.map((e) => [
        formatBusinessDateTime(e.created_at, timezone),
        `"${e.description.replace(/"/g, '""')}"`,
        e.lot_number ?? '',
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
    a.download = `${supplier.name.replace(/\s+/g, '_')}_Statement.csv`;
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

      <GlassCard variant="strong" className="p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#7A1E24]/15 text-[#7A1E24] dark:text-rose-400">
              <Truck className="h-7 w-7" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-bold text-[var(--text-primary)]">{supplier.name}</h2>
                <span className="rounded-full bg-[#7A1E24]/12 px-2.5 py-0.5 text-xs font-mono text-[#7A1E24] dark:text-rose-400">
                  {supplier.supplier_code}
                </span>
              </div>
              {supplier.business_name && (
                <p className="text-sm font-medium text-[var(--text-secondary)]">
                  {supplier.business_name}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)] pt-1">
                {supplier.mobile && (
                  <a href={`tel:${supplier.mobile}`} className="inline-flex items-center gap-1 hover:underline">
                    <Phone className="h-3.5 w-3.5" />
                    {formatPhoneForDisplay(supplier.mobile)}
                  </a>
                )}
                {supplier.address && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {supplier.address}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <GlassButton
              onClick={() => setSupplyOpen(true)}
              className="bg-[#7A1E24] hover:bg-[#5E151A] text-white"
            >
              <PlusCircle className="h-4 w-4" />
              Add Supply
            </GlassButton>
            <GlassButton variant="glass" onClick={() => setPayOpen(true)}>
              <IndianRupee className="h-4 w-4" />
              Record Payment
            </GlassButton>
            <GlassButton variant="outline" onClick={handleSendWhatsApp}>
              <MessageCircle className="h-4 w-4 text-emerald-600" />
              WhatsApp
            </GlassButton>
            <GlassButton variant="outline" onClick={handleExportCsv}>
              <Download className="h-4 w-4" />
              CSV
            </GlassButton>
            <GlassButton variant="ghost" onClick={() => setEditOpen(true)}>
              <Edit3 className="h-4 w-4" />
              Edit
            </GlassButton>
          </div>
        </div>
      </GlassCard>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <StatCard
          title={supplier.current_balance_paise < 0 ? 'Advance Paid' : 'Money to Pay'}
          value={
            <span
              className={
                supplier.current_balance_paise > 0
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }
            >
              {formatINR(Math.abs(supplier.current_balance_paise))}
            </span>
          }
          subtitle={
            supplier.current_balance_paise > 0
              ? 'Outstanding payable'
              : supplier.current_balance_paise < 0
                ? 'Advance paid ahead'
                : 'Settled'
          }
          tone={supplier.current_balance_paise > 0 ? 'warning' : 'success'}
        />
        <StatCard
          title="Total Purchases"
          value={formatINR(totalPurchasesPaise)}
          subtitle={`${supplies.length} supply entries`}
        />
        <StatCard
          title="Total Payments Made"
          value={formatINR(totalPaymentsPaise)}
          subtitle={`${payments.length} payments`}
          tone="success"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'ledger', label: `Account Ledger (${ledger.length})`, icon: BookOpen },
            { id: 'supplies', label: `Supply & Lot History (${supplies.length})`, icon: Truck },
            { id: 'payments', label: `Payments Made (${payments.length})`, icon: IndianRupee },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <GlassButton
              key={t.id}
              size="sm"
              variant={tab === t.id ? 'primary' : 'glass'}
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
            <p className="text-sm text-[var(--text-secondary)]">No supplier transactions yet.</p>
          ) : (
            <div className="divide-y divide-[var(--glass-border)]">
              {ledger.map((e) => (
                <div
                  key={e.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                >
                  <div>
                    <p className="font-semibold text-[var(--text-primary)]">{e.description}</p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {formatBusinessDateTime(e.created_at, timezone)}
                      {e.lot_number ? ` · Lot: ${e.lot_number}` : ''}
                      {e.reference_info ? ` · Ref: ${e.reference_info}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 tabular-nums">
                    {e.debit_paise > 0 && (
                      <span className="font-semibold text-red-700 dark:text-red-400">
                        + {formatINR(e.debit_paise)}
                      </span>
                    )}
                    {e.credit_paise > 0 && (
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        − {formatINR(e.credit_paise)}
                      </span>
                    )}
                    <div className="text-right min-w-28">
                      <span className="text-[11px] block text-[var(--text-muted)]">Balance</span>
                      <strong className="text-xs">
                        {formatINR(Math.abs(e.balance_after_paise))}
                        {e.balance_after_paise < 0 ? ' Adv' : ''}
                      </strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      {tab === 'supplies' && (
        <GlassCard className="p-4 sm:p-5">
          {supplies.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No supply entries recorded yet.</p>
          ) : (
            <div className="divide-y divide-[var(--glass-border)]">
              {supplies.map((s) => (
                <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-bold text-[var(--text-primary)]">
                      {s.supply_number}
                      {s.lot_number && (
                        <span className="ml-2 rounded-full bg-[#7A1E24]/12 px-2 py-0.5 text-xs font-semibold text-[#7A1E24] dark:text-rose-400">
                          Lot {s.lot_number}
                        </span>
                      )}
                      {s.add_to_inventory && (
                        <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          Added to Stock
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {s.supply_date}
                      {s.sack_quantity ? ` · ${s.sack_quantity} sacks` : ''}
                      {s.weight_milli ? ` · ${formatQuantityFromMilli(s.weight_milli)} kg` : ''}
                      {s.notes ? ` · ${s.notes}` : ''}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-bold text-[var(--text-primary)]">{formatINR(s.purchase_amount_paise)}</p>
                    <p className="text-xs text-emerald-700 dark:text-emerald-400">
                      Paid: {formatINR(s.amount_paid_paise)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      {tab === 'payments' && (
        <GlassCard className="p-4 sm:p-5">
          {payments.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No supplier payments recorded yet.</p>
          ) : (
            <div className="divide-y divide-[var(--glass-border)]">
              {payments.map((p) => (
                <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-semibold text-[var(--text-primary)]">
                      {p.payment_number}{' '}
                      <span className="text-xs uppercase text-[var(--text-secondary)]">
                        ({p.payment_method})
                      </span>
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {p.payment_date}
                      {p.reference_number ? ` · Ref: ${p.reference_number}` : ''}
                    </p>
                  </div>
                  <p className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatINR(p.amount_paise)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      {/* Add Supply Dialog */}
      <GlassDialog open={supplyOpen} onOpenChange={setSupplyOpen} title="Add Supplier Supply">
        <form onSubmit={handleAddSupply} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <GlassInput
              label="Supply Date"
              type="date"
              required
              value={supplyForm.supplyDate}
              onChange={(e) => setSupplyForm({ ...supplyForm, supplyDate: e.target.value })}
            />
            <GlassInput
              label="Lot Number (Optional)"
              placeholder="e.g. LOT-42"
              value={supplyForm.lotNumber}
              onChange={(e) => setSupplyForm({ ...supplyForm, lotNumber: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <GlassInput
              label="Purchase Amount (₹)"
              type="text"
              inputMode="decimal"
              required
              placeholder="e.g. 25000"
              value={supplyForm.purchaseAmountRupees}
              onChange={(e) =>
                setSupplyForm({ ...supplyForm, purchaseAmountRupees: sanitizeDecimal(e.target.value) })
              }
            />
            <GlassInput
              label="Amount Paid Now (₹)"
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={supplyForm.amountPaidRupees}
              onChange={(e) =>
                setSupplyForm({ ...supplyForm, amountPaidRupees: sanitizeDecimal(e.target.value) })
              }
            />
            <GlassSelect
              label="Payment Method"
              value={supplyForm.paymentMethod}
              onChange={(e) =>
                setSupplyForm({ ...supplyForm, paymentMethod: e.target.value as PaymentMethod })
              }
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="other">Other</option>
            </GlassSelect>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <GlassInput
              label="Sacks (Optional)"
              type="text"
              inputMode="numeric"
              value={supplyForm.sackQuantity}
              onChange={(e) =>
                setSupplyForm({ ...supplyForm, sackQuantity: e.target.value.replace(/[^0-9]/g, '') })
              }
            />
            <GlassInput
              label="Total Weight kg (Optional)"
              type="text"
              inputMode="decimal"
              value={supplyForm.weightKg}
              onChange={(e) =>
                setSupplyForm({ ...supplyForm, weightKg: sanitizeDecimal(e.target.value) })
              }
            />
            <GlassInput
              label="Rate ₹/kg (Optional)"
              type="text"
              inputMode="decimal"
              value={supplyForm.ratePerKg}
              onChange={(e) =>
                setSupplyForm({ ...supplyForm, ratePerKg: sanitizeDecimal(e.target.value) })
              }
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm cursor-pointer rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)] p-3">
            <input
              type="checkbox"
              checked={supplyForm.addToInventory}
              onChange={(e) => setSupplyForm({ ...supplyForm, addToInventory: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent-primary)]"
            />
            <span>Add this purchase to Onion inventory (kg)</span>
          </label>

          <GlassInput
            label="Notes (Optional)"
            value={supplyForm.notes}
            onChange={(e) => setSupplyForm({ ...supplyForm, notes: e.target.value })}
          />

          <div className="flex justify-end gap-2">
            <GlassButton type="button" variant="outline" onClick={() => setSupplyOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton
              type="submit"
              loading={savingSupply}
              className="bg-[#7A1E24] hover:bg-[#5E151A] text-white"
            >
              Save Supply
            </GlassButton>
          </div>
        </form>
      </GlassDialog>

      {/* Record Supplier Payment Dialog */}
      <GlassDialog open={payOpen} onOpenChange={setPayOpen} title="Record Supplier Payment">
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <GlassInput
              label="Payment Date"
              type="date"
              required
              value={payForm.paymentDate}
              onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })}
            />
            <GlassInput
              label="Payment Amount (₹)"
              type="text"
              inputMode="decimal"
              required
              placeholder="e.g. 20000"
              value={payForm.amountRupees}
              onChange={(e) =>
                setPayForm({ ...payForm, amountRupees: sanitizeDecimal(e.target.value) })
              }
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <GlassSelect
              label="Payment Method"
              value={payForm.paymentMethod}
              onChange={(e) =>
                setPayForm({ ...payForm, paymentMethod: e.target.value as PaymentMethod })
              }
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="other">Other</option>
            </GlassSelect>
            <GlassInput
              label="Reference # (Optional)"
              value={payForm.referenceNumber}
              onChange={(e) => setPayForm({ ...payForm, referenceNumber: e.target.value })}
            />
          </div>
          <GlassInput
            label="Notes (Optional)"
            value={payForm.notes}
            onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <GlassButton type="button" variant="outline" onClick={() => setPayOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit" loading={savingPay}>
              Save Payment
            </GlassButton>
          </div>
        </form>
      </GlassDialog>

      {/* Edit Supplier Dialog */}
      <GlassDialog open={editOpen} onOpenChange={setEditOpen} title="Edit Supplier">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <GlassInput
            label="Supplier Name"
            required
            value={editForm.name}
            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
          />
          <GlassInput
            label="Business Name"
            value={editForm.businessName}
            onChange={(e) => setEditForm({ ...editForm, businessName: e.target.value })}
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
            <GlassButton type="submit" loading={savingEdit}>
              Save Changes
            </GlassButton>
          </div>
        </form>
      </GlassDialog>
    </div>
  );
}
