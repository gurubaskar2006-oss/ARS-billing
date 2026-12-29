'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  FileText,
  Search,
  ShoppingBasket,
  PartyPopper,
  WifiOff,
  Trash2,
  UploadCloud,
  Image as ImageIcon,
} from 'lucide-react';
import {
  GlassButton,
  GlassCard,
  GlassInput,
  GlassSelect,
  CurrencyDisplay,
  PaymentStatus,
  DataTable,
  EmptyState,
} from '@/components/glass';
import { formatBusinessDateTime } from '@/lib/financial/date';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { useOnlineStatus } from '@/components/layout/ConnectionBadge';
import {
  deleteOfflineInvoiceDraft,
  listOfflineInvoiceDrafts,
  type OfflineInvoiceDraft,
} from '@/lib/db/offline-drafts';
import type { BillType, Invoice } from '@/types/database';

interface InvoiceWithCustomer extends Invoice {
  customers?: { name: string; shop_name: string | null; mobile: string } | null;
}

export function InvoicesClient({
  businessId,
  initialInvoices,
  timezone,
}: {
  businessId: string;
  initialInvoices: InvoiceWithCustomer[];
  timezone: string;
}) {
  const router = useRouter();
  const { t } = useLanguage();
  const isOnline = useOnlineStatus();
  const [billTypeTab, setBillTypeTab] = React.useState<'all' | BillType>('all');
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('all');
  const [dateFilter, setDateFilter] = React.useState('');
  const [offlineDrafts, setOfflineDrafts] = React.useState<OfflineInvoiceDraft[]>([]);
  const [postingDraftId, setPostingDraftId] = React.useState<string | null>(null);

  React.useEffect(() => {
    listOfflineInvoiceDrafts(businessId).then(setOfflineDrafts).catch(() => {});
  }, [businessId]);

  const onionCount = React.useMemo(
    () => initialInvoices.filter((i) => (i.bill_type ?? 'onion') === 'onion').length,
    [initialInvoices]
  );
  const functionCount = React.useMemo(
    () => initialInvoices.filter((i) => i.bill_type === 'function').length,
    [initialInvoices]
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialInvoices.filter((inv) => {
      const type: BillType = inv.bill_type === 'function' ? 'function' : 'onion';
      if (billTypeTab !== 'all' && type !== billTypeTab) return false;
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (dateFilter && !inv.issued_at.startsWith(dateFilter)) return false;
      if (!q) return true;
      return (
        inv.invoice_number.toLowerCase().includes(q) ||
        (inv.customers?.name ?? '').toLowerCase().includes(q) ||
        (inv.customer_name_snapshot ?? '').toLowerCase().includes(q) ||
        (inv.customers?.shop_name ?? '').toLowerCase().includes(q)
      );
    });
  }, [initialInvoices, billTypeTab, search, statusFilter, dateFilter]);

  const handleRemoveDraft = async (id: string) => {
    await deleteOfflineInvoiceDraft(id);
    setOfflineDrafts((prev) => prev.filter((d) => d.id !== id));
  };

  const handlePostDraftNow = async (draft: OfflineInvoiceDraft) => {
    if (!isOnline) {
      toast.error('You are offline. Reconnect to the internet to post this draft.');
      return;
    }
    if (!draft.customerId) {
      toast.error('Open this draft and select a customer before posting.');
      return;
    }
    const missingProd = draft.items.some((it) => !it.productId);
    if (missingProd) {
      toast.error('Some items need syncing with your product catalogue first. Open the draft to review.');
      return;
    }

    setPostingDraftId(draft.id);
    try {
      const res = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: draft.customerId,
          idempotencyKey: draft.idempotencyKey,
          billType: draft.billType ?? 'onion',
          weighingChargePerSackPaise:
            draft.billType === 'function' ? 0 : draft.weighingChargePerSackPaise ?? 0,
          eventType: draft.eventType ?? null,
          functionName: draft.functionName ?? '',
          functionDate: draft.functionDate ?? '',
          deliveryDate: draft.deliveryDate ?? '',
          deliveryLocation: draft.deliveryLocation ?? '',
          items: draft.items.map((it) => ({
            productId: it.productId,
            quantity: Math.max(1, Math.round((it.quantityMilli ?? it.quantity * 1000) / 1000)),
            quantityMilli: it.quantityMilli ?? Math.round(it.quantity * 1000),
            unit: it.unit,
            unitPricePaise: it.unitPricePaise,
            savePreferredPrice: Boolean(it.savePreferredPrice),
            ...(typeof it.bagCount === 'number' && it.bagCount > 0 ? { bagCount: it.bagCount } : {}),
            ...(Array.isArray(it.bagWeightsKg) && it.bagWeightsKg.length > 0
              ? { bagWeightsKg: it.bagWeightsKg }
              : {}),
            ...(it.pricingBasis ? { pricingBasis: it.pricingBasis } : {}),
          })),
          amountReceivedPaise: draft.amountReceivedPaise,
          paymentMethod: draft.amountReceivedPaise > 0 ? draft.paymentMethod ?? 'cash' : null,
          discountPaise: draft.discountPaise ?? 0,
          notes: draft.notes ?? '',
        }),
      });
      const data = (await res.json()) as { invoice_id?: string; invoice_number?: string; error?: string };
      if (!res.ok || !data.invoice_id) {
        toast.error(data.error ?? 'Could not post draft. Please open and review it.');
        return;
      }

      // Only delete draft AFTER confirmed server posting
      await deleteOfflineInvoiceDraft(draft.id);
      setOfflineDrafts((prev) => prev.filter((d) => d.id !== draft.id));
      toast.success(`Draft posted as Bill ${data.invoice_number}!`);
      router.refresh();
    } catch {
      toast.error('Network error while posting draft. Your draft remains safely saved locally.');
    } finally {
      setPostingDraftId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)]">{t('inv.title')}</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {t('inv.subtitle')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/billing/onion">
            <GlassButton size="sm">
              <ShoppingBasket className="h-4 w-4" />
              New Onion Bill
            </GlassButton>
          </Link>
          <Link href="/billing/function">
            <GlassButton size="sm" className="bg-amber-600 hover:bg-amber-700 text-white">
              <PartyPopper className="h-4 w-4" />
              New Function Order
            </GlassButton>
          </Link>
        </div>
      </div>

      {/* Clearly Distinguishable Section Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setBillTypeTab('all')}
          className={`min-h-11 px-4 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
            billTypeTab === 'all'
              ? 'bg-[var(--text-primary)] text-[var(--bg-elevated)] border-transparent'
              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--glass-border)] hover:text-[var(--text-primary)]'
          }`}
        >
          {t('inv.allBills')} ({initialInvoices.length})
        </button>
        <button
          type="button"
          onClick={() => setBillTypeTab('onion')}
          className={`min-h-11 px-4 rounded-xl text-sm font-semibold border inline-flex items-center gap-2 transition-colors cursor-pointer ${
            billTypeTab === 'onion'
              ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--glass-border)] hover:border-[var(--accent-primary)]'
          }`}
        >
          <ShoppingBasket className="h-4 w-4" />
          {t('inv.onionBills')} ({onionCount})
        </button>
        <button
          type="button"
          onClick={() => setBillTypeTab('function')}
          className={`min-h-11 px-4 rounded-xl text-sm font-semibold border inline-flex items-center gap-2 transition-colors cursor-pointer ${
            billTypeTab === 'function'
              ? 'bg-amber-600 text-white border-transparent'
              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--glass-border)] hover:border-amber-500'
          }`}
        >
          <PartyPopper className="h-4 w-4" />
          {t('inv.functionBills')} ({functionCount})
        </button>
      </div>

      {/* Offline Drafts Section (separated by module) */}
      {offlineDrafts.length > 0 && (
        <GlassCard className="p-4 border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--status-warning)]">
            <WifiOff className="h-4 w-4" />
            Saved Local Drafts ({offlineDrafts.length})
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            These drafts are stored locally on this device and have not been assigned an authoritative bill number yet.
          </p>
          <div className="space-y-2">
            {offlineDrafts.map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-elevated)]/90 p-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      d.billType === 'function'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {d.billType === 'function' ? 'Function' : 'Onion'}
                  </span>
                  <span className="font-semibold text-[var(--text-primary)]">
                    {d.customerName || 'Unassigned customer'}
                  </span>
                  <span>· {d.items.length} item(s)</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={!isOnline || postingDraftId === d.id}
                    onClick={() => void handlePostDraftNow(d)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-2.5 py-1 font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50 cursor-pointer"
                  >
                    <UploadCloud className="h-3.5 w-3.5" />
                    {postingDraftId === d.id ? 'Posting...' : 'Post Draft Now'}
                  </button>
                  <Link
                    href={d.billType === 'function' ? '/billing/function' : '/billing/onion'}
                    className="font-semibold text-[var(--accent-primary)] hover:underline"
                  >
                    Open
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleRemoveDraft(d.id)}
                    className="text-[var(--status-error)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Discard
                  </button>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      {/* Search & Filters */}
      <GlassCard className="p-3 grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-6">
          <GlassInput
            placeholder="Search by customer name or bill number..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>
        <div className="sm:col-span-3">
          <GlassInput
            type="date"
            aria-label="Filter by date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          />
        </div>
        <div className="sm:col-span-3">
          <GlassSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            <option value="posted">Posted</option>
            <option value="cancelled">Cancelled</option>
          </GlassSelect>
        </div>
      </GlassCard>

      <DataTable
        data={filtered}
        keyExtractor={(inv) => inv.id}
        onRowClick={(inv) => router.push(`/invoices/${inv.id}`)}
        emptyState={
          <EmptyState
            icon={<FileText className="h-6 w-6" />}
            title="No bills found"
            description="Create a new Onion Bill or Marriage & Function Order to get started."
            action={
              <Link href="/home">
                <GlassButton>Go to Billing Home</GlassButton>
              </Link>
            }
          />
        }
        columns={[
          {
            key: 'number',
            header: 'Bill #',
            render: (inv) => (
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[var(--text-primary)]">{inv.invoice_number}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      inv.bill_type === 'function'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                    }`}
                  >
                    {inv.bill_type === 'function' ? 'Function' : 'Onion'}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {formatBusinessDateTime(inv.issued_at, timezone)}
                </p>
              </div>
            ),
          },
          {
            key: 'customer',
            header: 'Customer',
            render: (inv) => (
              <div>
                <p className="font-medium text-[var(--text-primary)]">
                  {inv.customer_name_snapshot || inv.customers?.name || 'Customer'}
                </p>
                {inv.function_name && (
                  <p className="text-xs text-amber-700 dark:text-amber-400">{inv.function_name}</p>
                )}
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (inv) => <PaymentStatus status={inv.status} />,
          },
          {
            key: 'total',
            header: 'Bill Total',
            align: 'right',
            render: (inv) => <CurrencyDisplay paise={inv.invoice_total_paise} />,
          },
          {
            key: 'received',
            header: 'Received',
            align: 'right',
            render: (inv) => (
              <CurrencyDisplay
                paise={inv.amount_received_paise}
                className="text-[var(--status-success)]"
              />
            ),
          },
          {
            key: 'actions',
            header: '',
            align: 'right',
            render: (inv) => (
              <div onClick={(e) => e.stopPropagation()}>
                <Link href={`/invoices/${inv.id}?viewImage=1`}>
                  <GlassButton size="sm" variant="outline">
                    <ImageIcon className="h-3.5 w-3.5" />
                    Image
                  </GlassButton>
                </Link>
              </div>
            ),
          },
        ]}
        mobileCardRender={(inv) => (
          <GlassCard interactive className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[var(--text-primary)]">{inv.invoice_number}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    inv.bill_type === 'function'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {inv.bill_type === 'function' ? 'Function' : 'Onion'}
                </span>
              </div>
              <PaymentStatus status={inv.status} />
            </div>
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {inv.customer_name_snapshot || inv.customers?.name || 'Customer'}
            </p>
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] pt-1">
              <span>{formatBusinessDateTime(inv.issued_at, timezone)}</span>
              <span className="font-bold text-[var(--text-primary)]">
                <CurrencyDisplay paise={inv.invoice_total_paise} />
              </span>
            </div>
          </GlassCard>
        )}
      />
    </div>
  );
}
