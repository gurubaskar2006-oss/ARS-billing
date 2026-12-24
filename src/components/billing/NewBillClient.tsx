'use client';

import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  Search,
  UserPlus,
  Plus,
  Minus,
  CheckCircle2,
  Download,
  Share2,
  MessageCircle,
  WifiOff,
  Save,
  RotateCcw,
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
} from '@/components/glass';
import {
  calculateInvoicePreview,
  classifyBalance,
  formatINR,
  paiseToRupeesNumber,
  rupeesToPaise,
} from '@/lib/financial/money';
import { formatPhoneForDisplay } from '@/lib/financial/phone';
import { useOnlineStatus } from '@/components/layout/ConnectionBadge';
import { saveOfflineInvoiceDraft } from '@/lib/db/offline-drafts';
import { buildInvoiceWhatsAppText, buildWaMeUrl, sharePdfViaWebShare } from '@/lib/whatsapp/provider';
import type { Customer, CustomerProductPrice, PaymentMethod, Product } from '@/types/database';

interface LineState {
  quantity: number;
  unitPriceRupees: string;
  savePreferredPrice: boolean;
}

interface CreatedInvoiceResult {
  invoice_id: string;
  invoice_number: string;
  previous_balance_paise: number;
  invoice_total_paise: number;
  total_payable_paise: number;
  amount_received_paise: number;
  closing_balance_paise: number;
}

