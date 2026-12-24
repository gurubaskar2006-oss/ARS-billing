'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Search, UserPlus, Users, Phone, ArrowRight } from 'lucide-react';
import {
  GlassButton,
  GlassCard,
  GlassDialog,
  GlassInput,
  GlassSelect,
  GlassTextarea,
  CurrencyDisplay,
  CustomerAvatar,
  DataTable,
  EmptyState,
} from '@/components/glass';
import { formatPhoneForDisplay } from '@/lib/financial/phone';
import type { Customer } from '@/types/database';

export function CustomersClient({ initialCustomers }: { initialCustomers: Customer[] }) {
  const router = useRouter();
  const [customers, setCustomers] = React.useState<Customer[]>(initialCustomers);
  const [search, setSearch] = React.useState('');
  const [addOpen, setAddOpen] = React.useState(false);
  const [creating, setCreating] = React.useState(false);
  const [dupWarning, setDupWarning] = React.useState<string | null>(null);

  const [form, setForm] = React.useState({
    name: '',
    shopName: '',
    mobile: '',
    whatsappNumber: '',
    address: '',
    notes: '',
    openingBalanceRupees: '',
    openingBalanceType: 'outstanding' as 'outstanding' | 'advance',
  });

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        (c.shop_name ?? '').toLowerCase().includes(q) ||
        c.customer_code.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const handleCreate = async (forceConfirm = false) => {
    setCreating(true);
    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, forceConfirm }),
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
      setCustomers((prev) => [...prev, data.customer!].sort((a, b) => a.name.localeCompare(b.name)));
      setAddOpen(false);
      setDupWarning(null);
      setForm({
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
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">Customer Accounts</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Manage onion buyers, pending payments, advance credits, and full account statements.
          </p>
        </div>
        <GlassButton onClick={() => setAddOpen(true)}>
          <UserPlus className="h-4 w-4" />
          Add Customer
        </GlassButton>
      </div>

      <GlassCard className="p-3">
        <GlassInput
          placeholder="Search by name, mobile, shop name, or ID (e.g. CUST-0001)..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
        />
      </GlassCard>

      <DataTable
        data={filtered}
        keyExtractor={(c) => c.id}
        onRowClick={(c) => router.push(`/customers/${c.id}`)}
        emptyState={
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="No customers found"
            description="Add your wholesale buyers to track credit balances and generate bills."
            action={
              <GlassButton onClick={() => setAddOpen(true)}>
                <UserPlus className="h-4 w-4" />
                Add First Customer
              </GlassButton>
            }
          />
        }
        columns={[
          {
            key: 'name',
            header: 'Customer',
            render: (c) => (
              <div className="flex items-center gap-3">
                <CustomerAvatar name={c.name} />
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">{c.name}</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {c.shop_name || c.customer_code}
                  </p>
                </div>
              </div>
            ),
          },
          {
            key: 'mobile',
            header: 'Mobile',
            render: (c) => (
              <span className="text-[var(--text-secondary)] tabular-nums">
                {formatPhoneForDisplay(c.mobile)}
              </span>
            ),
          },
          {
            key: 'balance',
            header: 'Account Balance',
            align: 'right',
            render: (c) => <CurrencyDisplay paise={c.current_balance_paise} classify />,
          },
          {
            key: 'actions',
            header: '',
            align: 'right',
            render: (c) => (
              <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                <Link href={`/billing/new?customerId=${c.id}`}>
                  <GlassButton size="sm" variant="glass">
                    Bill
                  </GlassButton>
                </Link>
                <Link href={`/customers/${c.id}`}>
                  <GlassButton size="sm" variant="ghost">
                    <ArrowRight className="h-4 w-4" />
                  </GlassButton>
                </Link>
              </div>
            ),
          },
        ]}
        mobileCardRender={(c) => (
          <GlassCard interactive className="p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <CustomerAvatar name={c.name} />
              <div className="min-w-0">
                <p className="font-semibold text-[var(--text-primary)] truncate">{c.name}</p>
                <p className="text-xs text-[var(--text-secondary)] flex items-center gap-1 truncate">
                  <Phone className="h-3 w-3 shrink-0" />
                  {formatPhoneForDisplay(c.mobile)}
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <CurrencyDisplay paise={c.current_balance_paise} classify className="text-sm" />
              <p className="text-[11px] text-[var(--text-muted)]">{c.customer_code}</p>
            </div>
          </GlassCard>
        )}
      />

      {/* Add Customer Dialog */}
      <GlassDialog
        open={addOpen}
        onOpenChange={(open) => {
          setAddOpen(open);
          if (!open) setDupWarning(null);
        }}
        title="Add New Customer"
        description="Mobile numbers are automatically normalized to +91 format."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleCreate(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <GlassInput
              label="Customer Name"
              required
              placeholder="e.g. Suresh Kulkarni"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <GlassInput
              label="Shop / Firm Name (Optional)"
              placeholder="e.g. Kulkarni Vegetables"
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <GlassInput
              label="Primary Mobile"
              required
              placeholder="9876543210"
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
            />
            <GlassInput
              label="WhatsApp Number (Optional)"
              placeholder="Same as mobile if blank"
              value={form.whatsappNumber}
              onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
            />
          </div>
          <GlassInput
            label="Address (Optional)"
            placeholder="Market Yard, Pune"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <GlassInput
              label="Opening Balance (₹)"
              type="number"
              step="0.01"
              min="0"
              placeholder="0"
              value={form.openingBalanceRupees}
              onChange={(e) => setForm({ ...form, openingBalanceRupees: e.target.value })}
            />
            <GlassSelect
              label="Balance Type"
              value={form.openingBalanceType}
              onChange={(e) =>
                setForm({ ...form, openingBalanceType: e.target.value as 'outstanding' | 'advance' })
              }
            >
              <option value="outstanding">Receivable (Customer owes)</option>
              <option value="advance">Advance Credit (Paid ahead)</option>
            </GlassSelect>
          </div>
          <GlassTextarea
            label="Notes (Optional)"
            placeholder="Preferred sack grade or payment terms..."
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />

          {dupWarning && (
            <div className="rounded-[var(--radius-control)] bg-[var(--status-warning-bg)] p-3 text-xs text-[var(--status-warning)] space-y-2">
              <p className="font-medium">{dupWarning}</p>
              <GlassButton
                type="button"
                size="sm"
                variant="outline"
                loading={creating}
                onClick={() => handleCreate(true)}
              >
                Confirm & Create Anyway
              </GlassButton>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <GlassButton type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton type="submit" loading={creating}>
              Save Customer
            </GlassButton>
          </div>
        </form>
      </GlassDialog>
    </div>
  );
}
