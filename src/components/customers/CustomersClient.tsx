'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Search,
  UserPlus,
  Users,
  Truck,
  Phone,
  ArrowRight,
  ArrowDownLeft,
  ArrowUpRight,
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
  EmptyState,
} from '@/components/glass';
import { formatPhoneForDisplay } from '@/lib/financial/phone';
import { formatINR } from '@/lib/financial/money';
import { computeAccountSummaryMetrics } from '@/lib/accounts/statement-math';
import type { Customer, Supplier } from '@/types/database';

type AccountTab = 'customers' | 'suppliers';
type BalanceFilter = 'all' | 'outstanding' | 'settled';
type SortMode = 'highest' | 'latest' | 'alpha';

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

export function CustomersClient({
  initialCustomers,
  initialSuppliers = [],
  suppliersAvailable = true,
}: {
  initialCustomers: Customer[];
  initialSuppliers?: Supplier[];
  suppliersAvailable?: boolean;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<AccountTab>('customers');
  const [customers, setCustomers] = React.useState<Customer[]>(initialCustomers);
  const [suppliers, setSuppliers] = React.useState<Supplier[]>(initialSuppliers);
  const [search, setSearch] = React.useState('');
  const [balanceFilter, setBalanceFilter] = React.useState<BalanceFilter>('all');
  const [sortMode, setSortMode] = React.useState<SortMode>('highest');

  // Add Customer modal
  const [addCustOpen, setAddCustOpen] = React.useState(false);
  const [creatingCust, setCreatingCust] = React.useState(false);
  const [dupWarning, setDupWarning] = React.useState<string | null>(null);
  const [custForm, setCustForm] = React.useState({
    name: '',
    shopName: '',
    mobile: '',
    whatsappNumber: '',
    address: '',
    notes: '',
    openingBalanceRupees: '',
    openingBalanceType: 'outstanding' as 'outstanding' | 'advance',
  });

  // Add Supplier modal
  const [addSupOpen, setAddSupOpen] = React.useState(false);
  const [creatingSup, setCreatingSup] = React.useState(false);
  const [supForm, setSupForm] = React.useState({
    name: '',
    businessName: '',
    mobile: '',
    whatsappNumber: '',
    address: '',
    notes: '',
    openingBalanceRupees: '',
    openingBalanceType: 'payable' as 'payable' | 'advance',
    openingBalanceDate: getTodayIsoDate(),
  });

  const summary = React.useMemo(
    () => computeAccountSummaryMetrics(customers, suppliers),
    [customers, suppliers]
  );

  const filteredCustomers = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = customers.filter((c) => {
      if (balanceFilter === 'outstanding' && c.current_balance_paise <= 0) return false;
      if (balanceFilter === 'settled' && c.current_balance_paise !== 0) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        (c.shop_name ?? '').toLowerCase().includes(q) ||
        c.customer_code.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortMode === 'highest') return b.current_balance_paise - a.current_balance_paise;
      if (sortMode === 'latest') return b.updated_at.localeCompare(a.updated_at);
      return a.name.localeCompare(b.name);
    });
  }, [customers, search, balanceFilter, sortMode]);

  const filteredSuppliers = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = suppliers.filter((s) => {
      if (balanceFilter === 'outstanding' && s.current_balance_paise <= 0) return false;
      if (balanceFilter === 'settled' && s.current_balance_paise !== 0) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.mobile.toLowerCase().includes(q) ||
        (s.business_name ?? '').toLowerCase().includes(q) ||
        s.supplier_code.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortMode === 'highest') return b.current_balance_paise - a.current_balance_paise;
      if (sortMode === 'latest') return b.updated_at.localeCompare(a.updated_at);
      return a.name.localeCompare(b.name);
    });
  }, [suppliers, search, balanceFilter, sortMode]);

  const handleCreateCustomer = async (forceConfirm = false) => {
    setCreatingCust(true);
    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...custForm, forceConfirm }),
      });
      const data = (await res.json()) as {
        customer?: Customer;
        duplicateWarning?: boolean;
        error?: string;
      };
      if (res.status === 409 && data.duplicateWarning) {
        setDupWarning(data.error ?? 'Duplicate mobile number detected.');
        return;
      }
      if (!res.ok || !data.customer) {
        toast.error(data.error ?? 'Failed to add customer');
        return;
      }
      toast.success(`Added ${data.customer.name}`);
      setCustomers((prev) => [...prev, data.customer!]);
      setAddCustOpen(false);
      setDupWarning(null);
      setCustForm({
        name: '',
        shopName: '',
        mobile: '',
        whatsappNumber: '',
        address: '',
        notes: '',
        openingBalanceRupees: '',
        openingBalanceType: 'outstanding',
      });
    } catch {
      toast.error('Network error');
    } finally {
      setCreatingCust(false);
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingSup(true);
    try {
      const res = await fetch('/api/suppliers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(supForm),
      });
      const data = (await res.json()) as { supplier?: Supplier; error?: string };
      if (!res.ok || !data.supplier) {
        toast.error(data.error ?? 'Failed to add supplier');
        return;
      }
      toast.success(`Added supplier ${data.supplier.name}`);
      setSuppliers((prev) => [...prev, data.supplier!]);
      setAddSupOpen(false);
      setSupForm({
        name: '',
        businessName: '',
        mobile: '',
        whatsappNumber: '',
        address: '',
        notes: '',
        openingBalanceRupees: '',
        openingBalanceType: 'payable',
        openingBalanceDate: getTodayIsoDate(),
      });
    } catch {
      toast.error('Network error');
    } finally {
      setCreatingSup(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
            Customers &amp; Suppliers
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Simple account book to track money to receive and money to pay.
          </p>
        </div>
        {activeTab === 'customers' ? (
          <GlassButton onClick={() => setAddCustOpen(true)}>
            <UserPlus className="h-4 w-4" />
            Add Customer
          </GlassButton>
        ) : (
          <GlassButton
            onClick={() => setAddSupOpen(true)}
            disabled={!suppliersAvailable}
            className="bg-[#7A1E24] hover:bg-[#5E151A] text-white"
          >
            <Truck className="h-4 w-4" />
            Add Supplier
          </GlassButton>
        )}
      </div>

      {/* Khatabook-Inspired Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        <GlassCard variant="strong" className="p-4 sm:p-5 border border-emerald-500/30">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                Money to Receive
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                {formatINR(summary.moneyToReceivePaise)}
              </p>
              {summary.customerAdvancePaise > 0 && (
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Customer advances held: {formatINR(summary.customerAdvancePaise)}
                </p>
              )}
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
              <ArrowDownLeft className="h-6 w-6" />
            </div>
          </div>
        </GlassCard>

        <GlassCard variant="strong" className="p-4 sm:p-5 border border-red-500/30">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-red-700 dark:text-red-400">
                Money to Pay
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-red-700 dark:text-red-400 tabular-nums mt-1">
                {formatINR(summary.moneyToPayPaise)}
              </p>
              {summary.supplierAdvancePaise > 0 && (
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Supplier advances paid: {formatINR(summary.supplierAdvancePaise)}
                </p>
              )}
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-500/15 text-red-700 dark:text-red-400">
              <ArrowUpRight className="h-6 w-6" />
            </div>
          </div>
        </GlassCard>
      </div>

      {/* Two Prominent Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('customers')}
          className={`min-h-11 px-5 rounded-xl text-sm font-bold border inline-flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'customers'
              ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--glass-border)] hover:border-[var(--accent-primary)]'
          }`}
        >
          <Users className="h-4 w-4" />
          Customers ({customers.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('suppliers')}
          className={`min-h-11 px-5 rounded-xl text-sm font-bold border inline-flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'suppliers'
              ? 'bg-[#7A1E24] text-white border-transparent'
              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--glass-border)] hover:border-[#7A1E24]'
          }`}
        >
          <Truck className="h-4 w-4" />
          Suppliers ({suppliers.length})
        </button>
      </div>

      {/* Search, Filters & Sort */}
      <GlassCard className="p-3 grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-6">
          <GlassInput
            placeholder={
              activeTab === 'customers'
                ? 'Search customer by name, mobile, or shop...'
                : 'Search supplier by name, mobile, or business...'
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>
        <div className="sm:col-span-3">
          <GlassSelect
            aria-label="Filter by balance status"
            value={balanceFilter}
            onChange={(e) => setBalanceFilter(e.target.value as BalanceFilter)}
          >
            <option value="all">All Accounts</option>
            <option value="outstanding">Outstanding Only</option>
            <option value="settled">Settled (₹0)</option>
          </GlassSelect>
        </div>
        <div className="sm:col-span-3">
          <GlassSelect
            aria-label="Sort accounts"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
          >
            <option value="highest">Highest Outstanding</option>
            <option value="latest">Latest Activity</option>
            <option value="alpha">Alphabetical (A–Z)</option>
          </GlassSelect>
        </div>
      </GlassCard>

      {/* Customer List */}
      {activeTab === 'customers' && (
        <div className="space-y-2.5">
          {filteredCustomers.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title="No customers found"
              description="Add your wholesale buyers to track pending payments and create bills."
              action={
                <GlassButton onClick={() => setAddCustOpen(true)}>
                  <UserPlus className="h-4 w-4" />
                  Add Customer
                </GlassButton>
              }
            />
          ) : (
            filteredCustomers.map((c) => (
              <GlassCard
                key={c.id}
                interactive
                onClick={() => router.push(`/customers/${c.id}`)}
                className="p-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <CustomerAvatar name={c.name} />
                  <div className="min-w-0">
                    <p className="font-bold text-[var(--text-primary)] truncate">{c.name}</p>
                    <p className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5 truncate">
                      <Phone className="h-3 w-3 shrink-0" />
                      {c.mobile ? formatPhoneForDisplay(c.mobile) : 'No phone'}
                      {c.shop_name ? ` · ${c.shop_name}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <CurrencyDisplay paise={c.current_balance_paise} classify className="text-base font-extrabold" />
                    <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                      {c.current_balance_paise > 0
                        ? 'To Receive'
                        : c.current_balance_paise < 0
                          ? 'Advance Credit'
                          : 'Settled'}
                    </p>
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>
                    <Link href={`/billing/onion?customerId=${c.id}`}>
                      <GlassButton size="sm" variant="outline">
                        Bill
                        <ArrowRight className="h-3.5 w-3.5" />
                      </GlassButton>
                    </Link>
                  </div>
                </div>
              </GlassCard>
            ))
          )}
        </div>
      )}

      {/* Supplier List */}
      {activeTab === 'suppliers' && (
        <div className="space-y-2.5">
          {!suppliersAvailable ? (
            <GlassCard className="p-5 border border-amber-500/40 bg-amber-500/10 text-sm text-amber-800 dark:text-amber-300">
              Supplier account tables are not yet created in Supabase. Run migration{' '}
              <code className="font-mono font-bold">0011_function_stock_fix_and_suppliers.sql</code>{' '}
              in your Supabase SQL Editor and refresh this page.
            </GlassCard>
          ) : filteredSuppliers.length === 0 ? (
            <EmptyState
              icon={<Truck className="h-6 w-6" />}
              title="No suppliers found"
              description="Add your onion and vegetable suppliers to track lots, purchases, and pending payables."
              action={
                <GlassButton
                  onClick={() => setAddSupOpen(true)}
                  className="bg-[#7A1E24] hover:bg-[#5E151A] text-white"
                >
                  <Truck className="h-4 w-4" />
                  Add Supplier
                </GlassButton>
              }
            />
          ) : (
            filteredSuppliers.map((s) => (
              <GlassCard
                key={s.id}
                interactive
                onClick={() => router.push(`/suppliers/${s.id}`)}
                className="p-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#7A1E24]/15 text-[#7A1E24] dark:text-rose-400 font-bold">
                    <Truck className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-[var(--text-primary)] truncate">{s.name}</p>
                    <p className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5 truncate">
                      <Phone className="h-3 w-3 shrink-0" />
                      {s.mobile ? formatPhoneForDisplay(s.mobile) : 'No phone'}
                      {s.business_name ? ` · ${s.business_name}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <p
                      className={`text-base font-extrabold tabular-nums ${
                        s.current_balance_paise > 0
                          ? 'text-red-700 dark:text-red-400'
                          : s.current_balance_paise < 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {formatINR(Math.abs(s.current_balance_paise))}
                    </p>
                    <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                      {s.current_balance_paise > 0
                        ? 'To Pay'
                        : s.current_balance_paise < 0
                          ? 'Advance Paid'
                          : 'Settled'}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[var(--text-muted)]" />
                </div>
              </GlassCard>
            ))
          )}
        </div>
      )}

      {/* Add Customer Dialog */}
      <GlassDialog
        open={addCustOpen}
        onOpenChange={(open) => {
          setAddCustOpen(open);
          if (!open) setDupWarning(null);
        }}
        title="Add New Customer"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreateCustomer(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <GlassInput
              label="Customer Name"
              required
              placeholder="e.g. Ramesh"
              value={custForm.name}
              onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
            />
            <GlassInput
              label="Shop / Company Name (Optional)"
              placeholder="e.g. Ramesh Vegetables"
              value={custForm.shopName}
              onChange={(e) => setCustForm({ ...custForm, shopName: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <GlassInput
              label="Mobile Number"
              type="tel"
              placeholder="9876543210"
              value={custForm.mobile}
              onChange={(e) => setCustForm({ ...custForm, mobile: e.target.value })}
            />
            <GlassInput
              label="WhatsApp Number (Optional)"
              type="tel"
              placeholder="Defaults to mobile"
              value={custForm.whatsappNumber}
              onChange={(e) => setCustForm({ ...custForm, whatsappNumber: e.target.value })}
            />
          </div>
          <GlassInput
            label="Address (Optional)"
            value={custForm.address}
            onChange={(e) => setCustForm({ ...custForm, address: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <GlassInput
              label="Opening Balance (₹)"
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={custForm.openingBalanceRupees}
              onChange={(e) =>
                setCustForm({ ...custForm, openingBalanceRupees: sanitizeDecimal(e.target.value) })
              }
            />
            <GlassSelect
              label="Balance Type"
              value={custForm.openingBalanceType}
              onChange={(e) =>
                setCustForm({
                  ...custForm,
                  openingBalanceType: e.target.value as 'outstanding' | 'advance',
                })
              }
            >
              <option value="outstanding">Money to Receive</option>
              <option value="advance">Advance Credit</option>
            </GlassSelect>
          </div>
          <GlassTextarea
            label="Notes (Optional)"
            value={custForm.notes}
            onChange={(e) => setCustForm({ ...custForm, notes: e.target.value })}
          />

          {dupWarning && (
            <div className="rounded-xl bg-[var(--status-warning-bg)] p-3 text-xs text-[var(--status-warning)] space-y-2">
              <p className="font-medium">{dupWarning}</p>
              <GlassButton
                type="button"
                size="sm"
                variant="outline"
                loading={creatingCust}
                onClick={() => void handleCreateCustomer(true)}
              >
                Create Separate Account Anyway
              </GlassButton>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <GlassButton type="button" variant="outline" onClick={() => setAddCustOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit" loading={creatingCust}>
              Save Customer
            </GlassButton>
          </div>
        </form>
      </GlassDialog>

      {/* Add Supplier Dialog */}
      <GlassDialog open={addSupOpen} onOpenChange={setAddSupOpen} title="Add New Supplier">
        <form onSubmit={handleCreateSupplier} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <GlassInput
              label="Supplier Name"
              required
              placeholder="e.g. Nasik Onion Traders"
              value={supForm.name}
              onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
            />
            <GlassInput
              label="Business / Company Name (Optional)"
              value={supForm.businessName}
              onChange={(e) => setSupForm({ ...supForm, businessName: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <GlassInput
              label="Mobile Number"
              type="tel"
              placeholder="9876543210"
              value={supForm.mobile}
              onChange={(e) => setSupForm({ ...supForm, mobile: e.target.value })}
            />
            <GlassInput
              label="WhatsApp Number (Optional)"
              type="tel"
              placeholder="Defaults to mobile"
              value={supForm.whatsappNumber}
              onChange={(e) => setSupForm({ ...supForm, whatsappNumber: e.target.value })}
            />
          </div>
          <GlassInput
            label="Address (Optional)"
            value={supForm.address}
            onChange={(e) => setSupForm({ ...supForm, address: e.target.value })}
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <GlassInput
              label="Opening Balance (₹)"
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={supForm.openingBalanceRupees}
              onChange={(e) =>
                setSupForm({ ...supForm, openingBalanceRupees: sanitizeDecimal(e.target.value) })
              }
            />
            <GlassSelect
              label="Balance Type"
              value={supForm.openingBalanceType}
              onChange={(e) =>
                setSupForm({
                  ...supForm,
                  openingBalanceType: e.target.value as 'payable' | 'advance',
                })
              }
            >
              <option value="payable">Money to Pay</option>
              <option value="advance">Advance Paid</option>
            </GlassSelect>
            <GlassInput
              label="Opening Date"
              type="date"
              value={supForm.openingBalanceDate}
              onChange={(e) => setSupForm({ ...supForm, openingBalanceDate: e.target.value })}
            />
          </div>
          <GlassTextarea
            label="Notes (Optional)"
            value={supForm.notes}
            onChange={(e) => setSupForm({ ...supForm, notes: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <GlassButton type="button" variant="outline" onClick={() => setAddSupOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton
              type="submit"
              loading={creatingSup}
              className="bg-[#7A1E24] hover:bg-[#5E151A] text-white"
            >
              Save Supplier
            </GlassButton>
          </div>
        </form>
      </GlassDialog>
    </div>
  );
}