export function NewBillClient({
  businessId,
  businessName,
  initialCustomers,
  products,
  preferredPrices,
  preselectedCustomerId,
  taxEnabled,
  defaultTaxRateBps,
}: {
  businessId: string;
  businessName: string;
  initialCustomers: Customer[];
  products: Product[];
  preferredPrices: CustomerProductPrice[];
  preselectedCustomerId?: string;
  taxEnabled: boolean;
  defaultTaxRateBps: number;
}) {
  const isOnline = useOnlineStatus();
  const [customers, setCustomers] = React.useState<Customer[]>(initialCustomers);
  const [customerSearch, setCustomerSearch] = React.useState('');
  const [selectedCustomer, setSelectedCustomer] = React.useState<Customer | null>(() =>
    preselectedCustomerId ? initialCustomers.find((c) => c.id === preselectedCustomerId) ?? null : null
  );

  // Quick Add Customer Dialog
  const [quickAddOpen, setQuickAddOpen] = React.useState(false);
  const [quickCreating, setQuickCreating] = React.useState(false);
  const [quickCust, setQuickCust] = React.useState({ name: '', shopName: '', mobile: '' });

  // Line items keyed by productId
  const [lines, setLines] = React.useState<Record<string, LineState>>(() => {
    const map: Record<string, LineState> = {};
    const initialCustId = preselectedCustomerId
      ? initialCustomers.find((c) => c.id === preselectedCustomerId)?.id
      : undefined;
    products.forEach((p) => {
      const pref = initialCustId
        ? preferredPrices.find((pp) => pp.customer_id === initialCustId && pp.product_id === p.id)
        : undefined;
      map[p.id] = {
        quantity: 0,
        unitPriceRupees: String(
          paiseToRupeesNumber(pref ? pref.preferred_price_paise : p.current_price_paise)
        ),
        savePreferredPrice: false,
      };
    });
    return map;
  });

  const handleSelectCustomer = React.useCallback(
    (customer: Customer) => {
      setSelectedCustomer(customer);
      setLines((prev) => {
        const next = { ...prev };
        products.forEach((p) => {
          const pref = preferredPrices.find(
            (pp) => pp.customer_id === customer.id && pp.product_id === p.id
          );
          next[p.id] = {
            ...(next[p.id] ?? { quantity: 0, savePreferredPrice: false }),
            unitPriceRupees: String(
              paiseToRupeesNumber(pref ? pref.preferred_price_paise : p.current_price_paise)
            ),
          };
        });
        return next;
      });
    },
    [products, preferredPrices]
  );

  const [amountReceivedRupees, setAmountReceivedRupees] = React.useState('');
  const [paymentMethod, setPaymentMethod] = React.useState<PaymentMethod>('cash');
  const [discountRupees, setDiscountRupees] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [idempotencyKey, setIdempotencyKey] = React.useState(() => crypto.randomUUID());
  const [submitting, setSubmitting] = React.useState(false);
  const [savedInvoice, setSavedInvoice] = React.useState<CreatedInvoiceResult | null>(null);
  const [waFallbackUrl, setWaFallbackUrl] = React.useState<string | null>(null);

  const filteredCustomers = React.useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers.slice(0, 8);
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.mobile.toLowerCase().includes(q) ||
          (c.shop_name ?? '').toLowerCase().includes(q) ||
          c.customer_code.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [customers, customerSearch]);

  const activeItems = React.useMemo(() => {
    return products
      .map((p) => {
        const state = lines[p.id];
        if (!state || state.quantity <= 0) return null;
        let unitPricePaise = p.current_price_paise;
        try {
          unitPricePaise = rupeesToPaise(state.unitPriceRupees || '0');
        } catch {
          unitPricePaise = p.current_price_paise;
        }
        return {
          product: p,
          quantity: state.quantity,
          unitPricePaise,
          savePreferredPrice: state.savePreferredPrice,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [products, lines]);

  const preview = React.useMemo(() => {
    let receivedPaise = 0;
    let discountPaise = 0;
    try {
      receivedPaise = amountReceivedRupees ? rupeesToPaise(amountReceivedRupees) : 0;
    } catch {
      receivedPaise = 0;
    }
    try {
      discountPaise = discountRupees ? rupeesToPaise(discountRupees) : 0;
    } catch {
      discountPaise = 0;
    }

    return calculateInvoicePreview({
      items: activeItems.map((i) => ({
        quantity: i.quantity,
        unitPricePaise: i.unitPricePaise,
      })),
      previousBalancePaise: selectedCustomer?.current_balance_paise ?? 0,
      discountPaise,
      taxEnabled,
      taxRateBps: defaultTaxRateBps,
      amountReceivedPaise: receivedPaise,
    });
  }, [activeItems, selectedCustomer, amountReceivedRupees, discountRupees, taxEnabled, defaultTaxRateBps]);

  const updateQty = (productId: string, delta: number) => {
    setLines((prev) => {
      const curr = prev[productId] ?? { quantity: 0, unitPriceRupees: '0', savePreferredPrice: false };
      return {
        ...prev,
        [productId]: { ...curr, quantity: Math.max(0, curr.quantity + delta) },
      };
    });
  };

  const handleQuickCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickCreating(true);
    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: quickCust.name,
          shopName: quickCust.shopName,
          mobile: quickCust.mobile,
        }),
      });
      const data = (await res.json()) as { customer?: Customer; error?: string };
      if (!res.ok || !data.customer) {
        toast.error(data.error ?? 'Unable to create customer');
        return;
      }
      setCustomers((prev) => [data.customer!, ...prev]);
      handleSelectCustomer(data.customer);
      setQuickAddOpen(false);
      setQuickCust({ name: '', shopName: '', mobile: '' });
      toast.success(`Selected ${data.customer.name}`);
    } catch {
      toast.error('Network error');
    } finally {
      setQuickCreating(false);
    }
  };

  const handleSubmitBill = React.useCallback(async () => {
    if (!selectedCustomer) {
      toast.error('Please select a customer first');
      return;
    }
    if (activeItems.length === 0) {
      toast.error('Add at least one onion sack');
      return;
    }

    if (!isOnline) {
      await saveOfflineInvoiceDraft({
        id: crypto.randomUUID(),
        idempotencyKey,
        businessId,
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
        items: activeItems.map((i) => ({
          productId: i.product.id,
          productName: i.product.name,
          quantity: i.quantity,
          unitPricePaise: i.unitPricePaise,
          savePreferredPrice: i.savePreferredPrice,
        })),
        amountReceivedPaise: preview.amountReceivedPaise,
        paymentMethod: preview.amountReceivedPaise > 0 ? paymentMethod : null,
        discountPaise: preview.discountPaise,
        notes,
      });
      toast.warning('Offline: Saved as local unsynchronized draft. Connect to internet to post.');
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
          items: activeItems.map((i) => ({
            productId: i.product.id,
            quantity: i.quantity,
            unitPricePaise: i.unitPricePaise,
            savePreferredPrice: i.savePreferredPrice,
          })),
          amountReceivedPaise: preview.amountReceivedPaise,
          paymentMethod: preview.amountReceivedPaise > 0 ? paymentMethod : null,
          discountPaise: preview.discountPaise,
          notes,
        }),
      });
      const data = (await res.json()) as CreatedInvoiceResult & { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? 'Failed to save invoice');
        return;
      }

      setSavedInvoice(data);
      // Update local customer balance immediately
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === selectedCustomer.id
            ? { ...c, current_balance_paise: data.closing_balance_paise }
            : c
        )
      );
      setSelectedCustomer((prev) =>
        prev ? { ...prev, current_balance_paise: data.closing_balance_paise } : prev
      );
      toast.success(`Invoice ${data.invoice_number} saved!`);
    } catch {
      toast.error('Network error while saving invoice');
    } finally {
      setSubmitting(false);
    }
  }, [
    selectedCustomer,
    activeItems,
    isOnline,
    idempotencyKey,
    businessId,
    preview.amountReceivedPaise,
    preview.discountPaise,
    paymentMethod,
    notes,
  ]);

  // Desktop keyboard shortcut Ctrl/Cmd + Enter
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !savedInvoice && !submitting) {
        e.preventDefault();
        handleSubmitBill();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSubmitBill, savedInvoice, submitting]);

  const handleResetForNextBill = () => {
    setSavedInvoice(null);
    setWaFallbackUrl(null);
    setIdempotencyKey(crypto.randomUUID());
    setAmountReceivedRupees('');
    setDiscountRupees('');
    setNotes('');
    setLines((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => {
        next[k] = { ...next[k], quantity: 0, savePreferredPrice: false };
      });
      return next;
    });
  };

  const handleWhatsAppShare = async () => {
    if (!savedInvoice || !selectedCustomer) return;
    const summaryText = buildInvoiceWhatsAppText({
      businessName,
      customerName: selectedCustomer.name,
      customerPhone: selectedCustomer.whatsapp_number,
      invoiceNumber: savedInvoice.invoice_number,
      invoiceTotalPaise: savedInvoice.invoice_total_paise,
      previousBalancePaise: savedInvoice.previous_balance_paise,
      amountReceivedPaise: savedInvoice.amount_received_paise,
      closingBalancePaise: savedInvoice.closing_balance_paise,
    });

    try {
      const pdfRes = await fetch(`/api/pdf/invoice/${savedInvoice.invoice_id}`);
      if (pdfRes.ok) {
        const blob = await pdfRes.blob();
        const result = await sharePdfViaWebShare({
          pdfBlob: blob,
          filename: `Invoice-${savedInvoice.invoice_number}.pdf`,
          title: `Invoice ${savedInvoice.invoice_number}`,
          text: summaryText,
        });
        if (result === 'shared') {
          toast.success('Share sheet opened with PDF');
          return;
        }
        if (result === 'cancelled') return;

        // Desktop fallback: download PDF + show wa.me link
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Invoice-${savedInvoice.invoice_number}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch {
      // Proceed to wa.me fallback
    }

    const waUrl = buildWaMeUrl(selectedCustomer.whatsapp_number, summaryText);
    setWaFallbackUrl(waUrl);
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  // Post-save success screen
  if (savedInvoice && selectedCustomer) {
    const closing = classifyBalance(savedInvoice.closing_balance_paise);
    return (
      <GlassCard variant="strong" className="max-w-xl mx-auto p-6 sm:p-8 space-y-6 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--status-success-bg)] text-[var(--status-success)]">
          <CheckCircle2 className="h-8 w-8" />
        </div>
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-[var(--accent-primary)]">
            {savedInvoice.invoice_number}
          </p>
          <h2 className="text-2xl font-bold text-[var(--text-primary)] mt-1">Invoice Saved</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Recorded atomically for {selectedCustomer.name}
          </p>
        </div>

        <GlassCard variant="subtle" className="p-4 text-sm space-y-2 text-left">
          <div className="flex justify-between">
            <span className="text-[var(--text-secondary)]">Previous Balance</span>
            <CurrencyDisplay paise={savedInvoice.previous_balance_paise} classify />
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--text-secondary)]">Current Purchase</span>
            <CurrencyDisplay paise={savedInvoice.invoice_total_paise} />
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--text-secondary)]">Payment Received</span>
            <CurrencyDisplay
              paise={savedInvoice.amount_received_paise}
              className="text-[var(--status-success)]"
            />
          </div>
          <div className="border-t border-[var(--glass-border)] pt-2 flex justify-between font-bold text-base">
            <span>{closing.kind === 'advance' ? 'Advance Credit' : 'Remaining Outstanding'}</span>
            <CurrencyDisplay paise={savedInvoice.closing_balance_paise} classify />
          </div>
        </GlassCard>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <a
            href={`/api/pdf/invoice/${savedInvoice.invoice_id}`}
            target="_blank"
            rel="noreferrer"
            className="w-full"
          >
            <GlassButton variant="glass" size="lg" className="w-full">
              <Download className="h-4 w-4" />
              Download PDF
            </GlassButton>
          </a>
          <GlassButton size="lg" className="w-full" onClick={handleWhatsAppShare}>
            <Share2 className="h-4 w-4" />
            Share via WhatsApp
          </GlassButton>
        </div>

        {waFallbackUrl && (
          <div className="rounded-[var(--radius-control)] bg-[var(--accent-tint)] p-3 text-xs text-left text-[var(--text-primary)] space-y-1">
            <p className="font-semibold flex items-center gap-1.5">
              <MessageCircle className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              Desktop WhatsApp Attachment Guide
            </p>
            <p className="text-[var(--text-secondary)]">
              The PDF was downloaded to your device and WhatsApp opened with the summary text. Please attach{' '}
              <code>Invoice-{savedInvoice.invoice_number}.pdf</code> manually in the WhatsApp chat.
            </p>
          </div>
        )}

        <div className="flex items-center justify-center gap-4 pt-2">
          <GlassButton variant="outline" onClick={handleResetForNextBill}>
            <RotateCcw className="h-4 w-4" />
            Create Another Bill
          </GlassButton>
          <Link href={`/invoices/${savedInvoice.invoice_id}`}>
            <GlassButton variant="ghost">View Invoice</GlassButton>
          </Link>
        </div>
      </GlassCard>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Column: Customer + Onion Sacks */}
      <div className="lg:col-span-7 space-y-5">
        {!isOnline && (
          <div className="rounded-[var(--radius-control)] bg-[var(--status-warning-bg)] p-3.5 text-xs text-[var(--status-warning)] flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>
              You are offline. You can prepare a local draft, which will remain unsynchronized until internet returns.
            </span>
          </div>
        )}

        {/* Step 1: Customer Selection */}
        <GlassCard variant="strong" className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
              1. Select Customer
            </h2>
            <GlassButton size="sm" variant="glass" onClick={() => setQuickAddOpen(true)}>
              <UserPlus className="h-3.5 w-3.5" />
              Quick Add
            </GlassButton>
          </div>

          {selectedCustomer ? (
            <div className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] bg-[var(--accent-tint)] p-3.5 border border-[var(--accent-secondary)]/30">
              <div className="flex items-center gap-3 min-w-0">
                <CustomerAvatar name={selectedCustomer.name} />
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--text-primary)] truncate">{selectedCustomer.name}</p>
                  <p className="text-xs text-[var(--text-secondary)] truncate">
                    {formatPhoneForDisplay(selectedCustomer.mobile)}
                    {selectedCustomer.shop_name ? ` · ${selectedCustomer.shop_name}` : ''}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0 flex items-center gap-3">
                <div>
                  <p className="text-[11px] text-[var(--text-secondary)]">Prev. Balance</p>
                  <CurrencyDisplay paise={selectedCustomer.current_balance_paise} classify className="text-sm" />
                </div>
                <GlassButton size="sm" variant="outline" onClick={() => setSelectedCustomer(null)}>
                  Change
                </GlassButton>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <GlassInput
                placeholder="Search customer by name, mobile, or shop..."
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
                {filteredCustomers.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectCustomer(c)}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--bg-elevated)]/70 p-3 text-left hover:border-[var(--accent-primary)] transition-colors cursor-pointer min-h-12"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate">{c.name}</p>
                      <p className="text-xs text-[var(--text-secondary)] truncate">
                        {formatPhoneForDisplay(c.mobile)}
                      </p>
                    </div>
                    <CurrencyDisplay paise={c.current_balance_paise} classify className="text-xs shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </GlassCard>

        {/* Step 2: Onion Sack Cards */}
        <GlassCard variant="strong" className="p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
            2. Select Onion Sacks & Rates
          </h2>

          <div className="space-y-3">
            {products.map((p) => {
              const state = lines[p.id] ?? {
                quantity: 0,
                unitPriceRupees: String(paiseToRupeesNumber(p.current_price_paise)),
                savePreferredPrice: false,
              };
              let unitPaise = p.current_price_paise;
              try {
                unitPaise = rupeesToPaise(state.unitPriceRupees || '0');
              } catch {
                unitPaise = p.current_price_paise;
              }
              const isNegotiated = unitPaise !== p.current_price_paise;
              const lineTotal = state.quantity * unitPaise;

              return (
                <GlassCard
                  key={p.id}
                  variant="subtle"
                  className={`p-4 transition-all ${
                    state.quantity > 0 ? 'border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]/30' : ''
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-[var(--text-primary)]">{p.name}</p>
                        {p.track_inventory && (
                          <span className="text-xs text-[var(--text-muted)] tabular-nums">
                            ({p.current_stock} avail)
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Standard: <CurrencyDisplay paise={p.current_price_paise} className="font-medium" /> / {p.unit}
                        {isNegotiated && (
                          <span className="ml-2 rounded-full bg-[var(--status-warning-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--status-warning)]">
                            Negotiated
                          </span>
                        )}
                      </p>
                    </div>

                    {/* Touch-friendly Quantity Controls */}
                    <div className="flex items-center gap-2">
                      <GlassButton
                        type="button"
                        size="icon"
                        variant="outline"
                        aria-label={`Decrease ${p.name} quantity`}
                        onClick={() => updateQty(p.id, -1)}
                      >
                        <Minus className="h-4 w-4" />
                      </GlassButton>
                      <input
                        type="number"
                        min="0"
                        aria-label={`${p.name} quantity`}
                        value={state.quantity}
                        onChange={(e) => {
                          const qty = Math.max(0, parseInt(e.target.value || '0', 10) || 0);
                          setLines((prev) => ({
                            ...prev,
                            [p.id]: { ...state, quantity: qty },
                          }));
                        }}
                        className="min-h-11 w-16 rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--bg-elevated)] text-center text-base font-bold tabular-nums text-[var(--text-primary)]"
                      />
                      <GlassButton
                        type="button"
                        size="icon"
                        variant="glass"
                        aria-label={`Increase ${p.name} quantity`}
                        onClick={() => updateQty(p.id, 1)}
                      >
                        <Plus className="h-4 w-4" />
                      </GlassButton>
                    </div>
                  </div>

                  {/* Rate Override & Line Total */}
                  <div className="mt-3 pt-3 border-t border-[var(--glass-border)] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-32">
                        <GlassInput
                          label="Selling Rate (₹)"
                          type="number"
                          step="0.01"
                          min="0"
                          value={state.unitPriceRupees}
                          onChange={(e) =>
                            setLines((prev) => ({
                              ...prev,
                              [p.id]: { ...state, unitPriceRupees: e.target.value },
                            }))
                          }
                          className="min-h-9 text-sm font-semibold tabular-nums"
                        />
                      </div>
                      {isNegotiated && selectedCustomer && (
                        <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] pt-4 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={state.savePreferredPrice}
                            onChange={(e) =>
                              setLines((prev) => ({
                                ...prev,
                                [p.id]: { ...state, savePreferredPrice: e.target.checked },
                              }))
                            }
                            className="h-4 w-4 accent-[var(--accent-primary)]"
                          />
                          Save preferred rate
                        </label>
                      )}
                    </div>

                    <div className="text-right">
                      <span className="text-[11px] block text-[var(--text-muted)]">Line Total</span>
                      <CurrencyDisplay paise={lineTotal} className="text-base text-[var(--text-primary)]" />
                    </div>
                  </div>
                </GlassCard>
              );
            })}
          </div>
        </GlassCard>
      </div>

      {/* Right Column: Live Summary & Payment */}
      <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
        <GlassCard variant="strong" className="p-5 space-y-4">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
            3. Summary & Payment
          </h2>

          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Current Purchase</span>
              <CurrencyDisplay paise={preview.subtotalPaise} />
            </div>
            {preview.taxPaise > 0 && (
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Tax</span>
                <CurrencyDisplay paise={preview.taxPaise} />
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Previous Balance</span>
              <CurrencyDisplay paise={preview.previousBalancePaise} classify />
            </div>
            <div className="border-t border-[var(--glass-border)] pt-2 flex justify-between text-base font-bold">
              <span>Total Payable</span>
              <CurrencyDisplay paise={preview.totalPayablePaise} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <GlassInput
              label="Amount Received (₹)"
              type="number"
              step="0.01"
              min="0"
              placeholder="0"
              value={amountReceivedRupees}
              onChange={(e) => setAmountReceivedRupees(e.target.value)}
              className="text-lg font-bold tabular-nums"
            />
            <GlassSelect
              label="Payment Method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="other">Other</option>
            </GlassSelect>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <GlassInput
              label="Discount (₹, Optional)"
              type="number"
              step="0.01"
              min="0"
              placeholder="0"
              value={discountRupees}
              onChange={(e) => setDiscountRupees(e.target.value)}
            />
            <div className="flex items-end">
              <GlassButton
                type="button"
                variant="outline"
                size="md"
                className="w-full"
                onClick={() => {
                  if (preview.totalPayablePaise > 0) {
                    setAmountReceivedRupees(String(paiseToRupeesNumber(preview.totalPayablePaise)));
                  }
                }}
              >
                Mark Full Paid ({formatINR(Math.max(0, preview.totalPayablePaise))})
              </GlassButton>
            </div>
          </div>

          <GlassTextarea
            label="Invoice Notes (Optional)"
            placeholder="Vehicle number, unloading note, etc."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="min-h-16"
          />

          <div className="rounded-[var(--radius-control)] bg-[var(--accent-tint)] p-3.5 flex items-center justify-between">
            <span className="text-sm font-medium text-[var(--text-primary)]">
              {preview.closingClassification.kind === 'advance'
                ? 'Closing Advance Credit'
                : preview.closingClassification.kind === 'settled'
                  ? 'Closing Status'
                  : 'Remaining Outstanding'}
            </span>
            <CurrencyDisplay paise={preview.closingBalancePaise} classify className="text-lg" />
          </div>

          <GlassButton
            type="button"
            size="lg"
            className="w-full"
            loading={submitting}
            onClick={handleSubmitBill}
            disabled={!selectedCustomer || activeItems.length === 0}
          >
            {isOnline ? (
              <>
                <Save className="h-4 w-4" />
                Save Invoice (Ctrl+Enter)
              </>
            ) : (
              <>
                <WifiOff className="h-4 w-4" />
                Save Offline Draft
              </>
            )}
          </GlassButton>
        </GlassCard>
      </div>

      {/* Quick Add Customer Modal */}
      <GlassDialog
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
        title="Quick Add Customer"
        description="Create and select a customer without losing your current bill."
      >
        <form onSubmit={handleQuickCreateCustomer} className="space-y-4">
          <GlassInput
            label="Customer Name"
            required
            placeholder="e.g. Mahesh Shinde"
            value={quickCust.name}
            onChange={(e) => setQuickCust({ ...quickCust, name: e.target.value })}
          />
          <GlassInput
            label="Shop Name (Optional)"
            placeholder="e.g. Shinde Agro"
            value={quickCust.shopName}
            onChange={(e) => setQuickCust({ ...quickCust, shopName: e.target.value })}
          />
          <GlassInput
            label="Mobile Number"
            required
            placeholder="9876543210"
            value={quickCust.mobile}
            onChange={(e) => setQuickCust({ ...quickCust, mobile: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <GlassButton type="button" variant="outline" onClick={() => setQuickAddOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit" loading={quickCreating}>
              Create & Select
            </GlassButton>
          </div>
        </form>
      </GlassDialog>
    </div>
  );
}
