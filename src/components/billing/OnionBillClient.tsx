'use client';

import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  Search,
  UserPlus,
  Plus,
  Trash2,
  Share2,
  ArrowLeft,
  WifiOff,
  RotateCcw,
  Phone,
  Scale,
} from 'lucide-react';
import {
  GlassButton,
  GlassCard,
  GlassDialog,
  GlassInput,
  CurrencyDisplay,
  CustomerAvatar,
} from '@/components/glass';
import {
  calculateLineTotalPaise,
  formatINR,
  formatQuantityFromMilli,
  parseQuantityToMilli,
  rupeesToPaise,
} from '@/lib/financial/money';
import { computeWeighingChargePaise } from '@/lib/catalogue/onion-products';
import { useOnlineStatus } from '@/components/layout/ConnectionBadge';
import {
  clearActiveAutoDraft,
  getActiveAutoDraft,
  saveActiveAutoDraft,
  saveOfflineInvoiceDraft,
} from '@/lib/db/offline-drafts';
import { BillImagePreviewDialog } from './BillImagePreviewDialog';
import { PaymentDetailsPanel, computePaymentSummary } from './PaymentDetailsPanel';
import { maskPhoneNumber } from '@/lib/billing/filename';
import { SHOP_BRANDING } from '@/config/branding';
import type { BillImageData } from '@/lib/billing/bill-image';
import type { Customer, PaymentMethod, Product } from '@/types/database';

interface OnionRow {
  rowId: string;
  bags: string;
  weightKg: string;
  rateRupees: string;
}

function sanitizeWholeNumber(raw: string): string {
  return raw.replace(/[^0-9]/g, '');
}

function sanitizeDecimal(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  return parts.length <= 2 ? cleaned : `${parts[0]}.${parts.slice(1).join('')}`;
}

function createEmptyRow(seedId?: string): OnionRow {
  return {
    rowId: seedId ?? crypto.randomUUID(),
    bags: '',
    weightKg: '',
    rateRupees: '',
  };
}

