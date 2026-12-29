'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Download,
  Share2,
  XCircle,
  ArrowLeft,
  Image as ImageIcon,
  Copy,
} from 'lucide-react';
import {
  GlassButton,
  GlassCard,
  GlassTextarea,
  ConfirmationDialog,
  CurrencyDisplay,
  PaymentStatus,
} from '@/components/glass';
import { formatBusinessDateTime } from '@/lib/financial/date';
import { formatPhoneForDisplay } from '@/lib/financial/phone';
import { formatQuantityFromMilli } from '@/lib/financial/money';
import { BillImagePreviewDialog } from '@/components/billing/BillImagePreviewDialog';
import type { BillImageData } from '@/lib/billing/bill-image';
import type { Customer, Invoice, InvoiceItem, ProductCategory } from '@/types/database';

export function InvoiceDetailClient({
  businessName,
  businessAddress,
  businessPhone,
  businessSecondaryPhone,
  businessShopNumber,
  businessDescription,
  businessGpayNumber,
  businessGstin,
  businessFooter,
  invoice: initialInvoice,
  customer,
  items,
  catalogueItems = [],
  timezone,
  autoOpenImage = false,
}: {
  businessName: string;
  businessAddress?: string | null;
  businessPhone?: string | null;
  businessSecondaryPhone?: string | null;
  businessShopNumber?: string | null;
  businessDescription?: string | null;
  businessGpayNumber?: string | null;
  businessGstin?: string | null;
  businessFooter?: string | null;
  invoice: Invoice;
  customer: Customer;
  items: InvoiceItem[];
  catalogueItems?: Array<{
    productName: string;
    tamilName?: string | null;
    category: ProductCategory;
    unit: string;
  }>;
  timezone: string;
  autoOpenImage?: boolean;
}) {
  const router = useRouter();
  const [invoice, setInvoice] = React.useState(initialInvoice);
  const [imageOpen, setImageOpen] = React.useState(autoOpenImage);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const [cancelling, setCancelling] = React.useState(false);

  const billType = invoice.bill_type === 'function' ? 'function' : 'onion';

  const billImageData: BillImageData = React.useMemo(
    () => ({
      businessName: invoice.business_name_snapshot || businessName,
      businessAddress: invoice.business_address_snapshot || businessAddress,
      businessPhone: invoice.business_phone_snapshot || businessPhone,
      businessSecondaryPhone,
      businessShopNumber,
      businessDescription,
      businessGpayNumber,
      businessGstin: invoice.business_gstin_snapshot || businessGstin,
      businessFooter,
      billNumber: invoice.invoice_number,
      billType,
      templateVersion: invoice.template_version ?? null,
      totalSacks: invoice.total_sacks ?? 0,
      weighingChargePerSackPaise: invoice.weighing_charge_per_sack_paise ?? 0,
      totalWeighingChargePaise: invoice.total_weighing_charge_paise ?? 0,
      issuedAt: invoice.issued_at,
      timezone,
      customerId: customer.id,
      customerName: invoice.customer_name_snapshot || customer.name,
      customerPhone: invoice.customer_phone_snapshot || customer.whatsapp_number || customer.mobile || null,
      eventType: invoice.event_type ?? null,
      functionName: invoice.function_name ?? null,
      functionDate: invoice.function_date ?? null,
      deliveryDate: invoice.delivery_date ?? null,
      deliveryLocation: invoice.delivery_location ?? null,
      notes: invoice.notes ?? null,
      items: items.map((it) => ({
        productName: it.product_name,
        tamilName: it.tamil_name ?? null,
        quantity: it.quantity,
        quantityMilli: it.quantity_milli ?? null,
        unit: it.unit,
        unitPricePaise: it.unit_price_paise,
        lineTotalPaise: it.line_total_paise,
        bagCount: it.bag_count ?? null,
        bagWeightsKg: it.bag_weights_kg ?? null,
        pricingBasis: it.pricing_basis === 'per_kg' ? 'per_kg' : 'per_unit',
      })),
      catalogueItems: billType === 'function' ? catalogueItems : undefined,
      subtotalPaise: invoice.subtotal_paise,
      taxPaise: invoice.tax_paise,
      discountPaise: invoice.discount_paise,
      invoiceTotalPaise: invoice.invoice_total_paise,
      previousBalancePaise: invoice.previous_balance_paise,
      totalPayablePaise: invoice.total_payable_paise,
      amountReceivedPaise: invoice.amount_received_paise,
      closingBalancePaise: invoice.closing_balance_paise,
      paymentMethod: invoice.payment_method,
      showBalanceSummary: true,
      layout: billType === 'function' ? 'full_catalogue' : 'compact',
    }),
    [
      businessName,
      businessAddress,
      businessPhone,
      businessSecondaryPhone,
      businessShopNumber,
      businessDescription,
      businessGpayNumber,
      businessGstin,
      businessFooter,
      invoice,
      billType,
      timezone,
      customer,
      items,
      catalogueItems,
    ]
  );

  const handleCancelInvoice = async () => {
    if (reason.trim().length < 3) {
      toast.error('Please enter a cancellation reason');
      return;
    }
    setCancelling(true);
    try {
      const res = await fetch(`/api/invoices/${invoice.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? 'Unable to cancel bill');
        return;
      }
      toast.success('Bill cancelled. Ledger and stock have been reversed.');
      setInvoice((prev) => ({
        ...prev,
        status: 'cancelled',
        cancellation_reason: reason,
        cancelled_at: new Date().toISOString(),
      }));
      setCancelOpen(false);
      router.refresh();
    } catch {
      toast.error('Network error');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/invoices"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent-primary)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Old Bills
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <GlassButton onClick={() => setImageOpen(true)}>
            <ImageIcon className="h-4 w-4" />
            View / Share PNG Image
          </GlassButton>
          <Link
            href={
              billType === 'function'
                ? `/billing/function?duplicate=${invoice.id}`
                : `/billing/onion?duplicate=${invoice.id}`
            }
          >
            <GlassButton variant="outline">
              <Copy className="h-4 w-4" />
              Duplicate Bill
            </GlassButton>
          </Link>
          <a href={`/api/pdf/invoice/${invoice.id}`} target="_blank" rel="noreferrer">
            <GlassButton variant="ghost" size="sm">
              <Download className="h-4 w-4" />
              Optional PDF
            </GlassButton>
          </a>
          {invoice.status === 'posted' && (
            <GlassButton variant="danger" size="sm" onClick={() => setCancelOpen(true)}>
              <XCircle className="h-4 w-4" />
              Cancel
            </GlassButton>
          )}
        </div>
      </div>

      <GlassCard variant="strong" className="p-5 sm:p-6 space-y-5 bg-[var(--bg-elevated)]">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[var(--glass-border)] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-2xl font-bold text-[var(--text-primary)]">{invoice.invoice_number}</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                  billType === 'function'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {billType === 'function' ? 'Function Order' : 'Onion Bill'}
              </span>
              <PaymentStatus status={invoice.status} />
            </div>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              Issued {formatBusinessDateTime(invoice.issued_at, timezone)}
            </p>
          </div>
          <Link href={`/customers/${customer.id}`} className="text-left sm:text-right hover:underline">
            <p className="font-semibold text-[var(--text-primary)]">
              {invoice.customer_name_snapshot || customer.name}
            </p>
            {customer.shop_name && <p className="text-xs text-[var(--text-secondary)]">{customer.shop_name}</p>}
            {(invoice.customer_phone_snapshot || customer.mobile) && (
              <p className="text-xs text-[var(--text-secondary)]">
                {formatPhoneForDisplay(invoice.customer_phone_snapshot || customer.mobile)}
              </p>
            )}
          </Link>
        </div>

        {/* Optional Function Order Details */}
        {billType === 'function' &&
          (invoice.event_type ||
            invoice.function_name ||
            invoice.function_date ||
            invoice.delivery_date ||
            invoice.delivery_location) && (
            <div className="rounded-xl bg-amber-500/8 border border-amber-500/25 p-3.5 text-xs sm:text-sm grid grid-cols-1 sm:grid-cols-2 gap-2">
              {invoice.event_type && (
                <p>
                  <strong className="text-[var(--text-secondary)]">Event Type:</strong>{' '}
                  <span className="capitalize">{invoice.event_type}</span>
                </p>
              )}
              {invoice.function_name && (
                <p>
                  <strong className="text-[var(--text-secondary)]">Function:</strong>{' '}
                  {invoice.function_name}
                </p>
              )}
              {invoice.function_date && (
                <p>
                  <strong className="text-[var(--text-secondary)]">Function Date:</strong>{' '}
                  {invoice.function_date}
                </p>
              )}
              {invoice.delivery_date && (
                <p>
                  <strong className="text-[var(--text-secondary)]">Delivery Date:</strong>{' '}
                  {invoice.delivery_date}
                </p>
              )}
              {invoice.delivery_location && (
                <p className="sm:col-span-2">
                  <strong className="text-[var(--text-secondary)]">Location:</strong>{' '}
                  {invoice.delivery_location}
                </p>
              )}
            </div>
          )}

        {invoice.status === 'cancelled' && (
          <div className="rounded-[var(--radius-control)] bg-[var(--status-error-bg)] p-3.5 text-sm text-[var(--status-error)]">
            <strong>Cancelled:</strong> {invoice.cancellation_reason}
          </div>
        )}

        {/* Line Items (Bilingual Snapshot) */}
        <div className="divide-y divide-[var(--glass-border)]">
          {items.map((item) => {
            const qtyDisplay = item.quantity_milli
              ? formatQuantityFromMilli(item.quantity_milli)
              : String(item.quantity);
            return (
              <div key={item.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                <div>
                  {item.tamil_name && (
                    <p className="font-semibold text-[var(--text-primary)]">{item.tamil_name}</p>
                  )}
                  <p
                    className={
                      item.tamil_name
                        ? 'text-xs text-[var(--text-secondary)]'
                        : 'font-semibold text-[var(--text-primary)]'
                    }
                  >
                    {item.product_name}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {item.pricing_basis === 'per_kg'
                      ? `${item.bag_count ? `${item.bag_count} bag(s) · ` : ''}${qtyDisplay} kg × `
                      : `${qtyDisplay} ${item.unit} × `}
                    <CurrencyDisplay paise={item.unit_price_paise} />
                    {item.pricing_basis === 'per_kg' ? '/kg' : ''}
                  </p>
                  {item.bag_weights_kg && item.bag_weights_kg.length > 0 && (
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Bags: {item.bag_weights_kg.map((w) => `${w}kg`).join(' + ')}
                    </p>
                  )}
                </div>
                <CurrencyDisplay paise={item.line_total_paise} className="text-base font-bold" />
              </div>
            );
          })}
        </div>

        {/* Financial Snapshot */}
        <div className="rounded-[var(--radius-control)] bg-[var(--bg-canvas)] border border-[var(--glass-border)] p-4 space-y-2 text-sm">
          {(invoice.total_weighing_charge_paise ?? 0) > 0 && (
            <>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Onion Purchase</span>
                <CurrencyDisplay paise={invoice.subtotal_paise} />
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">
                  {(invoice.weighing_charge_per_sack_paise ?? 0) > 0 &&
                  invoice.template_version !== 'v5-ars-garden-flat-weighing-en' &&
                  invoice.total_sacks
                    ? `Weighing Charges (${invoice.total_sacks} sacks × ₹${(invoice.weighing_charge_per_sack_paise ?? 0) / 100})`
                    : 'Weighing Charge'}
                </span>
                <CurrencyDisplay paise={invoice.total_weighing_charge_paise ?? 0} />
              </div>
            </>
          )}
          <div className="flex justify-between font-bold text-base">
            <span>Bill Total</span>
            <CurrencyDisplay paise={invoice.invoice_total_paise} />
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--text-secondary)]">Previous Balance (at time of bill)</span>
            <CurrencyDisplay paise={invoice.previous_balance_paise} classify />
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--text-secondary)]">
              Payment Received {invoice.payment_method ? `(${invoice.payment_method.toUpperCase()})` : ''}
            </span>
            <CurrencyDisplay paise={invoice.amount_received_paise} className="text-[var(--status-success)]" />
          </div>
          <div className="flex justify-between font-bold border-t border-[var(--glass-border)] pt-2">
            <span>Closing Balance Snapshot</span>
            <CurrencyDisplay paise={invoice.closing_balance_paise} classify />
          </div>
        </div>

        <div className="flex justify-end">
          <GlassButton size="lg" onClick={() => setImageOpen(true)}>
            <Share2 className="h-4 w-4" />
            Share Bill Image on WhatsApp
          </GlassButton>
        </div>
      </GlassCard>

      <BillImagePreviewDialog
        open={imageOpen}
        onOpenChange={setImageOpen}
        billData={billImageData}
        invoiceId={invoice.id}
      />

      <ConfirmationDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title={`Cancel ${invoice.invoice_number}?`}
        description="This will append financial reversal entries to the customer ledger and restore deducted stock. The bill remains in audit history."
        confirmLabel="Confirm Cancellation"
        variant="danger"
        loading={cancelling}
        onConfirm={handleCancelInvoice}
      >
        <GlassTextarea
          label="Cancellation Reason (Required)"
          required
          placeholder="e.g. Wrong quantity entered, replacing with new bill"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </ConfirmationDialog>
    </div>
  );
}
