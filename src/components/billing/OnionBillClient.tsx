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
  IndianRupee,
  CheckCircle2,
  Scale,
  ChevronDown,
  ChevronUp,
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
  formatQuantityFromMilli,
  paiseToRupeesNumber,
  parseQuantityToMilli,
  rupeesToPaise,
} from '@/lib/financial/money';
import { useOnlineStatus } from '@/components/layout/ConnectionBadge';
import {
  clearActiveAutoDraft,
  getActiveAutoDraft,
  saveActiveAutoDraft,
  saveOfflineInvoiceDraft,
} from '@/lib/db/offline-drafts';
import { BillImagePreviewDialog } from './BillImagePreviewDialog';
import { PaymentDetailsPanel, computePaymentSummary } from './PaymentDetailsPanel';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { maskPhoneNumber } from '@/lib/billing/filename';
import { DailyPricesDialog } from './DailyPricesDialog';
import {
  QUICK_BAG_WEIGHTS_KG,
  getTodayIstDateKey,
  isSuspiciousLegacySackRate,
  matchCanonicalOnionProduct,
  resolveEffectiveRate,
  sumBagWeightsMilli,
} from '@/lib/catalogue/onion-products';
import { SHOP_BRANDING } from '@/config/branding';
import type { BillImageData } from '@/lib/billing/bill-image';
import type { Customer, CustomerProductPrice, PaymentMethod, Product } from '@/types/database';

interface OnionRow {
  rowId: string;
  productId: string;
  bags: string;
  weightKg: string;
  rateRupees: string;
  savePreferredPrice: boolean;
  // Optional individual bag weights mode
  splitMode: boolean;
  bagWeights: string[];
}

