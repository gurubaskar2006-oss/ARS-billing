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
} from 'lucide-react';
import {
  GlassButton,
  GlassCard,
  GlassDialog,
  GlassInput,
  GlassSelect,
  CurrencyDisplay,
  CustomerAvatar,
} from '@/components/glass';
import {
  calculateInvoicePreview,
  calculateLineTotalPaise,
  formatINR,
  paiseToRupeesNumber,
  parseQuantityToMilli,
  rupeesToPaise,
} from '@/lib/financial/money';
import { formatPhoneForDisplay } from '@/lib/financial/phone';
import { useOnlineStatus } from '@/components/layout/ConnectionBadge';
import {
  clearActiveAutoDraft,
  getActiveAutoDraft,
  saveActiveAutoDraft,
  saveOfflineInvoiceDraft,
} from '@/lib/db/offline-drafts';
import { BillImagePreviewDialog } from './BillImagePreviewDialog';
import { PaymentDetailsPanel, computePaymentSummary } from './PaymentDetailsPanel';
import {
  useLanguage,
  getOnionTamilReference,
  getUnitTamilReference,
} from '@/components/providers/LanguageProvider';
import type { BillImageData } from '@/lib/billing/bill-image';
import type { Customer, CustomerProductPrice, PaymentMethod, Product } from '@/types/database';

interface OnionRow {
  rowId: string;
  productId: string;
  unit: string;
  quantity: string;
  rateRupees: string;
  savePreferredPrice: boolean;
}

const ONION_UNITS = ['Sack', 'Kg', '50 Kg Sack', '25 Kg Sack', '40 Kg Sack', 'Bag'];