export function OnionBillClient({
  businessId,
  businessName,
  businessAddress,
  businessPhone,
  businessSecondaryPhone,
  businessGstin,
  businessFooter,
  businessShopNumber,
  businessDescription,
  businessGpayNumber,
  timezone,
  initialCustomers,
  onionProduct,
  preselectedCustomerId,
  duplicateItems = [],
  duplicateWeighingCharge = '',
  taxEnabled,
  defaultTaxRateBps,
}: {
  businessId: string;
  businessName: string;
  businessAddress?: string | null;
  businessPhone?: string | null;
  businessSecondaryPhone?: string | null;
  businessGstin?: string | null;
  businessFooter?: string | null;
  businessShopNumber?: string | null;
  businessDescription?: string | null;
  businessGpayNumber?: string | null;
  timezone: string;
  initialCustomers: Customer[];
  onionProduct: Product | null;
  preselectedCustomerId?: string;
  duplicateItems?: Array<{
    bagCount: string;
    weightKg: string;
    rateRupees: string;
  }>;
  duplicateWeighingCharge?: string;
  taxEnabled: boolean;
  defaultTaxRateBps: number;
}) {
  const isOnline = useOnlineStatus();
  const [customers, setCustomers] = React.useState<Customer[]>(initialCustomers);
  const [customerSearch, setCustomerSearch] = React.useState('');
  const [selectedCustomerId, setSelectedCustomerId] = React.useState(preselectedCustomerId ?? '');
  const [quickAddOpen, setQuickAddOpen] = React.useState(false);
  const [quickCust, setQuickCust] = React.useState({ name: '', mobile: '' });
  const [addingCust, setAddingCust] = React.useState(false);

  // Single Onion product rows (no variety cards, no dropdowns, no presets)
  const [rows, setRows] = React.useState<OnionRow[]>(() =>
    duplicateItems.length > 0
      ? duplicateItems.map((it, idx) => ({
          rowId: `dup-${idx}`,
          bags: it.bagCount,
          weightKg: it.weightKg,
          rateRupees: it.rateRupees,
        }))
      : [{ rowId: 'initial-0', bags: '', weightKg: '', rateRupees: '' }]
  );

  // Optional Weighing Charge per Sack (₹) — default empty / ₹0 for every new invoice
  const [weighingChargeRupees, setWeighingChargeRupees] = React.useState(duplicateWeighingCharge);

  // Permanent Payment Details
  const [amountReceivedRupees, setAmountReceivedRupees] = React.useState('');
  const [paymentMethod, setPaymentMethod] = React.useState<PaymentMethod>('cash');
  const [notes, setNotes] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [draftRestored, setDraftRestored] = React.useState(false);

  const [billPreviewOpen, setBillPreviewOpen] = React.useState(false);
  const [completedBill, setCompletedBill] = React.useState<{
    data: BillImageData;
    invoiceId: string | null;
  } | null>(null);

  const idempotencyKeyRef = React.useRef<string>('');
  const customerSearchRef = React.useRef<HTMLInputElement>(null);
  const firstWeightRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    idempotencyKeyRef.current = crypto.randomUUID();
  }, []);

  const selectedCustomer = React.useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId]
  );

  // Restore auto-saved draft on mount (when not duplicating)
  React.useEffect(() => {
    if (duplicateItems.length > 0) return;
    let active = true;
    getActiveAutoDraft(businessId, 'onion')
      .then((draft) => {
        if (!active || !draft) return;
        const hasUsefulData =
          Boolean(draft.customerId) ||
          draft.items.some((it) => (it.quantityMilli ?? 0) > 0 || (it.bagCount ?? 0) > 0);
        if (!hasUsefulData) return;

        if (draft.customerId) setSelectedCustomerId(draft.customerId);
        if (draft.items.length > 0) {
          setRows(
            draft.items.map((it, idx) => ({
              rowId: `draft-${idx}-${Date.now()}`,
              bags: it.bagCount && it.bagCount > 0 ? String(it.bagCount) : '',
              weightKg:
                it.quantityMilli && it.quantityMilli > 0
                  ? formatQuantityFromMilli(it.quantityMilli)
                  : '',
              rateRupees: it.unitPricePaise > 0 ? String(it.unitPricePaise / 100) : '',
            }))
          );
        }
        if (typeof draft.weighingChargePerSackPaise === 'number' && draft.weighingChargePerSackPaise > 0) {
          setWeighingChargeRupees(String(draft.weighingChargePerSackPaise / 100));
        }
        if (draft.amountReceivedPaise > 0) {
          setAmountReceivedRupees(String(draft.amountReceivedPaise / 100));
        }
        if (draft.paymentMethod) setPaymentMethod(draft.paymentMethod);
        if (draft.notes) setNotes(draft.notes);
        setDraftRestored(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [businessId, duplicateItems.length]);

  const parsedWeighingChargePerSackPaise = React.useMemo(() => {
    const trimmed = weighingChargeRupees.trim();
    if (!trimmed) return 0;
    try {
      const p = rupeesToPaise(trimmed);
      return p > 0 ? p : 0;
    } catch {
      return 0;
    }
  }, [weighingChargeRupees]);

  const computedRows = React.useMemo(() => {
    return rows.map((r) => {
      const bagsInt = r.bags.trim() ? Math.max(0, parseInt(r.bags, 10) || 0) : 0;
      const weightMilli = r.weightKg.trim() ? parseQuantityToMilli(r.weightKg) : 0;
      let ratePaise = 0;
      if (r.rateRupees.trim()) {
        try {
          ratePaise = Math.max(0, rupeesToPaise(r.rateRupees));
        } catch {
          ratePaise = 0;
        }
      }
      // Onion Purchase Amount = Total Actual Weight (kg) × Rate per kg (NEVER multiplied by sacks!)
      const lineTotalPaise =
        weightMilli > 0 && ratePaise > 0 ? calculateLineTotalPaise(weightMilli, ratePaise) : 0;
      return {
        ...r,
        bagsInt,
        weightMilli,
        ratePaise,
        lineTotalPaise,
      };
    });
  }, [rows]);

  const totalSacks = React.useMemo(
    () => computedRows.reduce((sum, r) => sum + r.bagsInt, 0),
    [computedRows]
  );

  const totalWeightMilli = React.useMemo(
    () => computedRows.reduce((sum, r) => sum + r.weightMilli, 0),
    [computedRows]
  );

  const onionSubtotalPaise = React.useMemo(
    () => computedRows.reduce((sum, r) => sum + r.lineTotalPaise, 0),
    [computedRows]
  );

  // Total Weighing Charges = Total Sacks × Weighing Charge per Sack
  const totalWeighingChargePaise = React.useMemo(
    () => computeWeighingChargePaise(totalSacks, parsedWeighingChargePerSackPaise),
    [totalSacks, parsedWeighingChargePerSackPaise]
  );

  const taxPaise = React.useMemo(() => {
    if (!taxEnabled || defaultTaxRateBps <= 0) return 0;
    return Math.round(((onionSubtotalPaise + totalWeighingChargePaise) * defaultTaxRateBps) / 10000);
  }, [taxEnabled, defaultTaxRateBps, onionSubtotalPaise, totalWeighingChargePaise]);

  const currentBillTotalPaise = onionSubtotalPaise + totalWeighingChargePaise + taxPaise;
  const previousPendingPaise = selectedCustomer?.current_balance_paise ?? 0;
  const totalPayablePaise = previousPendingPaise + currentBillTotalPaise;

  const parsedReceivedPaise = React.useMemo(() => {
    const trimmed = amountReceivedRupees.trim();
    if (!trimmed) return 0;
    try {
      const p = rupeesToPaise(trimmed);
      return p > 0 ? p : 0;
    } catch {
      return 0;
    }
  }, [amountReceivedRupees]);

  const remainingPendingPaise = totalPayablePaise - parsedReceivedPaise;
  const paymentSummary = computePaymentSummary(currentBillTotalPaise, parsedReceivedPaise);

  // Auto-save active draft debounced (preserves unsynchronized local work)
  React.useEffect(() => {
    const timer = setTimeout(() => {
      const hasData =
        Boolean(selectedCustomerId) ||
        computedRows.some((r) => r.bagsInt > 0 || r.weightMilli > 0 || r.ratePaise > 0) ||
        parsedWeighingChargePerSackPaise > 0 ||
        parsedReceivedPaise > 0 ||
        notes.trim().length > 0;
      if (!hasData) return;

      void saveActiveAutoDraft(businessId, 'onion', {
        idempotencyKey: idempotencyKeyRef.current || 'auto-draft',
        customerId: selectedCustomerId,
        customerName: selectedCustomer?.name ?? '',
        customerPhone: selectedCustomer?.mobile ?? '',
        items: computedRows.map((r) => ({
          productId: onionProduct?.id ?? '',
          productName: 'Onion',
          unit: 'Kg',
          quantity: Math.max(0, Math.round(r.weightMilli / 1000)),
          quantityMilli: r.weightMilli,
          bagCount: r.bagsInt,
          pricingBasis: 'per_kg',
          unitPricePaise: r.ratePaise,
        })),
        amountReceivedPaise: parsedReceivedPaise,
        weighingChargePerSackPaise: parsedWeighingChargePerSackPaise,
        paymentMethod,
        discountPaise: 0,
        notes,
      }).catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [
    businessId,
    selectedCustomerId,
    selectedCustomer,
    computedRows,
    onionProduct?.id,
    parsedWeighingChargePerSackPaise,
    parsedReceivedPaise,
    paymentMethod,
    notes,
  ]);

  const filteredCustomers = React.useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers.slice(0, 6);
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.mobile.toLowerCase().includes(q) ||
          (c.shop_name ?? '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [customers, customerSearch]);

  const updateRow = (rowId: string, patch: Partial<OnionRow>) => {
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  };

  const handleAddRow = () => {
    setRows((prev) => [...prev, createEmptyRow()]);
  };

  const handleRemoveRow = (rowId: string) => {
    setRows((prev) => (prev.length <= 1 ? [createEmptyRow()] : prev.filter((r) => r.rowId !== rowId)));
  };

  const resetForm = React.useCallback(async () => {
    setSelectedCustomerId('');
    setCustomerSearch('');
    setRows([createEmptyRow()]);
    setWeighingChargeRupees('');
    setAmountReceivedRupees('');
    setPaymentMethod('cash');
    setNotes('');
    setDraftRestored(false);
    idempotencyKeyRef.current = crypto.randomUUID();
    await clearActiveAutoDraft(businessId, 'onion').catch(() => {});
  }, [businessId]);

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCust.name.trim()) {
      toast.error('Enter customer name');
      return;
    }
    setAddingCust(true);
    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: quickCust.name.trim(),
          mobile: quickCust.mobile.trim(),
          whatsappNumber: quickCust.mobile.trim(),
        }),
      });
      const data = (await res.json()) as { customer?: Customer; error?: string };
      if (!res.ok || !data.customer) {
        toast.error(data.error ?? 'Could not add customer');
        return;
      }
      setCustomers((prev) => [data.customer!, ...prev]);
      setSelectedCustomerId(data.customer.id);
      setQuickCust({ name: '', mobile: '' });
      setQuickAddOpen(false);
      toast.success(`Added ${data.customer.name}`);
    } catch {
      toast.error('Network error adding customer');
    } finally {
      setAddingCust(false);
    }
  };

  const handleSaveAndShare = React.useCallback(async () => {
    if (!selectedCustomer) {
      toast.error('Please select or add a customer first');
      customerSearchRef.current?.focus();
      return;
    }

    if (!onionProduct) {
      toast.error('No active Onion product found in your database. Add "Onion" in Products & Rates.');
      return;
    }

    const validRows = computedRows.filter((r) => r.weightMilli > 0 && r.ratePaise > 0);
    if (validRows.length === 0) {
      toast.error('Enter valid Weight (kg) and Rate (₹/kg) for at least one Onion row');
      firstWeightRef.current?.focus();
      return;
    }

    if (paymentSummary.isOverpaid) {
      toast.error('Payment received cannot exceed the Current Bill Total');
      return;
    }

    // Save offline draft honestly if internet is unavailable
    if (!isOnline) {
      await saveOfflineInvoiceDraft({
        id: crypto.randomUUID(),
        idempotencyKey: idempotencyKeyRef.current || crypto.randomUUID(),
        businessId,
        billType: 'onion',
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
        customerPhone: selectedCustomer.mobile,
        items: validRows.map((r) => ({
          productId: onionProduct.id,
          productName: 'Onion',
          unit: 'Kg',
          quantity: Math.max(1, Math.round(r.weightMilli / 1000)),
          quantityMilli: r.weightMilli,
          bagCount: r.bagsInt,
          pricingBasis: 'per_kg',
          unitPricePaise: r.ratePaise,
        })),
        amountReceivedPaise: parsedReceivedPaise,
        weighingChargePerSackPaise: parsedWeighingChargePerSackPaise,
        paymentMethod: parsedReceivedPaise > 0 ? paymentMethod : null,
        discountPaise: 0,
        notes,
      });
      toast.info('Offline: saved as a local draft. Post it from Old Bills once connected.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: selectedCustomer.id,
          idempotencyKey: idempotencyKeyRef.current || crypto.randomUUID(),
          billType: 'onion',
          weighingChargePerSackPaise: parsedWeighingChargePerSackPaise,
          items: validRows.map((r) => ({
            productId: onionProduct.id,
            quantity: Math.max(1, Math.round(r.weightMilli / 1000)),
            quantityMilli: r.weightMilli,
            bagCount: r.bagsInt > 0 ? r.bagsInt : undefined,
            pricingBasis: 'per_kg',
            unit: 'Kg',
            unitPricePaise: r.ratePaise,
            savePreferredPrice: false,
          })),
          amountReceivedPaise: parsedReceivedPaise,
          paymentMethod: parsedReceivedPaise > 0 ? paymentMethod : null,
          discountPaise: 0,
          notes,
        }),
      });

      const data = (await res.json()) as {
        invoice_id?: string;
        invoice_number?: string;
        previous_balance_paise?: number;
        invoice_total_paise?: number;
        total_payable_paise?: number;
        amount_received_paise?: number;
        closing_balance_paise?: number;
        subtotal_paise?: number;
        total_sacks?: number;
        weighing_charge_per_sack_paise?: number;
        total_weighing_charge_paise?: number;
        error?: string;
      };

      if (!res.ok || !data.invoice_id || !data.invoice_number) {
        toast.error(data.error ?? 'Could not save bill. Please check your entries.');
        return;
      }

      const issuedAt = new Date().toISOString();
      const billData: BillImageData = {
        businessName,
        businessAddress,
        businessPhone,
        businessSecondaryPhone: businessSecondaryPhone || SHOP_BRANDING.secondaryContact,
        businessShopNumber: businessShopNumber || SHOP_BRANDING.shopNumber,
        businessDescription: businessDescription || SHOP_BRANDING.shopSubtitle,
        businessGpayNumber: businessGpayNumber || SHOP_BRANDING.gpayNumber,
        businessGstin,
        businessFooter,
        billNumber: data.invoice_number,
        billType: 'onion',
        templateVersion: 'v4-ars-garden-single-onion-en',
        issuedAt,
        timezone,
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
        customerPhone: selectedCustomer.whatsapp_number || selectedCustomer.mobile || null,
        notes: notes || null,
        items: validRows.map((r) => ({
          productName: 'Onion',
          tamilName: null,
          quantity: Math.max(1, Math.round(r.weightMilli / 1000)),
          quantityMilli: r.weightMilli,
          unit: 'Kg',
          unitPricePaise: r.ratePaise,
          lineTotalPaise: r.lineTotalPaise,
          bagCount: r.bagsInt > 0 ? r.bagsInt : null,
          pricingBasis: 'per_kg',
        })),
        subtotalPaise: data.subtotal_paise ?? onionSubtotalPaise,
        totalSacks: data.total_sacks ?? totalSacks,
        weighingChargePerSackPaise:
          data.weighing_charge_per_sack_paise ?? parsedWeighingChargePerSackPaise,
        totalWeighingChargePaise: data.total_weighing_charge_paise ?? totalWeighingChargePaise,
        taxPaise,
        discountPaise: 0,
        invoiceTotalPaise: data.invoice_total_paise ?? currentBillTotalPaise,
        previousBalancePaise: data.previous_balance_paise ?? previousPendingPaise,
        totalPayablePaise: data.total_payable_paise ?? totalPayablePaise,
        amountReceivedPaise: data.amount_received_paise ?? parsedReceivedPaise,
        closingBalancePaise: data.closing_balance_paise ?? remainingPendingPaise,
        paymentMethod: parsedReceivedPaise > 0 ? paymentMethod : null,
        showBalanceSummary: true,
        layout: 'compact',
      };

      // Update cached customer balance in UI immediately
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === selectedCustomer.id
            ? { ...c, current_balance_paise: billData.closingBalancePaise ?? c.current_balance_paise }
            : c
        )
      );

      await clearActiveAutoDraft(businessId, 'onion').catch(() => {});
      setDraftRestored(false);
      setCompletedBill({ data: billData, invoiceId: data.invoice_id });
      setBillPreviewOpen(true);
      idempotencyKeyRef.current = crypto.randomUUID();
      toast.success(`Bill ${data.invoice_number} saved!`);
    } catch {
      toast.error('Network error while saving bill. Your entries are still safe.');
    } finally {
      setSubmitting(false);
    }
  }, [
    selectedCustomer,
    onionProduct,
    computedRows,
    paymentSummary.isOverpaid,
    isOnline,
    businessId,
    businessName,
    businessAddress,
    businessPhone,
    businessSecondaryPhone,
    businessShopNumber,
    businessDescription,
    businessGpayNumber,
    businessGstin,
    businessFooter,
    timezone,
    parsedReceivedPaise,
    parsedWeighingChargePerSackPaise,
    totalWeighingChargePaise,
    totalSacks,
    onionSubtotalPaise,
    taxPaise,
    currentBillTotalPaise,
    previousPendingPaise,
    totalPayablePaise,
    remainingPendingPaise,
    paymentMethod,
    notes,
  ]);

  // Optional keyboard shortcuts: F2 customer, F4 weight, F6 payment, F8 save
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (billPreviewOpen) return;
      if (e.key === 'F2') {
        e.preventDefault();
        customerSearchRef.current?.focus();
      } else if (e.key === 'F4') {
        e.preventDefault();
        firstWeightRef.current?.focus();
      } else if (e.key === 'F6') {
        e.preventDefault();
        document.getElementById('payment-received-input')?.focus();
      } else if (e.key === 'F8') {
        e.preventDefault();
        if (!submitting) void handleSaveAndShare();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [billPreviewOpen, submitting, handleSaveAndShare]);

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-28">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/home"
            aria-label="Back to Billing Home"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--glass-border)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
              Onion Billing
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              Enter sacks, total actual weight (kg), and selling rate (₹/kg).
            </p>
          </div>
        </div>
        {!isOnline && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-warning-bg)] px-3 py-1 text-xs font-semibold text-[var(--status-warning)]">
            <WifiOff className="h-3.5 w-3.5" />
            Offline Mode
          </span>
        )}
      </div>

      {draftRestored && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-medium text-amber-800 dark:text-amber-300">
          <span>Your unfinished Onion Bill draft was restored automatically.</span>
          <button
            type="button"
            onClick={() => void resetForm()}
            className="inline-flex items-center gap-1 font-bold hover:underline cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Start Fresh
          </button>
        </div>
      )}

      {/* 1. Customer Selection */}
      <GlassCard variant="strong" className="p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <span>1. Customer</span>
            <kbd className="hidden sm:inline rounded bg-[var(--bg-canvas)] border border-[var(--glass-border)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
              F2
            </kbd>
          </h3>
          <GlassButton size="sm" variant="outline" onClick={() => setQuickAddOpen(true)}>
            <UserPlus className="h-4 w-4" />
            Quick Add Customer
          </GlassButton>
        </div>

        {selectedCustomer ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--accent-tint)] border border-[var(--accent-primary)]/25 p-3">
            <div className="flex items-center gap-3">
              <CustomerAvatar name={selectedCustomer.name} />
              <div>
                <p className="font-bold text-[var(--text-primary)]">{selectedCustomer.name}</p>
                <p className="text-xs text-[var(--text-secondary)]">
                  {maskPhoneNumber(selectedCustomer.mobile)} · Previous Pending:{' '}
                  <strong className={previousPendingPaise > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}>
                    <CurrencyDisplay paise={previousPendingPaise} />
                  </strong>
                </p>
              </div>
            </div>
            <GlassButton size="sm" variant="ghost" onClick={() => setSelectedCustomerId('')}>
              Change
            </GlassButton>
          </div>
        ) : (
          <div className="space-y-2.5">
            <GlassInput
              ref={customerSearchRef}
              placeholder="Search customer by name or phone number..."
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
            />
            <div className="flex flex-wrap gap-2">
              {filteredCustomers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCustomerId(c.id);
                    setCustomerSearch('');
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)] cursor-pointer"
                >
                  <span>{c.name}</span>
                  {c.current_balance_paise > 0 && (
                    <span className="text-[11px] font-bold text-red-600 dark:text-red-400">
                      ({formatINR(c.current_balance_paise)})
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </GlassCard>

      {/* 2. Single Product: Onion (Direct Typing — No Arrows / No Presets / No Variety Cards) */}
      <GlassCard variant="strong" className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
              <span>2. Onion</span>
              <kbd className="hidden sm:inline rounded bg-[var(--bg-canvas)] border border-[var(--glass-border)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                F4
              </kbd>
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Amount = Total Actual Weight (kg) × Rate (₹/kg)
            </p>
          </div>
          <span className="text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
            Total: {totalSacks} sack(s) · {formatQuantityFromMilli(totalWeightMilli)} kg
          </span>
        </div>

        <div className="space-y-3">
          {computedRows.map((row, idx) => (
            <div
              key={row.rowId}
              className="rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)] p-3.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-1">
                    Product #{idx + 1}
                  </p>
                  <div className="min-h-11 flex items-center px-3 rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--bg-elevated)] text-sm font-bold text-[var(--text-primary)]">
                    Onion
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <GlassInput
                    label="Sacks"
                    type="text"
                    inputMode="numeric"
                    placeholder="e.g. 5"
                    value={row.bags}
                    onChange={(e) => updateRow(row.rowId, { bags: sanitizeWholeNumber(e.target.value) })}
                  />
                </div>

                <div className="sm:col-span-3">
                  <GlassInput
                    ref={idx === 0 ? firstWeightRef : undefined}
                    label="Total Weight (kg)"
                    type="text"
                    inputMode="decimal"
                    placeholder="e.g. 250"
                    value={row.weightKg}
                    onChange={(e) => updateRow(row.rowId, { weightKg: sanitizeDecimal(e.target.value) })}
                  />
                </div>

                <div className="sm:col-span-2">
                  <GlassInput
                    label="Rate (₹/kg)"
                    type="text"
                    inputMode="decimal"
                    placeholder="e.g. 45"
                    value={row.rateRupees}
                    onChange={(e) => updateRow(row.rowId, { rateRupees: sanitizeDecimal(e.target.value) })}
                  />
                </div>

                <div className="sm:col-span-3 flex items-center justify-between gap-2 pb-1">
                  <div>
                    <p className="text-[11px] font-semibold text-[var(--text-muted)]">Amount</p>
                    <p className="text-lg font-bold text-[#7A1E24] dark:text-rose-400 tabular-nums">
                      {formatINR(row.lineTotalPaise)}
                    </p>
                  </div>
                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(row.rowId)}
                      aria-label="Remove row"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[var(--status-error)] hover:bg-[var(--status-error-bg)] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        <GlassButton type="button" variant="outline" onClick={handleAddRow} className="w-full sm:w-auto">
          <Plus className="h-4 w-4" />
          Add Row (Onion)
        </GlassButton>
      </GlassCard>

      {/* 3. Optional Weighing Charges Section */}
      <GlassCard variant="strong" className="p-4 sm:p-5 space-y-3 border border-[var(--glass-border)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Scale className="h-4 w-4 text-[#7A1E24] dark:text-rose-400" />
            <span>3. Weighing Charges</span>
          </h3>
          <span className="text-xs text-[var(--text-secondary)]">Optional — defaults to ₹0</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-5">
            <GlassInput
              label="Weighing Charge per Sack (₹)"
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={weighingChargeRupees}
              onChange={(e) => setWeighingChargeRupees(sanitizeDecimal(e.target.value))}
            />
          </div>
          <div className="sm:col-span-7 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--glass-border)] px-4 py-3 text-sm">
            <span className="text-[var(--text-secondary)]">
              {totalWeighingChargePaise > 0
                ? `${totalSacks} sack(s) × ${formatINR(parsedWeighingChargePerSackPaise)}`
                : 'No weighing charges applied'}
            </span>
            <strong className="text-base font-bold text-[var(--text-primary)] tabular-nums">
              {formatINR(totalWeighingChargePaise)}
            </strong>
          </div>
        </div>
      </GlassCard>

      {/* Financial Summary Strip */}
      <GlassCard className="p-4 space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-[var(--text-secondary)]">Onion Purchase</span>
          <strong className="tabular-nums">{formatINR(onionSubtotalPaise)}</strong>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--text-secondary)]">
            {totalWeighingChargePaise > 0
              ? `Weighing Charges (${totalSacks} sacks × ${formatINR(parsedWeighingChargePerSackPaise)})`
              : 'Weighing Charges'}
          </span>
          <strong className="tabular-nums">{formatINR(totalWeighingChargePaise)}</strong>
        </div>
        <div className="flex justify-between text-base font-bold border-t border-[var(--glass-border)] pt-2">
          <span>Current Bill Total</span>
          <span className="text-[#7A1E24] dark:text-rose-400 tabular-nums">
            {formatINR(currentBillTotalPaise)}
          </span>
        </div>
        {previousPendingPaise !== 0 && (
          <>
            <div className="flex justify-between text-xs">
              <span className="text-[var(--text-secondary)]">Previous Pending</span>
              <span className="font-semibold tabular-nums">
                <CurrencyDisplay paise={previousPendingPaise} />
              </span>
            </div>
            <div className="flex justify-between text-xs font-bold">
              <span>Total Payable</span>
              <span className="tabular-nums">{formatINR(totalPayablePaise)}</span>
            </div>
          </>
        )}
      </GlassCard>

      {/* 4. Permanent Payment Details */}
      <PaymentDetailsPanel
        grandTotalPaise={currentBillTotalPaise}
        amountReceivedRupees={amountReceivedRupees}
        onAmountReceivedChange={setAmountReceivedRupees}
        paymentMethod={paymentMethod}
        onPaymentMethodChange={setPaymentMethod}
        notes={notes}
        onNotesChange={setNotes}
      />

      {/* Sticky Action Bar */}
      <div className="fixed bottom-16 lg:bottom-0 inset-x-0 z-20 p-3 bg-[var(--bg-elevated)]/95 border-t border-[var(--glass-border)] backdrop-blur-md">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase text-[var(--text-muted)]">
              Current Bill Total
            </p>
            <p className="text-xl font-extrabold text-[var(--text-primary)] tabular-nums">
              {formatINR(currentBillTotalPaise)}
            </p>
          </div>
          <GlassButton
            size="lg"
            loading={submitting}
            onClick={() => void handleSaveAndShare()}
            className="min-h-12 px-6 font-bold bg-[#7A1E24] hover:bg-[#5E151A] text-white"
          >
            <Share2 className="h-4.5 w-4.5" />
            <span>Save &amp; Share Bill</span>
            <kbd className="hidden sm:inline ml-1 rounded bg-white/20 px-1.5 py-0.5 text-[10px]">F8</kbd>
          </GlassButton>
        </div>
      </div>

      {/* Quick Add Customer Dialog */}
      <GlassDialog open={quickAddOpen} onOpenChange={setQuickAddOpen} title="Quick Add Customer">
        <form onSubmit={handleQuickAddCustomer} className="space-y-4">
          <GlassInput
            label="Customer Name"
            required
            autoFocus
            placeholder="e.g. Ramesh"
            value={quickCust.name}
            onChange={(e) => setQuickCust({ ...quickCust, name: e.target.value })}
          />
          <GlassInput
            label="Phone / WhatsApp Number"
            type="tel"
            placeholder="e.g. 9840788756"
            leftIcon={<Phone className="h-4 w-4" />}
            value={quickCust.mobile}
            onChange={(e) => setQuickCust({ ...quickCust, mobile: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <GlassButton type="button" variant="outline" onClick={() => setQuickAddOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit" loading={addingCust}>
              Save Customer
            </GlassButton>
          </div>
        </form>
      </GlassDialog>

      {/* Bill Completion & Direct WhatsApp Share Dialog */}
      <BillImagePreviewDialog
        open={billPreviewOpen}
        onOpenChange={setBillPreviewOpen}
        billData={completedBill?.data ?? null}
        invoiceId={completedBill?.invoiceId ?? null}
        onCreateNew={() => {
          setBillPreviewOpen(false);
          void resetForm();
        }}
      />
    </div>
  );
}