function sanitizeDecimal(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  return parts.length <= 2 ? cleaned : `${parts[0]}.${parts.slice(1).join('')}`;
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
  products: initialProducts,
  preferredPrices,
  lastUpdatedMap: initialLastUpdatedMap = {},
  preselectedCustomerId,
  duplicateItems = [],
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
  products: Product[];
  preferredPrices: CustomerProductPrice[];
  lastUpdatedMap?: Record<string, string>;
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
  const [products, setProducts] = React.useState<Product[]>(initialProducts);
  const [lastUpdatedMap, setLastUpdatedMap] = React.useState<Record<string, string>>(initialLastUpdatedMap);
  const [dailyPricesOpen, setDailyPricesOpen] = React.useState(false);

  // Daily price confirmation persisted per Asia/Kolkata business day
  const confirmStorageKey = `tradeflow-daily-prices-confirmed-${businessId}`;
  const todayIstKey = React.useMemo(() => getTodayIstDateKey(), []);
  const confirmedDateKey = React.useSyncExternalStore(
    (cb) => {
      if (typeof window === 'undefined') return () => {};
      window.addEventListener('tradeflow-price-confirm', cb);
      window.addEventListener('storage', cb);
      return () => {
        window.removeEventListener('tradeflow-price-confirm', cb);
        window.removeEventListener('storage', cb);
      };
    },
    () => (typeof window !== 'undefined' ? window.localStorage.getItem(confirmStorageKey) : todayIstKey),
    () => todayIstKey
  );
  const needsDailyConfirmation = confirmedDateKey !== todayIstKey;

  const confirmTodayRates = React.useCallback(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(confirmStorageKey, todayIstKey);
    window.dispatchEvent(new Event('tradeflow-price-confirm'));
    toast.success("Today's per-kg onion rates confirmed.");
  }, [confirmStorageKey, todayIstKey]);

  const [customers, setCustomers] = React.useState<Customer[]>(initialCustomers);
  const [customerSearch, setCustomerSearch] = React.useState('');
  const [selectedCustomer, setSelectedCustomer] = React.useState<Customer | null>(() =>
    preselectedCustomerId
      ? initialCustomers.find((c) => c.id === preselectedCustomerId) ?? null
      : null
  );
  const [showCustomerList, setShowCustomerList] = React.useState(false);

  const customerSearchRef = React.useRef<HTMLInputElement | null>(null);
  const quickCardRef = React.useRef<HTMLButtonElement | null>(null);
  const weightRefs = React.useRef<Record<string, HTMLInputElement | null>>({});

  // Quick Add / Edit Phone dialogs
  const [quickAddOpen, setQuickAddOpen] = React.useState(false);
  const [quickCreating, setQuickCreating] = React.useState(false);
  const [quickCust, setQuickCust] = React.useState({ name: '', shopName: '', mobile: '' });
  const [editPhoneOpen, setEditPhoneOpen] = React.useState(false);
  const [editPhoneValue, setEditPhoneValue] = React.useState('');
  const [savingPhone, setSavingPhone] = React.useState(false);

  const getProductPerKgRate = React.useCallback(
    (prod?: Product, custId?: string): number => {
      if (!prod) return 0;
      const pref = custId
        ? preferredPrices.find((pp) => pp.customer_id === custId && pp.product_id === prod.id)
        : undefined;
      const safeStandard = isSuspiciousLegacySackRate(
        prod.current_price_paise,
        prod.unit,
        prod.pricing_basis
      )
        ? 0
        : prod.current_price_paise;
      const safePref =
        pref && !isSuspiciousLegacySackRate(pref.preferred_price_paise, prod.unit, prod.pricing_basis)
          ? pref.preferred_price_paise
          : null;
      return resolveEffectiveRate({
        customerPreferredPaise: safePref,
        standardPricePaise: safeStandard,
      }).ratePaise;
    },
    [preferredPrices]
  );

  const makeRow = React.useCallback(
    (product?: Product, custId?: string, initialRowId?: string): OnionRow => {
      const target = product ?? products[0];
      const ratePaise = getProductPerKgRate(target, custId);
      return {
        rowId: initialRowId ?? crypto.randomUUID(),
        productId: target?.id ?? '',
        bags: '1',
        weightKg: '',
        rateRupees: ratePaise > 0 ? String(paiseToRupeesNumber(ratePaise)) : '',
        savePreferredPrice: false,
        splitMode: false,
        bagWeights: [''],
      };
    },
    [products, getProductPerKgRate]
  );

  const [rows, setRows] = React.useState<OnionRow[]>(() => {
    if (duplicateItems.length > 0) {
      return duplicateItems.map((it, idx) => ({
        rowId: `dup-${idx}`,
        productId: it.productId,
        bags: '1',
        weightKg: it.quantity,
        rateRupees: String(paiseToRupeesNumber(it.unitPricePaise)),
        savePreferredPrice: false,
        splitMode: false,
        bagWeights: [''],
      }));
    }
    return [makeRow(initialProducts[0], preselectedCustomerId, 'row-init-0')];
  });

  const [amountReceivedRupees, setAmountReceivedRupees] = React.useState('');
  const [paymentMethod, setPaymentMethod] = React.useState<PaymentMethod>('cash');
  const [notes, setNotes] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [idempotencyKey, setIdempotencyKey] = React.useState(() => crypto.randomUUID());
  const [draftRestored, setDraftRestored] = React.useState(false);

  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [previewData, setPreviewData] = React.useState<BillImageData | null>(null);
  const [createdInvoiceId, setCreatedInvoiceId] = React.useState<string | null>(null);

  // Restore isolated onion auto-draft on mount
  React.useEffect(() => {
    if (duplicateItems.length > 0) return;
    getActiveAutoDraft(businessId, 'onion')
      .then((draft) => {
        if (!draft || draft.items.length === 0) return;
        const foundCust = initialCustomers.find((c) => c.id === draft.customerId) ?? null;
        if (foundCust) setSelectedCustomer(foundCust);
        setRows(
          draft.items.map((it, idx) => ({
            rowId: `draft-${idx}-${it.productId.slice(0, 6)}`,
            productId: it.productId,
            bags: String(it.bagCount ?? 1),
            weightKg: String(it.quantityMilli ? it.quantityMilli / 1000 : it.quantity),
            rateRupees: it.unitPricePaise > 0 ? String(paiseToRupeesNumber(it.unitPricePaise)) : '',
            savePreferredPrice: Boolean(it.savePreferredPrice),
            splitMode: Boolean(it.bagWeightsKg && it.bagWeightsKg.length > 0),
            bagWeights: it.bagWeightsKg?.length ? it.bagWeightsKg : [''],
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

  const computedRows = React.useMemo(() => {
    return rows.map((r) => {
      const prod = products.find((p) => p.id === r.productId);
      let weightMilli = 0;
      let bagCount = parseInt(r.bags || '0', 10);
      let validBagWeights: number[] | undefined;

      if (r.splitMode) {
        const summed = sumBagWeightsMilli(r.bagWeights);
        weightMilli = summed.totalWeightMilli;
        bagCount = summed.totalBags;
        validBagWeights = summed.validWeights;
      } else {
        weightMilli = parseQuantityToMilli(r.weightKg);
        if (!Number.isFinite(bagCount) || bagCount < 0) bagCount = 0;
      }

      let unitPricePaise = 0;
      try {
        unitPricePaise = r.rateRupees.trim() ? rupeesToPaise(r.rateRupees) : 0;
      } catch {
        unitPricePaise = 0;
      }

      // CRITICAL: Line Amount = Total Actual Weight (Kg) × Rate per Kg (NEVER × bags!)
      const lineTotalPaise = calculateLineTotalPaise(weightMilli, unitPricePaise);
      return {
        row: r,
        prod,
        bagCount,
        weightMilli,
        validBagWeights,
        unitPricePaise,
        lineTotalPaise,
      };
    });
  }, [rows, products]);

  const activeItems = computedRows.filter((c) => c.prod && c.weightMilli > 0);
  const totalBagsAll = activeItems.reduce((sum, c) => sum + c.bagCount, 0);
  const totalWeightMilliAll = activeItems.reduce((sum, c) => sum + c.weightMilli, 0);

  // Auto-save isolated onion draft
  React.useEffect(() => {
    if (activeItems.length === 0) return;
    const timer = setTimeout(() => {
      let receivedPaise = 0;
      try {
        receivedPaise = amountReceivedRupees.trim() ? Math.max(0, rupeesToPaise(amountReceivedRupees)) : 0;
      } catch {
        receivedPaise = 0;
      }
      saveActiveAutoDraft(businessId, 'onion', {
        idempotencyKey,
        customerId: selectedCustomer?.id ?? '',
        customerName: selectedCustomer?.name ?? '',
        customerPhone: selectedCustomer?.mobile ?? '',
        items: activeItems.map((c) => ({
          productId: c.prod!.id,
          productName: c.prod!.name,
          tamilName: c.prod!.tamil_name ?? matchCanonicalOnionProduct(c.prod!)?.tamilName ?? null,
          unit: 'Kg',
          quantity: Math.max(1, Math.round(c.weightMilli / 1000)),
          quantityMilli: c.weightMilli,
          bagCount: c.bagCount > 0 ? c.bagCount : 1,
          bagWeightsKg: c.row.splitMode ? c.row.bagWeights.filter((w) => w.trim()) : undefined,
          pricingBasis: 'per_kg',
          unitPricePaise: c.unitPricePaise,
          savePreferredPrice: c.row.savePreferredPrice,
        })),
        amountReceivedPaise: receivedPaise,
        paymentMethod,
        discountPaise: 0,
        notes,
      }).catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [activeItems, selectedCustomer, amountReceivedRupees, paymentMethod, notes, businessId, idempotencyKey]);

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
    setRows((prev) =>
      prev.map((row) => {
        if (row.weightKg.trim()) return row;
        const prod = products.find((p) => p.id === row.productId);
        const ratePaise = getProductPerKgRate(prod, customer.id);
        return {
          ...row,
          rateRupees: ratePaise > 0 ? String(paiseToRupeesNumber(ratePaise)) : '',
        };
      })
    );
  };

  const handleQuickSelectProduct = React.useCallback(
    (prod: Product) => {
      const newRow = makeRow(prod, selectedCustomer?.id);
      const isStarterEmpty = rows.length === 1 && !rows[0].weightKg.trim() && (!rows[0].splitMode || rows[0].bagWeights.every((w) => !w.trim()));
      if (isStarterEmpty) {
        setRows([newRow]);
      } else {
        setRows((prev) => [...prev, newRow]);
      }
      setTimeout(() => {
        weightRefs.current[newRow.rowId]?.focus();
        weightRefs.current[newRow.rowId]?.select();
      }, 30);
    },
    [rows, makeRow, selectedCustomer?.id]
  );

  const handleProductChange = (rowId: string, productId: string) => {
    const prod = products.find((p) => p.id === productId);
    const ratePaise = getProductPerKgRate(prod, selectedCustomer?.id);
    setRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId
          ? {
              ...r,
              productId,
              rateRupees: ratePaise > 0 ? String(paiseToRupeesNumber(ratePaise)) : '',
            }
          : r
      )
    );
  };

  const amountReceivedPaise = (() => {
    try {
      return amountReceivedRupees.trim() ? Math.max(0, rupeesToPaise(amountReceivedRupees)) : 0;
    } catch {
      return 0;
    }
  })();

  const preview = calculateInvoicePreview({
    items: activeItems.map((c) => ({
      quantity: Math.max(1, Math.round(c.weightMilli / 1000)),
      quantityMilli: c.weightMilli,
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
      toast.error('Please enter actual weight (kg) for at least one onion item.');
      return;
    }
    for (const item of activeItems) {
      if (item.bagCount <= 0) {
        toast.error(`Enter a valid number of bags (> 0) for "${item.prod?.name}".`);
        return;
      }
      if (item.unitPricePaise <= 0) {
        toast.error(`Enter a valid ₹/kg rate (> ₹0) for "${item.prod?.name}".`);
        return;
      }
    }
    if (paymentSummary.isOverpaid) {
      toast.error('Amount received cannot exceed the Grand Total. Please correct it.');
      return;
    }
    if (submitting) return;

    const billImagePayload: BillImageData = {
      businessName: businessName || SHOP_BRANDING.shopName,
      businessAddress: businessAddress || SHOP_BRANDING.shopAddress,
      businessPhone: businessPhone || SHOP_BRANDING.contactNumber,
      businessSecondaryPhone: businessSecondaryPhone || SHOP_BRANDING.secondaryContact,
      businessShopNumber: businessShopNumber || SHOP_BRANDING.shopNumber,
      businessDescription: businessDescription || SHOP_BRANDING.shopSubtitle,
      businessGpayNumber: businessGpayNumber || SHOP_BRANDING.gpayNumber,
      businessGstin,
      businessFooter,
      billNumber: 'DRAFT',
      billType: 'onion',
      issuedAt: new Date().toISOString(),
      timezone,
      customerId: selectedCustomer.id,
      customerName: selectedCustomer.name,
      customerPhone: selectedCustomer.whatsapp_number || selectedCustomer.mobile || null,
      notes: notes || null,
      items: activeItems.map((c) => {
        const canon = matchCanonicalOnionProduct(c.prod!);
        return {
          productName: canon?.displayName ?? c.prod!.name,
          tamilName: c.prod!.tamil_name || canon?.tamilName || null,
          category: c.prod!.category,
          quantity: Math.max(1, Math.round(c.weightMilli / 1000)),
          quantityMilli: c.weightMilli,
          bagCount: c.bagCount,
          bagWeightsKg: c.validBagWeights,
          pricingBasis: 'per_kg',
          unit: 'Kg',
          unitPricePaise: c.unitPricePaise,
          lineTotalPaise: c.lineTotalPaise,
        };
      }),
      subtotalPaise: preview.subtotalPaise,
      taxPaise: preview.taxPaise,
      discountPaise: 0,
      invoiceTotalPaise: preview.invoiceTotalPaise,
      previousBalancePaise: preview.previousBalancePaise,
      totalPayablePaise: preview.totalPayablePaise,
      amountReceivedPaise: preview.amountReceivedPaise,
      closingBalancePaise: preview.closingBalancePaise,
      paymentMethod: amountReceivedPaise > 0 ? paymentMethod : null,
      showBalanceSummary: true,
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
          unit: 'Kg',
          quantity: Math.max(1, Math.round(c.weightMilli / 1000)),
          quantityMilli: c.weightMilli,
          bagCount: c.bagCount,
          bagWeightsKg: c.row.splitMode ? c.row.bagWeights.filter((w) => w.trim()) : undefined,
          pricingBasis: 'per_kg',
          unitPricePaise: c.unitPricePaise,
          savePreferredPrice: c.row.savePreferredPrice,
        })),
        amountReceivedPaise,
        paymentMethod: amountReceivedPaise > 0 ? paymentMethod : null,
        discountPaise: 0,
        notes,
      });
      toast.warning('Saved offline draft. You can preview & share the ARS Garden bill PNG.');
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
            quantity: Math.max(1, Math.round(c.weightMilli / 1000)),
            quantityMilli: c.weightMilli,
            bagCount: c.bagCount,
            bagWeightsKg: c.validBagWeights,
            pricingBasis: 'per_kg',
            unit: 'Kg',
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

  const handleSaveCustomerPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    setSavingPhone(true);
    try {
      const res = await fetch(`/api/customers/${selectedCustomer.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: selectedCustomer.name,
          shopName: selectedCustomer.shop_name ?? '',
          mobile: editPhoneValue.trim(),
          whatsappNumber: editPhoneValue.trim(),
          address: selectedCustomer.address ?? '',
          notes: selectedCustomer.notes ?? '',
        }),
      });
      const data = (await res.json()) as { customer?: Customer; error?: string };
      if (!res.ok || !data.customer) {
        toast.error(data.error ?? 'Could not update phone number');
        return;
      }
      setSelectedCustomer(data.customer);
      setCustomers((prev) => prev.map((c) => (c.id === data.customer!.id ? data.customer! : c)));
      setEditPhoneOpen(false);
      toast.success('Customer phone updated!');
    } catch {
      toast.error('Network error while updating phone');
    } finally {
      setSavingPhone(false);
    }
  };

  // Optional keyboard shortcuts (F2, F4, F6, F8)
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (previewOpen || quickAddOpen || editPhoneOpen || dailyPricesOpen) return;
      if (e.key === 'F2') {
        e.preventDefault();
        if (selectedCustomer) {
          setSelectedCustomer(null);
          setShowCustomerList(true);
        }
        setTimeout(() => customerSearchRef.current?.focus(), 20);
      } else if (e.key === 'F4') {
        e.preventDefault();
        quickCardRef.current?.focus();
      } else if (e.key === 'F6') {
        e.preventDefault();
        const el = document.getElementById('payment-received-input') as HTMLInputElement | null;
        el?.focus();
        el?.select();
      } else if (e.key === 'F8') {
        e.preventDefault();
        if (!submitting) void handleSaveAndShare();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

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
              Weight-based billing: Total Actual Weight (kg) × Rate (₹/kg).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <GlassButton size="sm" variant="outline" onClick={() => setDailyPricesOpen(true)}>
            <IndianRupee className="h-4 w-4" />
            Update Daily Prices
          </GlassButton>
          {!isOnline && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-warning-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--status-warning)]">
              <WifiOff className="h-3.5 w-3.5" />
              Offline Mode
            </span>
          )}
        </div>
      </div>

      {/* Non-blocking Daily Price Confirmation Banner */}
      {needsDailyConfirmation && products.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--accent-tint)] border border-[var(--accent-primary)]/25 px-4 py-3 text-xs sm:text-sm">
          <span className="font-medium text-[var(--text-primary)]">
            Confirm today&apos;s per-kg onion rates ({todayIstKey}) before billing.
          </span>
          <div className="flex flex-wrap gap-2">
            <GlassButton size="sm" variant="outline" onClick={confirmTodayRates}>
              <CheckCircle2 className="h-3.5 w-3.5" />
              Keep Previous Rates
            </GlassButton>
            <GlassButton size="sm" onClick={() => setDailyPricesOpen(true)}>
              Update Prices
            </GlassButton>
          </div>
        </div>
      )}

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
            1. {t('bill.customer')}{' '}
            <kbd className="ml-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--glass-border)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-muted)]">
              F2
            </kbd>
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
                  {selectedCustomer.mobile ? maskPhoneNumber(selectedCustomer.mobile) : 'No phone number'}
                  {!selectedCustomer.mobile && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditPhoneValue('');
                        setEditPhoneOpen(true);
                      }}
                      className="ml-2 inline-flex items-center gap-1 font-semibold text-[var(--accent-primary)] underline cursor-pointer"
                    >
                      <Phone className="h-3 w-3" />
                      Add Phone
                    </button>
                  )}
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
              ref={customerSearchRef}
              placeholder={t('bill.searchCustomer')}
              value={customerSearch}
              onFocus={() => setShowCustomerList(true)}
              onChange={(e) => {
                setCustomerSearch(e.target.value);
                setShowCustomerList(true);
              }}
              leftIcon={<Search className="h-4 w-4" />}
            />
            {!customerSearch && !showCustomerList && customers.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {customers.slice(0, 5).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectCustomer(c)}
                    className="min-h-8 rounded-full border border-[var(--glass-border)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)] transition-colors cursor-pointer"
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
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
                        {c.mobile ? maskPhoneNumber(c.mobile) : 'Walk-in / One-time'}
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
              </div>
            )}
          </div>
        )}
      </GlassCard>

      {/* 2. Onion Varieties (EXACTLY 3: Small, Medium, Large Onion — all ₹/kg) */}
      <GlassCard variant="strong" className="p-4 sm:p-5 space-y-4 bg-[var(--bg-elevated)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold text-[var(--text-primary)]">
            2. {t('onion.itemsHeading')}{' '}
            <kbd className="ml-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--glass-border)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-muted)]">
              F4
            </kbd>
          </p>
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            Total: <strong>{totalBagsAll}</strong> bag(s) ·{' '}
            <strong>{formatQuantityFromMilli(totalWeightMilliAll)} kg</strong>
          </span>
        </div>

        {/* 3 Prominent Quick-Select Onion Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {products.map((p, i) => {
            const canon = matchCanonicalOnionProduct(p);
            const displayName = canon?.displayName ?? p.name;
            const tamil = canon?.tamilName ?? p.tamil_name ?? '';
            const pref = selectedCustomer
              ? preferredPrices.find(
                  (pp) => pp.customer_id === selectedCustomer.id && pp.product_id === p.id
                )
              : undefined;
            const safeStandard = isSuspiciousLegacySackRate(
              p.current_price_paise,
              p.unit,
              p.pricing_basis
            )
              ? 0
              : p.current_price_paise;
            const safePref =
              pref && !isSuspiciousLegacySackRate(pref.preferred_price_paise, p.unit, p.pricing_basis)
                ? pref.preferred_price_paise
                : null;
            const resolved = resolveEffectiveRate({
              customerPreferredPaise: safePref,
              standardPricePaise: safeStandard,
            });
            const isAdded = rows.some((r) => r.productId === p.id && parseQuantityToMilli(r.weightKg) > 0);
            return (
              <button
                key={p.id}
                ref={i === 0 ? quickCardRef : undefined}
                type="button"
                onClick={() => handleQuickSelectProduct(p)}
                className={`flex flex-col items-start gap-1 rounded-xl border-2 px-4 py-3.5 text-left transition-colors cursor-pointer ${
                  isAdded
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-tint)]'
                    : 'border-[var(--glass-border)] bg-[var(--bg-canvas)] hover:border-[var(--accent-primary)]/60'
                }`}
              >
                <div className="w-full flex items-center justify-between gap-2">
                  <span className="text-base font-bold text-[var(--text-primary)]">{displayName}</span>
                  {resolved.source === 'customer' && (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                      Custom
                    </span>
                  )}
                </div>
                {tamil && <span className="text-xs text-[var(--text-secondary)]">{tamil}</span>}
                <span
                  className={`mt-1 text-sm font-bold tabular-nums ${
                    resolved.source === 'unset'
                      ? 'text-[var(--status-warning)]'
                      : 'text-[var(--accent-primary)]'
                  }`}
                >
                  {resolved.source === 'unset' ? 'Set Price' : `${formatINR(resolved.ratePaise)}/kg`}
                </span>
              </button>
            );
          })}
        </div>

        {/* Editable Billing Rows */}
        <div className="space-y-3">
          {rows.map((row, idx) => {
            const comp = computedRows[idx];
            return (
              <div
                key={row.rowId}
                className="rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 p-3.5 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-4">
                    <GlassSelect
                      label={`${t('onion.variety')} #${idx + 1}`}
                      value={row.productId}
                      onChange={(e) => handleProductChange(row.rowId, e.target.value)}
                    >
                      {products.map((p) => {
                        const canon = matchCanonicalOnionProduct(p);
                        return (
                          <option key={p.id} value={p.id}>
                            {canon?.displayName ?? p.name}
                            {(canon?.tamilName ?? p.tamil_name) ? ` — ${canon?.tamilName ?? p.tamil_name}` : ''}
                          </option>
                        );
                      })}
                    </GlassSelect>
                  </div>

                  <div className="sm:col-span-2">
                    <GlassInput
                      label="Bags"
                      type="text"
                      inputMode="numeric"
                      disabled={row.splitMode}
                      placeholder="1"
                      value={row.splitMode ? String(comp.bagCount) : row.bags}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/[^0-9]/g, '');
                        setRows((prev) =>
                          prev.map((r) => (r.rowId === row.rowId ? { ...r, bags: digits } : r))
                        );
                      }}
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <GlassInput
                      ref={(el) => {
                        weightRefs.current[row.rowId] = el;
                      }}
                      label="Total Weight (kg)"
                      type="text"
                      inputMode="decimal"
                      disabled={row.splitMode}
                      placeholder="e.g. 168"
                      value={
                        row.splitMode
                          ? comp.weightMilli > 0
                            ? formatQuantityFromMilli(comp.weightMilli)
                            : ''
                          : row.weightKg
                      }
                      onChange={(e) => {
                        const cleaned = sanitizeDecimal(e.target.value);
                        setRows((prev) =>
                          prev.map((r) => (r.rowId === row.rowId ? { ...r, weightKg: cleaned } : r))
                        );
                      }}
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <GlassInput
                      label="Rate (₹/kg)"
                      type="text"
                      inputMode="decimal"
                      placeholder="e.g. 45"
                      value={row.rateRupees}
                      onChange={(e) => {
                        const cleaned = sanitizeDecimal(e.target.value);
                        setRows((prev) =>
                          prev.map((r) => (r.rowId === row.rowId ? { ...r, rateRupees: cleaned } : r))
                        );
                      }}
                    />
                  </div>
                </div>

                {/* Quick single-bag weight shortcuts + Individual Bag Weights toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!row.splitMode &&
                      QUICK_BAG_WEIGHTS_KG.map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() =>
                            setRows((prev) =>
                              prev.map((r) =>
                                r.rowId === row.rowId ? { ...r, bags: '1', weightKg: String(w) } : r
                              )
                            )
                          }
                          className="min-h-7 rounded-md border border-[var(--glass-border)] bg-[var(--bg-elevated)] px-2 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] cursor-pointer"
                        >
                          {w} kg
                        </button>
                      ))}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.rowId === row.rowId
                            ? {
                                ...r,
                                splitMode: !r.splitMode,
                                bagWeights:
                                  !r.splitMode && r.bagWeights.length === 1 && !r.bagWeights[0]
                                    ? r.weightKg
                                      ? [r.weightKg]
                                      : ['']
                                    : r.bagWeights,
                              }
                            : r
                        )
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
                  >
                    <Scale className="h-3.5 w-3.5" />
                    {row.splitMode ? 'Use Combined Weight' : 'Individual Bag Weights'}
                    {row.splitMode ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                {/* Optional Expandable Individual Bag Weights */}
                {row.splitMode && (
                  <div className="rounded-lg border border-[var(--glass-border)] bg-[var(--bg-elevated)] p-3 space-y-2.5">
                    <div className="flex flex-wrap gap-2">
                      {row.bagWeights.map((bw, bIdx) => (
                        <div key={bIdx} className="flex items-center gap-1">
                          <span className="text-[11px] font-semibold text-[var(--text-secondary)] w-11">
                            Bag {bIdx + 1}:
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="kg"
                            value={bw}
                            onChange={(e) => {
                              const cleaned = sanitizeDecimal(e.target.value);
                              setRows((prev) =>
                                prev.map((r) => {
                                  if (r.rowId !== row.rowId) return r;
                                  const next = [...r.bagWeights];
                                  next[bIdx] = cleaned;
                                  return { ...r, bagWeights: next };
                                })
                              );
                            }}
                            className="w-20 min-h-9 rounded-md border border-[var(--glass-border)] bg-[var(--bg-canvas)] px-2 text-right text-sm font-semibold text-[var(--text-primary)] tabular-nums"
                          />
                          {row.bagWeights.length > 1 && (
                            <button
                              type="button"
                              aria-label={`Remove Bag ${bIdx + 1}`}
                              onClick={() =>
                                setRows((prev) =>
                                  prev.map((r) =>
                                    r.rowId === row.rowId
                                      ? { ...r, bagWeights: r.bagWeights.filter((_, i) => i !== bIdx) }
                                      : r
                                  )
                                )
                              }
                              className="text-[var(--status-error)] px-1 cursor-pointer"
                            >
                              ×
                            </button>
                          )}
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          setRows((prev) =>
                            prev.map((r) =>
                              r.rowId === row.rowId
                                ? { ...r, bagWeights: [...r.bagWeights, ''] }
                                : r
                            )
                          )
                        }
                        className="min-h-9 rounded-md border border-dashed border-[var(--accent-primary)] px-2.5 text-xs font-semibold text-[var(--accent-primary)] cursor-pointer"
                      >
                        + Add Bag
                      </button>
                    </div>
                    <p className="text-xs font-semibold text-[var(--text-secondary)]">
                      Auto Total: <strong>{comp.bagCount}</strong> bag(s) ·{' '}
                      <strong>{formatQuantityFromMilli(comp.weightMilli)} kg</strong>
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--glass-border)]/70">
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
                    {t('bill.rememberRate')} (₹/kg)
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

      {/* Permanent Payment Details Section */}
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

      {/* Sticky Grand Total + Save & Share */}
      <div className="sticky bottom-20 lg:bottom-4 z-20">
        <GlassCard
          variant="strong"
          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-2 border-[var(--accent-primary)]/30 shadow-xl bg-[var(--bg-elevated)]"
        >
          <div className="flex flex-wrap items-baseline gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {t('bill.grandTotal')} ({totalBagsAll} bags · {formatQuantityFromMilli(totalWeightMilliAll)} kg)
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
              </span>
            </div>
          </div>

          <GlassButton
            size="lg"
            className="min-h-13 px-7 text-base font-bold w-full sm:w-auto"
            loading={submitting}
            onClick={handleSaveAndShare}
          >
            <Share2 className="h-5 w-5" />
            <span>{t('bill.saveShare')}</span>
            <kbd className="hidden sm:inline ml-1 rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-mono">
              F8
            </kbd>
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

      {/* Edit Customer Phone Dialog */}
      <GlassDialog
        open={editPhoneOpen}
        onOpenChange={setEditPhoneOpen}
        title="Add Customer Phone Number"
        description={selectedCustomer ? `Save WhatsApp number for ${selectedCustomer.name}` : undefined}
      >
        <form onSubmit={handleSaveCustomerPhone} className="space-y-4">
          <GlassInput
            label="Mobile / WhatsApp Number"
            inputMode="tel"
            required
            placeholder="10-digit mobile number"
            value={editPhoneValue}
            onChange={(e) => setEditPhoneValue(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <GlassButton type="button" variant="ghost" onClick={() => setEditPhoneOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit" loading={savingPhone}>
              Save Number
            </GlassButton>
          </div>
        </form>
      </GlassDialog>

      {/* Update Daily Onion Prices (₹/kg) Dialog */}
      <DailyPricesDialog
        open={dailyPricesOpen}
        onOpenChange={setDailyPricesOpen}
        products={products}
        lastUpdatedMap={lastUpdatedMap}
        timezone={timezone}
        onSaved={(updatedProducts) => {
          setProducts(updatedProducts);
          const nowIso = new Date().toISOString();
          setLastUpdatedMap((prev) => {
            const next = { ...prev };
            for (const p of updatedProducts) next[p.id] = nowIso;
            return next;
          });
          confirmTodayRates();
          // Update ONLY untouched rows (never overwrite manually entered rates!)
          setRows((prev) =>
            prev.map((row) => {
              if (row.weightKg.trim() !== '' || row.splitMode) return row;
              const updated = updatedProducts.find((p) => p.id === row.productId);
              if (!updated) return row;
              const ratePaise = getProductPerKgRate(updated, selectedCustomer?.id);
              return {
                ...row,
                rateRupees: ratePaise > 0 ? String(paiseToRupeesNumber(ratePaise)) : '',
              };
            })
          );
        }}
      />

      {/* Compact Bill Completion & WhatsApp Dialog */}
      <BillImagePreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        billData={previewData}
        invoiceId={createdInvoiceId}
        onCreateNew={() => {
          setPreviewOpen(false);
          void resetForm();
        }}
        onDone={() => {
          void resetForm();
        }}
      />
    </div>
  );
}