export function OnionBillClient({
  businessId,
  businessName,
  businessAddress,
  businessPhone,
  businessGstin,
  businessFooter,
  timezone,
  initialCustomers,
  products,
  preferredPrices,
  preselectedCustomerId,
  duplicateItems = [],
  taxEnabled,
  defaultTaxRateBps,
}: {
  businessId: string;
  businessName: string;
  businessAddress?: string | null;
  businessPhone?: string | null;
  businessGstin?: string | null;
  businessFooter?: string | null;
  timezone: string;
  initialCustomers: Customer[];
  products: Product[];
  preferredPrices: CustomerProductPrice[];
  preselectedCustomerId?: string;
  duplicateItems?: Array<{
    productId: string;
    quantity: string;
    unit: string;
    unitPricePaise: number;
  }>;
  taxEnabled: boolean;
  defaultTaxRateBps: number;
}) {
  const isOnline = useOnlineStatus();
  const { t } = useLanguage();
  const [customers, setCustomers] = React.useState<Customer[]>(initialCustomers);
  const [customerSearch, setCustomerSearch] = React.useState('');
  const [selectedCustomer, setSelectedCustomer] = React.useState<Customer | null>(() =>
    preselectedCustomerId
      ? initialCustomers.find((c) => c.id === preselectedCustomerId) ?? null
      : null
  );
  const [showCustomerList, setShowCustomerList] = React.useState(false);

  // Quick Add / One-Time Customer Dialog
  const [quickAddOpen, setQuickAddOpen] = React.useState(false);
  const [quickCreating, setQuickCreating] = React.useState(false);
  const [quickCust, setQuickCust] = React.useState({ name: '', shopName: '', mobile: '' });

  const makeRow = React.useCallback(
    (product?: Product, custId?: string): OnionRow => {
      const target = product ?? products[0];
      const pref =
        target && custId
          ? preferredPrices.find((pp) => pp.customer_id === custId && pp.product_id === target.id)
          : undefined;
      return {
        rowId: crypto.randomUUID(),
        productId: target?.id ?? '',
        unit: target?.unit ?? 'Sack',
        quantity: '',
        rateRupees: target
          ? String(paiseToRupeesNumber(pref ? pref.preferred_price_paise : target.current_price_paise))
          : '',
        savePreferredPrice: false,
      };
    },
    [products, preferredPrices]
  );

  const [rows, setRows] = React.useState<OnionRow[]>(() => {
    if (duplicateItems.length > 0) {
      return duplicateItems.map((it) => ({
        rowId: crypto.randomUUID(),
        productId: it.productId,
        unit: it.unit,
        quantity: it.quantity,
        rateRupees: String(paiseToRupeesNumber(it.unitPricePaise)),
        savePreferredPrice: false,
      }));
    }
    return [makeRow(products[0], preselectedCustomerId)];
  });

  const [amountReceivedRupees, setAmountReceivedRupees] = React.useState('');
  const [paymentMethod, setPaymentMethod] = React.useState<PaymentMethod>('cash');
  const [notes, setNotes] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [idempotencyKey, setIdempotencyKey] = React.useState(() => crypto.randomUUID());
  const [draftRestored, setDraftRestored] = React.useState(false);

  // Image Preview Dialog
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [previewData, setPreviewData] = React.useState<BillImageData | null>(null);
  const [createdInvoiceId, setCreatedInvoiceId] = React.useState<string | null>(null);

  // Restore isolated onion auto-draft on mount (unless duplicating a bill)
  React.useEffect(() => {
    if (duplicateItems.length > 0) return;
    getActiveAutoDraft(businessId, 'onion')
      .then((draft) => {
        if (!draft || draft.items.length === 0) return;
        const foundCust = initialCustomers.find((c) => c.id === draft.customerId) ?? null;
        if (foundCust) setSelectedCustomer(foundCust);
        setRows(
          draft.items.map((it) => ({
            rowId: crypto.randomUUID(),
            productId: it.productId,
            unit: it.unit || 'Sack',
            quantity: String(it.quantityMilli ? it.quantityMilli / 1000 : it.quantity),
            rateRupees: String(paiseToRupeesNumber(it.unitPricePaise)),
            savePreferredPrice: Boolean(it.savePreferredPrice),
          }))
        );
        if (draft.notes) setNotes(draft.notes);
        if (draft.amountReceivedPaise > 0) {
          setAmountReceivedRupees(String(paiseToRupeesNumber(draft.amountReceivedPaise)));
        }
        if (draft.paymentMethod) setPaymentMethod(draft.paymentMethod);
        setDraftRestored(true);
      })
      .catch(() => {});
  }, [businessId, duplicateItems.length, initialCustomers]);

  // Auto-save isolated onion draft whenever rows/customer change
  React.useEffect(() => {
    const validItems = rows
      .filter((r) => r.productId && parseQuantityToMilli(r.quantity) > 0)
      .map((r) => {
        const prod = products.find((p) => p.id === r.productId);
        let ratePaise = 0;
        try {
          ratePaise = rupeesToPaise(r.rateRupees || '0');
        } catch {
          ratePaise = 0;
        }
        const qm = parseQuantityToMilli(r.quantity);
        return {
          productId: r.productId,
          productName: prod?.name ?? 'Onion',
          tamilName: prod?.tamil_name ?? null,
          unit: r.unit,
          quantity: Math.max(1, Math.round(qm / 1000)),
          quantityMilli: qm,
          unitPricePaise: ratePaise,
          savePreferredPrice: r.savePreferredPrice,
        };
      });

    if (validItems.length === 0) return;

    const timer = setTimeout(() => {
      let receivedPaise = 0;
      try {
        receivedPaise = rupeesToPaise(amountReceivedRupees || '0');
      } catch {
        receivedPaise = 0;
      }
      saveActiveAutoDraft(businessId, 'onion', {
        idempotencyKey,
        customerId: selectedCustomer?.id ?? '',
        customerName: selectedCustomer?.name ?? '',
        customerPhone: selectedCustomer?.mobile ?? '',
        items: validItems,
        amountReceivedPaise: receivedPaise,
        paymentMethod,
        discountPaise: 0,
        notes,
      }).catch(() => {});
    }, 600);

    return () => clearTimeout(timer);
  }, [rows, selectedCustomer, amountReceivedRupees, paymentMethod, notes, businessId, idempotencyKey, products]);

  const filteredCustomers = React.useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers.slice(0, 6);
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.mobile ?? '').includes(q) ||
          (c.shop_name ?? '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [customers, customerSearch]);

  const handleSelectCustomer = (customer: Customer) => {
    setSelectedCustomer(customer);
    setShowCustomerList(false);
    setCustomerSearch('');
    // Suggest preferred prices without blocking manual edits
    setRows((prev) =>
      prev.map((row) => {
        const pref = preferredPrices.find(
          (pp) => pp.customer_id === customer.id && pp.product_id === row.productId
        );
        if (pref && !row.quantity) {
          return { ...row, rateRupees: String(paiseToRupeesNumber(pref.preferred_price_paise)) };
        }
        return row;
      })
    );
  };

  const handleProductChange = (rowId: string, productId: string) => {
    const prod = products.find((p) => p.id === productId);
    const pref = selectedCustomer
      ? preferredPrices.find(
          (pp) => pp.customer_id === selectedCustomer.id && pp.product_id === productId
        )
      : undefined;
    setRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId
          ? {
              ...r,
              productId,
              unit: prod?.unit ?? r.unit,
              rateRupees: prod
                ? String(paiseToRupeesNumber(pref ? pref.preferred_price_paise : prod.current_price_paise))
                : r.rateRupees,
            }
          : r
      )
    );
  };

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCust.name.trim()) {
      toast.error('Please enter a customer name');
      return;
    }
    setQuickCreating(true);
    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: quickCust.name.trim(),
          shopName: quickCust.shopName.trim(),
          mobile: quickCust.mobile.trim(),
          forceConfirm: true,
        }),
      });
      const data = (await res.json()) as { customer?: Customer; error?: string };
      if (!res.ok || !data.customer) {
        toast.error(data.error ?? 'Could not add customer');
        return;
      }
      setCustomers((prev) => [data.customer!, ...prev]);
      handleSelectCustomer(data.customer);
      setQuickCust({ name: '', shopName: '', mobile: '' });
      setQuickAddOpen(false);
      toast.success(`Added ${data.customer.name}`);
    } catch {
      toast.error('Network error while adding customer');
    } finally {
      setQuickCreating(false);
    }
  };

  const computedRows = React.useMemo(() => {
    return rows.map((r) => {
      const prod = products.find((p) => p.id === r.productId);
      const qtyMilli = parseQuantityToMilli(r.quantity);
      let unitPricePaise = 0;
      try {
        unitPricePaise = rupeesToPaise(r.rateRupees || '0');
      } catch {
        unitPricePaise = 0;
      }
      const lineTotalPaise = calculateLineTotalPaise(qtyMilli, unitPricePaise);
      return { row: r, prod, qtyMilli, unitPricePaise, lineTotalPaise };
    });
  }, [rows, products]);

  const activeItems = computedRows.filter((c) => c.prod && c.qtyMilli > 0);
  const amountReceivedPaise = (() => {
    try {
      return Math.max(0, rupeesToPaise(amountReceivedRupees || '0'));
    } catch {
      return 0;
    }
  })();

  const preview = calculateInvoicePreview({
    items: activeItems.map((c) => ({
      quantity: Math.max(1, Math.round(c.qtyMilli / 1000)),
      quantityMilli: c.qtyMilli,
      unitPricePaise: c.unitPricePaise,
    })),
    previousBalancePaise: selectedCustomer?.current_balance_paise ?? 0,
    taxEnabled,
    taxRateBps: defaultTaxRateBps,
    amountReceivedPaise,
  });

  const paymentSummary = computePaymentSummary(preview.invoiceTotalPaise, amountReceivedPaise);

  const resetForm = async () => {
    await clearActiveAutoDraft(businessId, 'onion');
    setSelectedCustomer(null);
    setRows([makeRow(products[0])]);
    setAmountReceivedRupees('');
    setNotes('');
    setDraftRestored(false);
    setCreatedInvoiceId(null);
    setIdempotencyKey(crypto.randomUUID());
  };

  const handleSaveAndShare = async () => {
    if (!selectedCustomer) {
      toast.error('Please select or add a customer first.');
      setShowCustomerList(true);
      return;
    }
    if (activeItems.length === 0) {
      toast.error('Please enter quantity for at least one onion item.');
      return;
    }
    if (paymentSummary.isOverpaid) {
      toast.error('Amount received cannot exceed the Grand Total. Please correct it.');
      return;
    }
    if (submitting) return;

    const billImagePayload: BillImageData = {
      businessName,
      businessAddress,
      businessPhone,
      businessGstin,
      businessFooter,
      billNumber: 'DRAFT',
      billType: 'onion',
      issuedAt: new Date().toISOString(),
      timezone,
      customerName: selectedCustomer.name,
      customerPhone: selectedCustomer.whatsapp_number || selectedCustomer.mobile || null,
      notes: notes || null,
      items: activeItems.map((c) => ({
        productName: c.prod!.name,
        tamilName: c.prod!.tamil_name ?? null,
        category: c.prod!.category,
        quantity: Math.max(1, Math.round(c.qtyMilli / 1000)),
        quantityMilli: c.qtyMilli,
        unit: c.row.unit,
        unitPricePaise: c.unitPricePaise,
        lineTotalPaise: c.lineTotalPaise,
      })),
      subtotalPaise: preview.subtotalPaise,
      taxPaise: preview.taxPaise,
      discountPaise: 0,
      invoiceTotalPaise: preview.invoiceTotalPaise,
      previousBalancePaise: preview.previousBalancePaise,
      totalPayablePaise: preview.totalPayablePaise,
      amountReceivedPaise: preview.amountReceivedPaise,
      closingBalancePaise: preview.closingBalancePaise,
      paymentMethod: amountReceivedPaise > 0 ? paymentMethod : null,
      showBalanceSummary: Boolean(
        preview.previousBalancePaise !== 0 || preview.amountReceivedPaise > 0
      ),
      layout: 'compact',
    };

    if (!isOnline) {
      await saveOfflineInvoiceDraft({
        id: crypto.randomUUID(),
        idempotencyKey,
        businessId,
        billType: 'onion',
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
        customerPhone: selectedCustomer.mobile ?? '',
        items: activeItems.map((c) => ({
          productId: c.prod!.id,
          productName: c.prod!.name,
          tamilName: c.prod!.tamil_name ?? null,
          unit: c.row.unit,
          quantity: Math.max(1, Math.round(c.qtyMilli / 1000)),
          quantityMilli: c.qtyMilli,
          unitPricePaise: c.unitPricePaise,
          savePreferredPrice: c.row.savePreferredPrice,
        })),
        amountReceivedPaise,
        paymentMethod: amountReceivedPaise > 0 ? paymentMethod : null,
        discountPaise: 0,
        notes,
      });
      toast.warning('Saved offline draft (no internet). You can still preview & share the image.');
      setPreviewData(billImagePayload);
      setCreatedInvoiceId(null);
      setPreviewOpen(true);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: selectedCustomer.id,
          idempotencyKey,
          billType: 'onion',
          items: activeItems.map((c) => ({
            productId: c.prod!.id,
            quantity: Math.max(1, Math.round(c.qtyMilli / 1000)),
            quantityMilli: c.qtyMilli,
            unit: c.row.unit,
            unitPricePaise: c.unitPricePaise,
            savePreferredPrice: c.row.savePreferredPrice,
          })),
          amountReceivedPaise,
          paymentMethod: amountReceivedPaise > 0 ? paymentMethod : null,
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
        error?: string;
      };

      if (!res.ok || !data.invoice_id) {
        toast.error(data.error ?? 'Could not save bill. Please check the entries.');
        return;
      }

      await clearActiveAutoDraft(businessId, 'onion');
      setCreatedInvoiceId(data.invoice_id);
      setPreviewData({
        ...billImagePayload,
        billNumber: data.invoice_number ?? 'ON-BILL',
        invoiceTotalPaise: data.invoice_total_paise ?? billImagePayload.invoiceTotalPaise,
        previousBalancePaise: data.previous_balance_paise ?? billImagePayload.previousBalancePaise,
        totalPayablePaise: data.total_payable_paise ?? billImagePayload.totalPayablePaise,
        amountReceivedPaise: data.amount_received_paise ?? billImagePayload.amountReceivedPaise,
        closingBalancePaise: data.closing_balance_paise ?? billImagePayload.closingBalancePaise,
      });
      setPreviewOpen(true);
      toast.success(`Bill ${data.invoice_number} saved!`);
    } catch {
      toast.error('Network error while saving bill. Your draft is safely stored.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-28">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/home"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--bg-elevated)] border border-[var(--glass-border)] text-[var(--text-primary)] hover:bg-[var(--accent-tint)] transition-colors"
            aria-label="Back to Billing Home"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
              {t('onion.title')}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              {t('onion.subtitle')}
            </p>
          </div>
        </div>
        {!isOnline && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-warning-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--status-warning)]">
            <WifiOff className="h-3.5 w-3.5" />
            Offline Mode
          </span>
        )}
      </div>

      {draftRestored && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--status-warning-bg)] border border-[var(--status-warning)]/30 px-4 py-2.5 text-xs font-medium text-[var(--status-warning)]">
          <span>{t('onion.draftRestored')}</span>
          <button
            type="button"
            onClick={resetForm}
            className="inline-flex items-center gap-1 font-bold underline cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t('bill.startFresh')}
          </button>
        </div>
      )}

      {/* 1. Customer Selection */}
      <GlassCard variant="strong" className="p-4 sm:p-5 space-y-3 bg-[var(--bg-elevated)]">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-[var(--text-primary)]">
            1. {t('bill.customer')}
          </p>
          <GlassButton size="sm" variant="outline" onClick={() => setQuickAddOpen(true)}>
            <UserPlus className="h-4 w-4" />
            {t('bill.quickAddCustomer')}
          </GlassButton>
        </div>

        {selectedCustomer ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--accent-tint)] border border-[var(--accent-primary)]/25 p-3">
            <div className="flex items-center gap-3 min-w-0">
              <CustomerAvatar name={selectedCustomer.name} />
              <div className="min-w-0">
                <p className="font-bold text-base text-[var(--text-primary)] truncate">
                  {selectedCustomer.name}
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  {selectedCustomer.mobile
                    ? formatPhoneForDisplay(selectedCustomer.mobile)
                    : 'One-time customer'}
                  {selectedCustomer.current_balance_paise !== 0 && (
                    <>
                      {' · Balance: '}
                      <CurrencyDisplay paise={selectedCustomer.current_balance_paise} classify />
                    </>
                  )}
                </p>
              </div>
            </div>
            <GlassButton
              size="sm"
              variant="ghost"
              onClick={() => {
                setSelectedCustomer(null);
                setShowCustomerList(true);
              }}
            >
              Change
            </GlassButton>
          </div>
        ) : (
          <div className="space-y-2.5">
            <GlassInput
              placeholder={t('bill.searchCustomer')}
              value={customerSearch}
              onFocus={() => setShowCustomerList(true)}
              onChange={(e) => {
                setCustomerSearch(e.target.value);
                setShowCustomerList(true);
              }}
              leftIcon={<Search className="h-4 w-4" />}
            />
            {(showCustomerList || customerSearch) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pt-1">
                {filteredCustomers.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectCustomer(c)}
                    className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--bg-elevated)] px-3 py-2 text-left hover:border-[var(--accent-primary)] transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {c.name}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] truncate">
                        {c.mobile ? formatPhoneForDisplay(c.mobile) : 'Walk-in / One-time'}
                      </p>
                    </div>
                    {c.current_balance_paise !== 0 && (
                      <CurrencyDisplay
                        paise={c.current_balance_paise}
                        classify
                        className="text-xs shrink-0"
                      />
                    )}
                  </button>
                ))}
                {filteredCustomers.length === 0 && (
                  <p className="text-xs text-[var(--text-secondary)] p-2 col-span-full">
                    No matching customer. Tap &ldquo;Quick Add Customer&rdquo; to add them.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </GlassCard>

      {/* 2-6. Onion Line Items */}
      <GlassCard variant="strong" className="p-4 sm:p-5 space-y-4 bg-[var(--bg-elevated)]">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-[var(--text-primary)]">
            2. {t('onion.itemsHeading')}
          </p>
          <span className="text-xs text-[var(--text-secondary)]">
            {activeItems.length} item(s) added
          </span>
        </div>

        <div className="space-y-3">
          {rows.map((row, idx) => {
            const comp = computedRows[idx];
            return (
              <div
                key={row.rowId}
                className="rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 p-3.5 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-5">
                    <GlassSelect
                      label={`${t('onion.variety')} #${idx + 1}`}
                      value={row.productId}
                      onChange={(e) => handleProductChange(row.rowId, e.target.value)}
                    >
                      {products.map((p) => {
                        const taRef = getOnionTamilReference(p.name, p.tamil_name);
                        return (
                          <option key={p.id} value={p.id}>
                            {p.name}
                            {taRef ? ` — ${taRef}` : ''}
                          </option>
                        );
                      })}
                    </GlassSelect>
                  </div>

                  <div className="sm:col-span-2">
                    <GlassSelect
                      label={t('bill.unitSize')}
                      value={row.unit}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) => (r.rowId === row.rowId ? { ...r, unit: e.target.value } : r))
                        )
                      }
                    >
                      {Array.from(new Set([row.unit, ...ONION_UNITS])).map((u) => {
                        const uTa = getUnitTamilReference(u);
                        return (
                          <option key={u} value={u}>
                            {u}
                            {uTa ? ` (${uTa})` : ''}
                          </option>
                        );
                      })}
                    </GlassSelect>
                  </div>

                  <div className="sm:col-span-2">
                    <GlassInput
                      label={t('bill.qty')}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="0"
                      value={row.quantity}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.rowId === row.rowId ? { ...r, quantity: e.target.value } : r
                          )
                        )
                      }
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <GlassInput
                      label={t('bill.rate')}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="0"
                      value={row.rateRupees}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.rowId === row.rowId ? { ...r, rateRupees: e.target.value } : r
                          )
                        )
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--glass-border)]/70">
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={row.savePreferredPrice}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.rowId === row.rowId
                              ? { ...r, savePreferredPrice: e.target.checked }
                              : r
                          )
                        )
                      }
                      className="h-4 w-4 accent-[var(--accent-primary)] rounded"
                    />
                    {t('bill.rememberRate')}
                  </label>

                  <div className="flex items-center gap-3">
                    <span className="text-base font-bold text-[var(--text-primary)] tabular-nums">
                      {t('bill.amount')}: {formatINR(comp?.lineTotalPaise ?? 0)}
                    </span>
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setRows((prev) => prev.filter((r) => r.rowId !== row.rowId))}
                        aria-label="Remove item"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[var(--status-error)] hover:bg-[var(--status-error-bg)] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* 7. Add another item */}
        <GlassButton
          type="button"
          variant="outline"
          className="w-full min-h-12 text-sm font-semibold"
          onClick={() => setRows((prev) => [...prev, makeRow(products[0], selectedCustomer?.id)])}
        >
          <Plus className="h-4 w-4" />
          {t('bill.addAnotherOnion')}
        </GlassButton>
      </GlassCard>

      {/* Permanent Payment Details Section (NOT collapsible, NOT optional) */}
      <PaymentDetailsPanel
        grandTotalPaise={preview.invoiceTotalPaise}
        amountReceivedRupees={amountReceivedRupees}
        onAmountReceivedChange={setAmountReceivedRupees}
        paymentMethod={paymentMethod}
        onPaymentMethodChange={setPaymentMethod}
        notes={notes}
        onNotesChange={setNotes}
        accentClass="emerald"
      />

      {/* Sticky 8 & 9. Grand Total + Save & Share Bill */}
      <div className="sticky bottom-20 lg:bottom-4 z-20">
        <GlassCard
          variant="strong"
          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-2 border-[var(--accent-primary)]/30 shadow-xl bg-[var(--bg-elevated)]"
        >
          <div className="flex flex-wrap items-baseline gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {t('bill.grandTotal')}
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-[var(--accent-primary)] tabular-nums">
                {formatINR(preview.invoiceTotalPaise)}
              </p>
            </div>
            <div className="text-xs font-semibold text-[var(--text-secondary)]">
              {t('bill.balance')}:{' '}
              <span
                className={
                  paymentSummary.remainingBalancePaise > 0
                    ? 'text-red-600 font-bold'
                    : 'text-emerald-600 font-bold'
                }
              >
                {formatINR(paymentSummary.remainingBalancePaise)}
              </span>{' '}
              (
              {paymentSummary.status === 'paid'
                ? t('pay.paid')
                : paymentSummary.status === 'partial'
                  ? t('pay.partial')
                  : t('pay.unpaid')}
              )
            </div>
          </div>

          <GlassButton
            size="lg"
            className="min-h-13 px-7 text-base font-bold w-full sm:w-auto"
            loading={submitting}
            onClick={handleSaveAndShare}
          >
            <Share2 className="h-5 w-5" />
            {t('bill.saveShare')}
          </GlassButton>
        </GlassCard>
      </div>

      {/* Quick Add Customer Dialog */}
      <GlassDialog
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
        title="Quick Add Customer"
        description="Phone number is optional for quick one-time bills."
      >
        <form onSubmit={handleQuickAddCustomer} className="space-y-4">
          <GlassInput
            label="Customer Name"
            required
            placeholder="e.g. Murugan"
            value={quickCust.name}
            onChange={(e) => setQuickCust((c) => ({ ...c, name: e.target.value }))}
          />
          <GlassInput
            label="Phone Number (Optional)"
            inputMode="tel"
            placeholder="10-digit mobile for WhatsApp"
            value={quickCust.mobile}
            onChange={(e) => setQuickCust((c) => ({ ...c, mobile: e.target.value }))}
          />
          <GlassInput
            label="Shop Name (Optional)"
            placeholder="e.g. Sri Murugan Stores"
            value={quickCust.shopName}
            onChange={(e) => setQuickCust((c) => ({ ...c, shopName: e.target.value }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <GlassButton type="button" variant="ghost" onClick={() => setQuickAddOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit" loading={quickCreating}>
              Add &amp; Select
            </GlassButton>
          </div>
        </form>
      </GlassDialog>

      {/* PNG Image Preview & WhatsApp Share Dialog */}
      <BillImagePreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        billData={previewData}
        invoiceId={createdInvoiceId}
        onCreateNew={() => {
          setPreviewOpen(false);
          resetForm();
        }}
        onDone={() => {
          resetForm();
        }}
      />
    </div>
  );
}
