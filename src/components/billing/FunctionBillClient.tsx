'use client';

import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  Search,
  UserPlus,
  Plus,
  Share2,
  ArrowLeft,
  WifiOff,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Download,
  Trash2,
} from 'lucide-react';
import {
  GlassButton,
  GlassCard,
  GlassDialog,
  GlassInput,
  GlassSelect,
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
import {
  BILLING_UNITS,
  FUNCTION_ORDER_CATALOGUE,
  getCatalogueSection,
  type CatalogueSection,
} from '@/lib/catalogue/function-catalogue';
import { BillImagePreviewDialog } from './BillImagePreviewDialog';
import { PaymentDetailsPanel, computePaymentSummary } from './PaymentDetailsPanel';
import { FunctionSheetRow } from './FunctionSheetRow';
import { useLanguage } from '@/components/providers/LanguageProvider';
import type { BillImageData } from '@/lib/billing/bill-image';
import type {
  BillLayout,
  Customer,
  CustomerProductPrice,
  FunctionEventType,
  PaymentMethod,
  Product,
} from '@/types/database';

interface SheetEntry {
  quantity: string; // Initially blank ""
  rateRupees: string;
}

interface ExtraProductRow {
  rowId: string;
  productId?: string;
  productName: string;
  tamilName: string;
  quantity: string;
  unit: string;
  rateRupees: string;
  saveToCatalogue: boolean;
}

type ViewTab = 'all' | CatalogueSection | 'selected';

const EVENT_TYPES: Array<{ value: FunctionEventType; label: string }> = [
  { value: 'marriage', label: 'Marriage Order' },
  { value: 'reception', label: 'Reception Order' },
  { value: 'catering', label: 'Catering Order' },
  { value: 'birthday', label: 'Birthday Function' },
  { value: 'religious', label: 'Religious Function' },
  { value: 'corporate', label: 'Corporate Event' },
  { value: 'other', label: 'Other Function Order' },
];

export function FunctionBillClient({
  businessId,
  businessName,
  businessAddress,
  businessPhone,
  businessGstin,
  businessFooter,
  timezone,
  initialCustomers,
  initialProducts,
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
  defaultBillLayout?: BillLayout;
  timezone: string;
  initialCustomers: Customer[];
  initialProducts: Product[];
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
  const [dbProducts, setDbProducts] = React.useState<Product[]>(initialProducts);
  const [importingCatalogue, setImportingCatalogue] = React.useState(false);

  // Customer selection
  const [customers, setCustomers] = React.useState<Customer[]>(initialCustomers);
  const [customerSearch, setCustomerSearch] = React.useState('');
  const [selectedCustomer, setSelectedCustomer] = React.useState<Customer | null>(() =>
    preselectedCustomerId
      ? initialCustomers.find((c) => c.id === preselectedCustomerId) ?? null
      : null
  );
  const [showCustomerList, setShowCustomerList] = React.useState(false);

  // Quick Add Customer Dialog
  const [quickAddOpen, setQuickAddOpen] = React.useState(false);
  const [quickCreating, setQuickCreating] = React.useState(false);
  const [quickCust, setQuickCust] = React.useState({ name: '', shopName: '', mobile: '' });

  // Collapsed Optional Function Metadata
  const [eventDetailsOpen, setEventDetailsOpen] = React.useState(false);
  const [eventType, setEventType] = React.useState<FunctionEventType | ''>('');
  const [functionName, setFunctionName] = React.useState('');
  const [functionDate, setFunctionDate] = React.useState('');
  const [deliveryDate, setDeliveryDate] = React.useState('');
  const [deliveryLocation, setDeliveryLocation] = React.useState('');

  // Permanent Payment Details (NOT collapsible, NOT optional)
  const [amountReceivedRupees, setAmountReceivedRupees] = React.useState('');
  const [paymentMethod, setPaymentMethod] = React.useState<PaymentMethod>('cash');
  const [notes, setNotes] = React.useState('');

  // Sheet View Tabs & Optional Convenience Search
  const [activeTab, setActiveTab] = React.useState<ViewTab>('all');
  const [searchQuery, setSearchQuery] = React.useState('');

  // Build authoritative 80-row sheet merged with DB products (preserves exact 1..80 order)
  const sheetProducts = React.useMemo(() => {
    const byCode = new Map<string, Product>();
    const byName = new Map<string, Product>();
    for (const p of dbProducts) {
      byCode.set(p.product_code.toUpperCase(), p);
      byName.set(p.name.trim().toLowerCase(), p);
    }

    return FUNCTION_ORDER_CATALOGUE.map((seed) => {
      const matched =
        byCode.get(seed.productCode.toUpperCase()) ??
        byName.get(seed.name.trim().toLowerCase()) ??
        null;
      return {
        key: seed.productCode,
        serialNumber: seed.serialNumber,
        productId: matched?.id ?? '',
        productCode: seed.productCode,
        name: matched?.name ?? seed.name,
        tamilName: matched?.tamil_name || seed.tamilName,
        category: matched?.category ?? seed.category,
        section: seed.section ?? getCatalogueSection(seed.serialNumber),
        unit: matched?.unit ?? seed.defaultUnit,
        aliases: seed.aliases,
        currentPricePaise: matched?.current_price_paise ?? 0,
      };
    });
  }, [dbProducts]);

  const missingInDbCount = React.useMemo(
    () => sheetProducts.filter((p) => !p.productId).length,
    [sheetProducts]
  );

  // Entries keyed by seed key (FN-001 .. FN-080). Quantity starts BLANK "".
  const [entries, setEntries] = React.useState<Record<string, SheetEntry>>(() => {
    const map: Record<string, SheetEntry> = {};
    const dupByProdId = new Map(duplicateItems.map((d) => [d.productId, d]));

    FUNCTION_ORDER_CATALOGUE.forEach((seed) => {
      const matched = initialProducts.find(
        (p) =>
          p.product_code.toUpperCase() === seed.productCode.toUpperCase() ||
          p.name.trim().toLowerCase() === seed.name.trim().toLowerCase()
      );
      const dup = matched ? dupByProdId.get(matched.id) : undefined;
      const pref =
        matched && preselectedCustomerId
          ? preferredPrices.find(
              (pp) => pp.customer_id === preselectedCustomerId && pp.product_id === matched.id
            )
          : undefined;
      const defaultRatePaise = dup
        ? dup.unitPricePaise
        : pref
          ? pref.preferred_price_paise
          : matched?.current_price_paise ?? 0;

      map[seed.productCode] = {
        quantity: dup ? dup.quantity : '',
        rateRupees: defaultRatePaise > 0 ? String(paiseToRupeesNumber(defaultRatePaise)) : '',
      };
    });
    return map;
  });

  // Extra uncatalogued products (secondary action)
  const [extraRows, setExtraRows] = React.useState<ExtraProductRow[]>([]);
  const [extraDialogOpen, setExtraDialogOpen] = React.useState(false);
  const [extraForm, setExtraForm] = React.useState({
    tamilName: '',
    productName: '',
    quantity: '',
    unit: 'Kg',
    rateRupees: '',
    saveToCatalogue: false,
  });

  const [submitting, setSubmitting] = React.useState(false);
  const [idempotencyKey, setIdempotencyKey] = React.useState(() => crypto.randomUUID());
  const [draftRestored, setDraftRestored] = React.useState(false);

  // PNG Preview Dialog
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [previewData, setPreviewData] = React.useState<BillImageData | null>(null);
  const [createdInvoiceId, setCreatedInvoiceId] = React.useState<string | null>(null);

  // Restore isolated function auto-draft on mount
  React.useEffect(() => {
    if (duplicateItems.length > 0) return;
    getActiveAutoDraft(businessId, 'function')
      .then((draft) => {
        if (!draft || draft.items.length === 0) return;
        const foundCust = initialCustomers.find((c) => c.id === draft.customerId) ?? null;
        if (foundCust) setSelectedCustomer(foundCust);

        const nextExtras: ExtraProductRow[] = [];
        setEntries((prev) => {
          const next = { ...prev };
          for (const it of draft.items) {
            const matchedRow = sheetProducts.find(
              (s) =>
                (it.productId && s.productId === it.productId) ||
                s.name.trim().toLowerCase() === it.productName.trim().toLowerCase()
            );
            if (matchedRow) {
              next[matchedRow.key] = {
                quantity: String(it.quantityMilli ? it.quantityMilli / 1000 : it.quantity),
                rateRupees: it.unitPricePaise > 0 ? String(paiseToRupeesNumber(it.unitPricePaise)) : '',
              };
            } else {
              nextExtras.push({
                rowId: crypto.randomUUID(),
                productId: it.productId || undefined,
                productName: it.productName,
                tamilName: it.tamilName ?? '',
                quantity: String(it.quantityMilli ? it.quantityMilli / 1000 : it.quantity),
                unit: it.unit || 'Kg',
                rateRupees: it.unitPricePaise > 0 ? String(paiseToRupeesNumber(it.unitPricePaise)) : '',
                saveToCatalogue: false,
              });
            }
          }
          return next;
        });
        if (nextExtras.length > 0) setExtraRows(nextExtras);

        if (draft.eventType) setEventType(draft.eventType);
        if (draft.functionName) setFunctionName(draft.functionName);
        if (draft.functionDate) setFunctionDate(draft.functionDate);
        if (draft.deliveryDate) setDeliveryDate(draft.deliveryDate);
        if (draft.deliveryLocation) setDeliveryLocation(draft.deliveryLocation);
        if (draft.notes) setNotes(draft.notes);
        if (draft.amountReceivedPaise > 0) {
          setAmountReceivedRupees(String(paiseToRupeesNumber(draft.amountReceivedPaise)));
        }
        if (draft.paymentMethod) setPaymentMethod(draft.paymentMethod);
        setDraftRestored(true);
      })
      .catch(() => {});
  }, [businessId, duplicateItems.length, initialCustomers, sheetProducts]);

  // Compute populated line items ONLY (unused rows with blank qty are never saved)
  const populatedSheetItems = React.useMemo(() => {
    return sheetProducts
      .map((p) => {
        const entry = entries[p.key] ?? { quantity: '', rateRupees: '' };
        const qtyMilli = parseQuantityToMilli(entry.quantity);
        let ratePaise = 0;
        try {
          ratePaise = entry.rateRupees.trim() ? rupeesToPaise(entry.rateRupees) : 0;
        } catch {
          ratePaise = 0;
        }
        const isPopulated = qtyMilli > 0 && ratePaise >= 0;
        const lineTotalPaise = isPopulated ? calculateLineTotalPaise(qtyMilli, ratePaise) : 0;
        return {
          ...p,
          entry,
          qtyMilli,
          ratePaise,
          lineTotalPaise,
          isPopulated: qtyMilli > 0,
        };
      });
  }, [sheetProducts, entries]);

  const activeSheetItems = React.useMemo(
    () => populatedSheetItems.filter((it) => it.isPopulated),
    [populatedSheetItems]
  );

  const computedExtraRows = React.useMemo(() => {
    return extraRows.map((r) => {
      const qtyMilli = parseQuantityToMilli(r.quantity);
      let ratePaise = 0;
      try {
        ratePaise = r.rateRupees.trim() ? rupeesToPaise(r.rateRupees) : 0;
      } catch {
        ratePaise = 0;
      }
      return {
        ...r,
        qtyMilli,
        ratePaise,
        lineTotalPaise: calculateLineTotalPaise(qtyMilli, ratePaise),
      };
    });
  }, [extraRows]);

  const activeExtraItems = computedExtraRows.filter((e) => e.qtyMilli > 0);
  const selectedCount = activeSheetItems.length + activeExtraItems.length;

  // Auto-save isolated function draft whenever values change
  React.useEffect(() => {
    if (selectedCount === 0) return;
    const timer = setTimeout(() => {
      let receivedPaise = 0;
      try {
        receivedPaise = amountReceivedRupees.trim() ? Math.max(0, rupeesToPaise(amountReceivedRupees)) : 0;
      } catch {
        receivedPaise = 0;
      }
      saveActiveAutoDraft(businessId, 'function', {
        idempotencyKey,
        customerId: selectedCustomer?.id ?? '',
        customerName: selectedCustomer?.name ?? '',
        customerPhone: selectedCustomer?.mobile ?? '',
        items: [
          ...activeSheetItems.map((it) => ({
            productId: it.productId,
            productName: it.name,
            tamilName: it.tamilName,
            unit: it.unit,
            quantity: Math.max(1, Math.round(it.qtyMilli / 1000)),
            quantityMilli: it.qtyMilli,
            unitPricePaise: it.ratePaise,
          })),
          ...activeExtraItems.map((ex) => ({
            productId: ex.productId ?? '',
            productName: ex.productName,
            tamilName: ex.tamilName,
            unit: ex.unit,
            quantity: Math.max(1, Math.round(ex.qtyMilli / 1000)),
            quantityMilli: ex.qtyMilli,
            unitPricePaise: ex.ratePaise,
          })),
        ],
        amountReceivedPaise: receivedPaise,
        paymentMethod,
        discountPaise: 0,
        notes,
        eventType: eventType || null,
        functionName,
        functionDate,
        deliveryDate,
        deliveryLocation,
      }).catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [
    selectedCount,
    activeSheetItems,
    activeExtraItems,
    selectedCustomer,
    amountReceivedRupees,
    paymentMethod,
    notes,
    eventType,
    functionName,
    functionDate,
    deliveryDate,
    deliveryLocation,
    businessId,
    idempotencyKey,
  ]);

  // Visible rows filtered by category tab & optional search (never clears entered data!)
  const visibleRows = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return populatedSheetItems.filter((item) => {
      if (activeTab === 'selected' && !item.isPopulated) return false;
      if (
        (activeTab === 'vegetables' || activeTab === 'chinese' || activeTab === 'fruits') &&
        item.section !== activeTab
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.tamilName.toLowerCase().includes(q) ||
        String(item.serialNumber) === q ||
        item.aliases.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [populatedSheetItems, activeTab, searchQuery]);

  const amountReceivedPaise = (() => {
    try {
      return amountReceivedRupees.trim() ? Math.max(0, rupeesToPaise(amountReceivedRupees)) : 0;
    } catch {
      return 0;
    }
  })();

  const preview = calculateInvoicePreview({
    items: [
      ...activeSheetItems.map((it) => ({
        quantity: Math.max(1, Math.round(it.qtyMilli / 1000)),
        quantityMilli: it.qtyMilli,
        unitPricePaise: it.ratePaise,
      })),
      ...activeExtraItems.map((ex) => ({
        quantity: Math.max(1, Math.round(ex.qtyMilli / 1000)),
        quantityMilli: ex.qtyMilli,
        unitPricePaise: ex.ratePaise,
      })),
    ],
    previousBalancePaise: selectedCustomer?.current_balance_paise ?? 0,
    taxEnabled,
    taxRateBps: defaultTaxRateBps,
    amountReceivedPaise,
  });

  const paymentSummary = computePaymentSummary(preview.invoiceTotalPaise, amountReceivedPaise);

  const handleImportCatalogue = async () => {
    setImportingCatalogue(true);
    try {
      const res = await fetch('/api/products/import-catalogue', { method: 'POST' });
      const data = (await res.json()) as { inserted?: number; error?: string };
      if (!res.ok) {
        toast.error(data.error ?? 'Could not import the 80-item catalogue');
        return;
      }
      const listRes = await fetch('/api/products');
      if (listRes.ok) {
        const listData = (await listRes.json()) as { products: Product[] };
        setDbProducts(listData.products.filter((p) => p.is_active));
      }
      toast.success(
        data.inserted
          ? `Synced ${data.inserted} products into your database catalogue.`
          : 'All 80 predefined products are already synced.'
      );
    } catch {
      toast.error('Network error while syncing catalogue');
    } finally {
      setImportingCatalogue(false);
    }
  };

  const handleSelectCustomer = (customer: Customer) => {
    setSelectedCustomer(customer);
    setShowCustomerList(false);
    setCustomerSearch('');
    // Suggest preferred prices for rows that haven't been touched yet
    setEntries((prev) => {
      const next = { ...prev };
      sheetProducts.forEach((p) => {
        if (!p.productId) return;
        const pref = preferredPrices.find(
          (pp) => pp.customer_id === customer.id && pp.product_id === p.productId
        );
        if (pref && !next[p.key]?.quantity) {
          next[p.key] = {
            ...(next[p.key] ?? { quantity: '' }),
            rateRupees: String(paiseToRupeesNumber(pref.preferred_price_paise)),
          };
        }
      });
      return next;
    });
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

  const handleAddExtraProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!extraForm.productName.trim()) {
      toast.error('Enter product English name');
      return;
    }
    if (parseQuantityToMilli(extraForm.quantity) <= 0) {
      toast.error('Enter a valid quantity');
      return;
    }
    setExtraRows((prev) => [
      ...prev,
      {
        rowId: crypto.randomUUID(),
        productName: extraForm.productName.trim(),
        tamilName: extraForm.tamilName.trim(),
        quantity: extraForm.quantity.trim(),
        unit: extraForm.unit,
        rateRupees: extraForm.rateRupees.trim() || '0',
        saveToCatalogue: extraForm.saveToCatalogue,
      },
    ]);
    setExtraForm({
      tamilName: '',
      productName: '',
      quantity: '',
      unit: 'Kg',
      rateRupees: '',
      saveToCatalogue: false,
    });
    setExtraDialogOpen(false);
  };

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

  const handleEnterAdvance = React.useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const formInputs = Array.from(
      document.querySelectorAll<HTMLInputElement>('[data-sheet-input="true"]')
    );
    const idx = formInputs.indexOf(e.currentTarget);
    if (idx >= 0 && idx < formInputs.length - 1) {
      formInputs[idx + 1].focus();
      formInputs[idx + 1].select();
    }
  }, []);

  const handleRowQuantityChange = React.useCallback((rowKey: string, value: string) => {
    setEntries((prev) => ({
      ...prev,
      [rowKey]: {
        ...(prev[rowKey] ?? { rateRupees: '' }),
        quantity: value,
      },
    }));
  }, []);

  const handleRowRateChange = React.useCallback((rowKey: string, value: string) => {
    setEntries((prev) => ({
      ...prev,
      [rowKey]: {
        ...(prev[rowKey] ?? { quantity: '' }),
        rateRupees: value,
      },
    }));
  }, []);

  const resetForm = async () => {
    await clearActiveAutoDraft(businessId, 'function');
    setSelectedCustomer(null);
    setEntries(() => {
      const next: Record<string, SheetEntry> = {};
      sheetProducts.forEach((p) => {
        next[p.key] = {
          quantity: '',
          rateRupees: p.currentPricePaise > 0 ? String(paiseToRupeesNumber(p.currentPricePaise)) : '',
        };
      });
      return next;
    });
    setExtraRows([]);
    setEventType('');
    setFunctionName('');
    setFunctionDate('');
    setDeliveryDate('');
    setDeliveryLocation('');
    setNotes('');
    setAmountReceivedRupees('');
    setPaymentMethod('cash');
    setActiveTab('all');
    setSearchQuery('');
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
    if (selectedCount === 0) {
      toast.error('Enter quantity for at least one product before saving.');
      return;
    }
    if (paymentSummary.isOverpaid) {
      toast.error('Amount received cannot exceed the Grand Total. Please correct it.');
      return;
    }
    if (submitting) return;

    const missingPurchased = activeSheetItems.filter((it) => !it.productId);
    if (isOnline && missingPurchased.length > 0) {
      toast.error(
        'Please click "Sync 80 Products" at the top once so your database can save these items.'
      );
      return;
    }

    const billImagePayload: BillImageData = {
      businessName,
      businessAddress,
      businessPhone,
      businessGstin,
      businessFooter,
      billNumber: 'DRAFT',
      billType: 'function',
      issuedAt: new Date().toISOString(),
      timezone,
      customerId: selectedCustomer.id,
      customerName: selectedCustomer.name,
      customerPhone: selectedCustomer.whatsapp_number || selectedCustomer.mobile || null,
      eventType: eventType || null,
      functionName: functionName || null,
      functionDate: functionDate || null,
      deliveryDate: deliveryDate || null,
      deliveryLocation: deliveryLocation || null,
      notes: notes || null,
      items: [
        ...activeSheetItems.map((it) => ({
          productName: it.name,
          tamilName: it.tamilName,
          category: it.category,
          quantity: Math.max(1, Math.round(it.qtyMilli / 1000)),
          quantityMilli: it.qtyMilli,
          unit: it.unit,
          unitPricePaise: it.ratePaise,
          lineTotalPaise: it.lineTotalPaise,
        })),
        ...activeExtraItems.map((ex) => ({
          productName: ex.productName,
          tamilName: ex.tamilName || null,
          quantity: Math.max(1, Math.round(ex.qtyMilli / 1000)),
          quantityMilli: ex.qtyMilli,
          unit: ex.unit,
          unitPricePaise: ex.ratePaise,
          lineTotalPaise: ex.lineTotalPaise,
        })),
      ],
      catalogueItems: sheetProducts.map((p) => ({
        serialNumber: p.serialNumber,
        productName: p.name,
        tamilName: p.tamilName,
        category: p.category,
        unit: p.unit,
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
      showBalanceSummary: true,
      layout: 'full_catalogue',
    };

    if (!isOnline) {
      await saveOfflineInvoiceDraft({
        id: crypto.randomUUID(),
        idempotencyKey,
        businessId,
        billType: 'function',
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
        customerPhone: selectedCustomer.mobile ?? '',
        items: [
          ...activeSheetItems.map((it) => ({
            productId: it.productId,
            productName: it.name,
            tamilName: it.tamilName,
            unit: it.unit,
            quantity: Math.max(1, Math.round(it.qtyMilli / 1000)),
            quantityMilli: it.qtyMilli,
            unitPricePaise: it.ratePaise,
          })),
          ...activeExtraItems.map((ex) => ({
            productId: ex.productId ?? '',
            productName: ex.productName,
            tamilName: ex.tamilName,
            unit: ex.unit,
            quantity: Math.max(1, Math.round(ex.qtyMilli / 1000)),
            quantityMilli: ex.qtyMilli,
            unitPricePaise: ex.ratePaise,
          })),
        ],
        amountReceivedPaise,
        paymentMethod: amountReceivedPaise > 0 ? paymentMethod : null,
        discountPaise: 0,
        notes,
        eventType: eventType || null,
        functionName,
        functionDate,
        deliveryDate,
        deliveryLocation,
      });
      toast.warning('Saved offline draft. You can still preview & share the traditional PNG bill.');
      setPreviewData(billImagePayload);
      setCreatedInvoiceId(null);
      setPreviewOpen(true);
      return;
    }

    setSubmitting(true);
    try {
      // Create any extra products if user added them
      const resolvedExtraItems: Array<{
        productId: string;
        quantity: number;
        quantityMilli: number;
        unit: string;
        unitPricePaise: number;
      }> = [];

      for (const ex of activeExtraItems) {
        if (ex.productId) {
          resolvedExtraItems.push({
            productId: ex.productId,
            quantity: Math.max(1, Math.round(ex.qtyMilli / 1000)),
            quantityMilli: ex.qtyMilli,
            unit: ex.unit,
            unitPricePaise: ex.ratePaise,
          });
          continue;
        }
        const prodRes = await fetch('/api/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: ex.productName,
            tamilName: ex.tamilName,
            category: 'other',
            billingModule: 'function',
            productCode: `EXT-${ex.rowId.replace(/-/g, '').slice(0, 6).toUpperCase()}`,
            unit: ex.unit,
            priceRupees: ex.rateRupees || '0',
            trackInventory: false,
            currentStock: 0,
            lowStockThreshold: 0,
          }),
        });
        const prodData = (await prodRes.json()) as { product?: Product; error?: string };
        if (!prodRes.ok || !prodData.product) {
          toast.error(prodData.error ?? `Could not add extra product "${ex.productName}"`);
          setSubmitting(false);
          return;
        }
        // Deactivate temporary item so it doesn't clutter future master catalogue unless requested
        if (!ex.saveToCatalogue) {
          await fetch('/api/products', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ productId: prodData.product.id, isActive: false }),
          });
        }
        resolvedExtraItems.push({
          productId: prodData.product.id,
          quantity: Math.max(1, Math.round(ex.qtyMilli / 1000)),
          quantityMilli: ex.qtyMilli,
          unit: ex.unit,
          unitPricePaise: ex.ratePaise,
        });
      }

      const res = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: selectedCustomer.id,
          idempotencyKey,
          billType: 'function',
          eventType: eventType || null,
          functionName: functionName || '',
          functionDate: functionDate || '',
          deliveryDate: deliveryDate || '',
          deliveryLocation: deliveryLocation || '',
          items: [
            ...activeSheetItems.map((it) => ({
              productId: it.productId,
              quantity: Math.max(1, Math.round(it.qtyMilli / 1000)),
              quantityMilli: it.qtyMilli,
              unit: it.unit,
              unitPricePaise: it.ratePaise,
            })),
            ...resolvedExtraItems,
          ],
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
        toast.error(data.error ?? 'Could not save function bill.');
        return;
      }

      await clearActiveAutoDraft(businessId, 'function');
      setCreatedInvoiceId(data.invoice_id);
      setPreviewData({
        ...billImagePayload,
        billNumber: data.invoice_number ?? 'FN-BILL',
        invoiceTotalPaise: data.invoice_total_paise ?? billImagePayload.invoiceTotalPaise,
        previousBalancePaise: data.previous_balance_paise ?? billImagePayload.previousBalancePaise,
        totalPayablePaise: data.total_payable_paise ?? billImagePayload.totalPayablePaise,
        amountReceivedPaise: data.amount_received_paise ?? billImagePayload.amountReceivedPaise,
        closingBalancePaise: data.closing_balance_paise ?? billImagePayload.closingBalancePaise,
      });
      setPreviewOpen(true);
      toast.success(`Function Bill ${data.invoice_number} saved!`);
    } catch {
      toast.error('Network error while saving bill. Your draft is safely stored.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-32">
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
              {t('func.title')}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              {t('func.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {missingInDbCount > 0 && (
            <GlassButton
              size="sm"
              className="bg-amber-600 hover:bg-amber-700 text-white"
              loading={importingCatalogue}
              onClick={handleImportCatalogue}
            >
              <Download className="h-4 w-4" />
              Sync 80 Products ({missingInDbCount} missing)
            </GlassButton>
          )}
          {!isOnline && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-warning-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--status-warning)]">
              <WifiOff className="h-3.5 w-3.5" />
              Offline
            </span>
          )}
        </div>
      </div>

      {draftRestored && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--status-warning-bg)] border border-[var(--status-warning)]/30 px-4 py-2.5 text-xs font-medium text-[var(--status-warning)]">
          <span>{t('func.draftRestored')}</span>
          <button
            type="button"
            onClick={resetForm}
            className="inline-flex items-center gap-1 font-bold underline cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t('bill.clearFresh')}
          </button>
        </div>
      )}

      {/* 1. Customer & Optional Function Details */}
      <GlassCard variant="strong" className="p-4 sm:p-5 space-y-3 bg-[var(--bg-elevated)]">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-[var(--text-primary)]">1. Customer</p>
          <GlassButton size="sm" variant="outline" onClick={() => setQuickAddOpen(true)}>
            <UserPlus className="h-4 w-4" />
            Quick Add Customer
          </GlassButton>
        </div>

        {selectedCustomer ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-amber-500/10 border border-amber-500/30 p-3">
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
          <div className="space-y-2">
            <GlassInput
              placeholder="Search customer by name or phone..."
              value={customerSearch}
              onFocus={() => setShowCustomerList(true)}
              onChange={(e) => {
                setCustomerSearch(e.target.value);
                setShowCustomerList(true);
              }}
              leftIcon={<Search className="h-4 w-4" />}
            />
            {(showCustomerList || customerSearch) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-44 overflow-y-auto pt-1">
                {filteredCustomers.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectCustomer(c)}
                    className="flex min-h-11 items-center justify-between rounded-xl border border-[var(--glass-border)] bg-[var(--bg-elevated)] px-3 py-2 text-left hover:border-amber-500 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {c.name}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] truncate">
                        {c.mobile ? formatPhoneForDisplay(c.mobile) : 'Walk-in'}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="border-t border-[var(--glass-border)] pt-2">
          <button
            type="button"
            onClick={() => setEventDetailsOpen((o) => !o)}
            className="w-full min-h-9 flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <span>Function Details (Optional — event type, date, location)</span>
            {eventDetailsOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {eventDetailsOpen && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-3">
              <GlassSelect
                label="Order / Event Type"
                value={eventType}
                onChange={(e) => setEventType(e.target.value as FunctionEventType | '')}
              >
                <option value="">Select (Optional)</option>
                {EVENT_TYPES.map((ev) => (
                  <option key={ev.value} value={ev.value}>
                    {ev.label}
                  </option>
                ))}
              </GlassSelect>
              <GlassInput
                label="Function Name"
                placeholder="e.g. Karthik Wedding"
                value={functionName}
                onChange={(e) => setFunctionName(e.target.value)}
              />
              <GlassInput
                label="Function Date"
                type="date"
                value={functionDate}
                onChange={(e) => setFunctionDate(e.target.value)}
              />
              <GlassInput
                label="Delivery Date"
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
              />
              <GlassInput
                label="Delivery Location"
                placeholder="Hall / Address"
                value={deliveryLocation}
                onChange={(e) => setDeliveryLocation(e.target.value)}
              />
            </div>
          )}
        </div>
      </GlassCard>

      {/* 2. Fast Navigation Bar for the 80-Product Preloaded Sheet */}
      <GlassCard variant="strong" className="p-3 sm:p-4 space-y-3 bg-[var(--bg-elevated)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: t('func.tabAll') },
                { id: 'vegetables', label: t('func.tabVeg') },
                { id: 'chinese', label: t('func.tabChinese') },
                { id: 'fruits', label: t('func.tabFruits') },
                { id: 'selected', label: `${t('func.tabSelected')} (${selectedCount})` },
              ] as Array<{ id: ViewTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-10 px-3.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  activeTab === tab.id
                    ? tab.id === 'selected'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-600 text-white'
                    : 'bg-[var(--bg-canvas)] border border-[var(--glass-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <GlassButton size="sm" variant="outline" onClick={() => setExtraDialogOpen(true)}>
            <Plus className="h-4 w-4" />
            {t('func.addExtra')}
          </GlassButton>
        </div>

        {/* Optional Convenience Search (never required!) */}
        <GlassInput
          placeholder={t('func.quickSearch')}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
        />
      </GlassCard>

      {/* 3. Preloaded Spreadsheet-Like 80-Product Table */}
      <GlassCard variant="strong" className="overflow-hidden bg-[var(--bg-elevated)] border border-[var(--glass-border)]">
        <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full border-collapse text-sm min-w-[680px]">
            <thead className="sticky top-0 z-10 bg-[#1B365D] text-white shadow-sm">
              <tr className="text-xs font-bold uppercase tracking-wider">
                <th className="py-3 px-2.5 text-center w-14">#</th>
                <th className="py-3 px-2.5 text-left">Tamil Name (தமிழ்)</th>
                <th className="py-3 px-2.5 text-left">English Name</th>
                <th className="py-3 px-2.5 text-center w-28">Qty</th>
                <th className="py-3 px-2.5 text-center w-32">Rate (₹)</th>
                <th className="py-3 px-3 text-right w-32">Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--glass-border)]">
              {visibleRows.map((row) => (
                <FunctionSheetRow
                  key={row.key}
                  rowKey={row.key}
                  serialNumber={row.serialNumber}
                  tamilName={row.tamilName}
                  englishName={row.name}
                  unit={row.unit}
                  quantity={row.entry.quantity}
                  rateRupees={row.entry.rateRupees}
                  lineTotalPaise={row.lineTotalPaise}
                  isPopulated={row.isPopulated}
                  onQuantityChange={handleRowQuantityChange}
                  onRateChange={handleRowRateChange}
                  onKeyDown={handleEnterAdvance}
                />
              ))}
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-[var(--text-secondary)]">
                    {activeTab === 'selected'
                      ? 'No items have quantities entered yet. Switch to "All Products (80)" to enter quantities.'
                      : 'No matching products.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {/* Extra Uncatalogued Products (only shown if added) */}
      {extraRows.length > 0 && (
        <GlassCard className="p-4 space-y-2.5 bg-[var(--bg-elevated)]">
          <p className="text-sm font-bold text-[var(--text-primary)]">
            Extra Products Added ({extraRows.length})
          </p>
          <div className="divide-y divide-[var(--glass-border)]">
            {computedExtraRows.map((ex) => (
              <div key={ex.rowId} className="py-2 flex items-center justify-between gap-3 text-sm">
                <div>
                  <span className="font-semibold text-[var(--text-primary)]">
                    {ex.tamilName ? `${ex.tamilName} — ` : ''}
                    {ex.productName}
                  </span>
                  <span className="ml-2 text-xs text-[var(--text-secondary)]">
                    {ex.quantity} {ex.unit} × ₹{ex.rateRupees}
                    {ex.saveToCatalogue && (
                      <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        Save to Catalogue
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold tabular-nums">{formatINR(ex.lineTotalPaise)}</span>
                  <button
                    type="button"
                    onClick={() => setExtraRows((prev) => prev.filter((r) => r.rowId !== ex.rowId))}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--status-error)] hover:bg-[var(--status-error-bg)] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      {/* 4. PERMANENT Payment Details Panel (NOT collapsible, NOT optional) */}
      <PaymentDetailsPanel
        grandTotalPaise={preview.invoiceTotalPaise}
        amountReceivedRupees={amountReceivedRupees}
        onAmountReceivedChange={setAmountReceivedRupees}
        paymentMethod={paymentMethod}
        onPaymentMethodChange={setPaymentMethod}
        notes={notes}
        onNotesChange={setNotes}
        accentClass="amber"
      />

      {/* Sticky Grand Total & Save & Share Bar */}
      <div className="sticky bottom-20 lg:bottom-4 z-20">
        <GlassCard
          variant="strong"
          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-2 border-amber-500/40 shadow-xl bg-[var(--bg-elevated)]"
        >
          <div className="flex flex-wrap items-baseline gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Grand Total ({selectedCount} item{selectedCount === 1 ? '' : 's'})
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-[#1B365D] dark:text-amber-400 tabular-nums">
                {formatINR(preview.invoiceTotalPaise)}
              </p>
            </div>
            <div className="text-xs font-semibold text-[var(--text-secondary)]">
              Balance:{' '}
              <span className={paymentSummary.remainingBalancePaise > 0 ? 'text-red-600 font-bold' : 'text-emerald-600 font-bold'}>
                {formatINR(paymentSummary.remainingBalancePaise)}
              </span>{' '}
              ({paymentSummary.label})
            </div>
          </div>

          <GlassButton
            size="lg"
            className="min-h-13 px-7 text-base font-bold bg-[#1B365D] hover:bg-[#152a4a] text-white w-full sm:w-auto"
            loading={submitting}
            onClick={handleSaveAndShare}
          >
            <Share2 className="h-5 w-5" />
            {t('bill.saveShare')}
          </GlassButton>
        </GlassCard>
      </div>

      {/* Add Extra Product Dialog */}
      <GlassDialog
        open={extraDialogOpen}
        onOpenChange={setExtraDialogOpen}
        title="Add Extra Product"
        description="Add a temporary item not in the 80-product sheet."
      >
        <form onSubmit={handleAddExtraProduct} className="space-y-3.5">
          <GlassInput
            label="English Name"
            required
            placeholder="e.g. Dragon Fruit"
            value={extraForm.productName}
            onChange={(e) => setExtraForm((f) => ({ ...f, productName: e.target.value }))}
          />
          <GlassInput
            label="Tamil Name (தமிழ், Optional)"
            placeholder="e.g. டிராகன் பழம்"
            value={extraForm.tamilName}
            onChange={(e) => setExtraForm((f) => ({ ...f, tamilName: e.target.value }))}
          />
          <div className="grid grid-cols-3 gap-3">
            <GlassInput
              label="Qty"
              type="number"
              inputMode="decimal"
              required
              min="0"
              step="any"
              value={extraForm.quantity}
              onChange={(e) => setExtraForm((f) => ({ ...f, quantity: e.target.value }))}
            />
            <div>
              <GlassInput
                label="Unit"
                list="function-extra-units"
                placeholder="Kg / Piece"
                value={extraForm.unit}
                onChange={(e) => setExtraForm((f) => ({ ...f, unit: e.target.value }))}
              />
              <datalist id="function-extra-units">
                {BILLING_UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
            <GlassInput
              label="Rate (₹)"
              type="number"
              inputMode="decimal"
              required
              min="0"
              step="any"
              value={extraForm.rateRupees}
              onChange={(e) => setExtraForm((f) => ({ ...f, rateRupees: e.target.value }))}
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={extraForm.saveToCatalogue}
              onChange={(e) => setExtraForm((f) => ({ ...f, saveToCatalogue: e.target.checked }))}
              className="h-4 w-4 accent-[var(--accent-primary)]"
            />
            Also save permanently to master product catalogue
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <GlassButton type="button" variant="ghost" onClick={() => setExtraDialogOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit">Add to Bill</GlassButton>
          </div>
        </form>
      </GlassDialog>

      {/* Quick Add Customer Dialog */}
      <GlassDialog
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
        title="Quick Add Customer"
        description="Phone number is optional for quick one-time function bills."
      >
        <form onSubmit={handleQuickAddCustomer} className="space-y-4">
          <GlassInput
            label="Customer Name"
            required
            placeholder="e.g. Anand Marriage Catering"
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
            label="Shop / Catering Name (Optional)"
            placeholder="Optional"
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

      {/* Traditional 2480 × 3508 PNG Preview & WhatsApp Share Dialog */}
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
