import Link from 'next/link';
import {
  PlusCircle,
  IndianRupee,
  UserPlus,
  Boxes,
  TrendingUp,
  AlertTriangle,
  Users,
  FileText,
  Package,
  Tag,
} from 'lucide-react';
import { requireBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import {
  getTodayRangeISO,
  getTrailingDaysLabels,
  formatBusinessDate,
  formatBusinessDateTime,
} from '@/lib/financial/date';
import { paiseToRupeesNumber } from '@/lib/financial/money';
import { SHOP_BRANDING } from '@/config/branding';
import {
  GlassButton,
  GlassCard,
  StatCard,
  CurrencyDisplay,
  PaymentStatus,
  EmptyState,
} from '@/components/glass';
import {
  DashboardCharts,
  type DailyTrendPoint,
  type ProductDistributionPoint,
} from '@/components/dashboard/DashboardCharts';

export default async function OverviewPage() {
  const ctx = await requireBusinessContext();
  const supabase = await createClient();
  const { startISO, endISO } = getTodayRangeISO(ctx.settings.timezone);
  const { sinceISO: sevenDaysAgo, labels: dayLabels } = getTrailingDaysLabels(7, ctx.settings.timezone);
  const todayFormatted = formatBusinessDate(new Date(), ctx.settings.timezone);
  const shopName = ctx.business.name || SHOP_BRANDING.shopName;

  const [
    { data: products },
    { data: customers },
    { data: todayInvoices },
    { data: todayPayments },
    { data: recentInvoices },
    { data: recentPayments },
    { data: weekInvoices },
    { data: weekPayments },
    { data: weekItems },
  ] = await Promise.all([
    supabase
      .from('products')
      .select('*')
      .eq('business_id', ctx.businessId)
      .eq('is_active', true)
      .order('sort_order', { ascending: true }),
    supabase
      .from('customers')
      .select('*')
      .eq('business_id', ctx.businessId)
      .eq('is_active', true),
    supabase
      .from('invoices')
      .select('id, invoice_total_paise')
      .eq('business_id', ctx.businessId)
      .eq('status', 'posted')
      .gte('issued_at', startISO)
      .lte('issued_at', endISO),
    supabase
      .from('payments')
      .select('amount_paise')
      .eq('business_id', ctx.businessId)
      .eq('is_reversed', false)
      .gte('received_at', startISO)
      .lte('received_at', endISO),
    supabase
      .from('invoices')
      .select('*, customers(name)')
      .eq('business_id', ctx.businessId)
      .order('issued_at', { ascending: false })
      .limit(5),
    supabase
      .from('payments')
      .select('*, customers(name)')
      .eq('business_id', ctx.businessId)
      .eq('is_reversed', false)
      .order('received_at', { ascending: false })
      .limit(5),
    supabase
      .from('invoices')
      .select('invoice_total_paise, issued_at')
      .eq('business_id', ctx.businessId)
      .eq('status', 'posted')
      .gte('issued_at', sevenDaysAgo),
    supabase
      .from('payments')
      .select('amount_paise, received_at')
      .eq('business_id', ctx.businessId)
      .eq('is_reversed', false)
      .gte('received_at', sevenDaysAgo),
    supabase
      .from('invoice_items')
      .select('product_name, quantity, line_total_paise, invoices!inner(status, issued_at)')
      .eq('business_id', ctx.businessId)
      .eq('invoices.status', 'posted')
      .gte('invoices.issued_at', sevenDaysAgo),
  ]);

  const todaySalesPaise = (todayInvoices ?? []).reduce((s, i) => s + i.invoice_total_paise, 0);
  const todayCollectionsPaise = (todayPayments ?? []).reduce((s, p) => s + p.amount_paise, 0);
  const todayInvoiceIds = new Set((todayInvoices ?? []).map((i) => i.id));

  let sacksSoldToday = 0;
  if (todayInvoiceIds.size > 0) {
    const { data: todayItems } = await supabase
      .from('invoice_items')
      .select('quantity')
      .in('invoice_id', Array.from(todayInvoiceIds));
    sacksSoldToday = (todayItems ?? []).reduce((s, it) => s + it.quantity, 0);
  }

  const outstandingCustomers = (customers ?? [])
    .filter((c) => c.current_balance_paise > 0)
    .sort((a, b) => b.current_balance_paise - a.current_balance_paise);

  const totalPendingPaise = outstandingCustomers.reduce((s, c) => s + c.current_balance_paise, 0);

  const totalStockSacks = (products ?? [])
    .filter((p) => p.track_inventory)
    .reduce((s, p) => s + p.current_stock, 0);

  const lowStockProducts = (products ?? []).filter(
    (p) => p.track_inventory && p.current_stock <= p.low_stock_threshold
  );

  const trendMap = new Map<string, { sales: number; collections: number }>();
  for (const label of dayLabels) {
    trendMap.set(label, { sales: 0, collections: 0 });
  }
  (weekInvoices ?? []).forEach((inv) => {
    const label = new Intl.DateTimeFormat('en-IN', {
      timeZone: ctx.settings.timezone,
      day: '2-digit',
      month: 'short',
    }).format(new Date(inv.issued_at));
    const entry = trendMap.get(label);
    if (entry) entry.sales += inv.invoice_total_paise;
  });
  (weekPayments ?? []).forEach((pay) => {
    const label = new Intl.DateTimeFormat('en-IN', {
      timeZone: ctx.settings.timezone,
      day: '2-digit',
      month: 'short',
    }).format(new Date(pay.received_at));
    const entry = trendMap.get(label);
    if (entry) entry.collections += pay.amount_paise;
  });

  const trendData: DailyTrendPoint[] = Array.from(trendMap.entries()).map(([date, val]) => ({
    date,
    salesRupees: paiseToRupeesNumber(val.sales),
    collectionsRupees: paiseToRupeesNumber(val.collections),
  }));

  const prodMap = new Map<string, { sacks: number; revenue: number }>();
  (weekItems ?? []).forEach((it) => {
    const curr = prodMap.get(it.product_name) ?? { sacks: 0, revenue: 0 };
    curr.sacks += it.quantity;
    curr.revenue += it.line_total_paise;
    prodMap.set(it.product_name, curr);
  });
  const productData: ProductDistributionPoint[] = Array.from(prodMap.entries()).map(([name, val]) => ({
    name: name.replace(' Onion Sack', ''),
    sacks: val.sacks,
    revenueRupees: paiseToRupeesNumber(val.revenue),
  }));

  return (
    <div className="space-y-6">
      {/* Shop Header & Business Date */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {shopName}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {SHOP_BRANDING.shopSubtitle} · {todayFormatted}
          </p>
        </div>

        {/* Prominent Quick Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/billing/new">
            <GlassButton size="md">
              <PlusCircle className="h-4 w-4" />
              New Bill
            </GlassButton>
          </Link>
          <Link href="/products">
            <GlassButton variant="glass" size="md">
              <Tag className="h-4 w-4" />
              Update Onion Rates
            </GlassButton>
          </Link>
          <Link href="/payments">
            <GlassButton variant="glass" size="md">
              <IndianRupee className="h-4 w-4" />
              Collect Payment
            </GlassButton>
          </Link>
          <Link href="/customers">
            <GlassButton variant="outline" size="md">
              <UserPlus className="h-4 w-4" />
              Add Customer
            </GlassButton>
          </Link>
          <Link href="/inventory">
            <GlassButton variant="outline" size="md">
              <Boxes className="h-4 w-4" />
              Add Stock
            </GlassButton>
          </Link>
        </div>
      </div>

      {/* Low Stock Alert */}
      {lowStockProducts.length > 0 && (
        <div className="rounded-[var(--radius-glass)] bg-[var(--status-warning-bg)] border border-[var(--status-warning)]/30 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm">
            <AlertTriangle className="h-4 w-4 text-[var(--status-warning)] shrink-0" />
            <span className="text-[var(--text-primary)]">
              <strong>Low Onion Stock:</strong>{' '}
              {lowStockProducts.map((p) => `${p.name} (${p.current_stock} left)`).join(' · ')}
            </span>
          </div>
          <Link href="/inventory">
            <GlassButton size="sm" variant="outline">
              Add Stock
            </GlassButton>
          </Link>
        </div>
      )}

      {/* Prioritized Onion Wholesale KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <StatCard
          title="Today's Sales"
          value={<CurrencyDisplay paise={todaySalesPaise} />}
          subtitle={`${todayInvoices?.length ?? 0} bills today`}
          icon={<TrendingUp className="h-5 w-5" />}
          tone="accent"
        />
        <StatCard
          title="Today's Collections"
          value={<CurrencyDisplay paise={todayCollectionsPaise} />}
          subtitle="Cash / UPI / Bank"
          icon={<IndianRupee className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          title="Pending Customer Payments"
          value={<CurrencyDisplay paise={totalPendingPaise} />}
          subtitle={`${outstandingCustomers.length} customer accounts`}
          icon={<Users className="h-5 w-5" />}
          tone="warning"
        />
        <StatCard
          title="Sacks Sold Today"
          value={sacksSoldToday}
          subtitle="Small, Medium & Large"
          icon={<Package className="h-5 w-5" />}
        />
        <StatCard
          title="Available Onion Stock"
          value={`${totalStockSacks} Sacks`}
          subtitle={`${products?.length ?? 0} sack grades`}
          icon={<Boxes className="h-5 w-5" />}
          className="col-span-2 lg:col-span-1"
        />
      </div>

      {/* Today's Onion Rates (Small / Medium / Large) */}
      <GlassCard variant="strong" className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Today&apos;s Onion Rates (Per Sack)
          </h3>
          <Link href="/products" className="text-xs font-medium text-[var(--accent-primary)] hover:underline">
            Update Rates
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(products ?? []).map((p) => (
            <GlassCard key={p.id} variant="subtle" className="p-4 flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">{p.name}</p>
                <p className="text-xs text-[var(--text-secondary)]">
                  {p.track_inventory ? `${p.current_stock} sacks available` : 'Stock untracked'}
                </p>
              </div>
              <CurrencyDisplay paise={p.current_price_paise} className="text-xl text-[var(--accent-primary)]" />
            </GlassCard>
          ))}
        </div>
      </GlassCard>

      {/* Recent Bills & Recent Payments & Pending Accounts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <GlassCard className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Recent Bills</h3>
            <Link href="/invoices" className="text-xs text-[var(--accent-primary)] hover:underline">
              Bill History
            </Link>
          </div>
          {(recentInvoices ?? []).length === 0 ? (
            <EmptyState
              icon={<FileText className="h-5 w-5" />}
              title="No bills yet"
              description="Create your first bill to see today's sales here."
            />
          ) : (
            <div className="divide-y divide-[var(--glass-border)]">
              {(recentInvoices ?? []).map((inv) => (
                <Link
                  key={inv.id}
                  href={`/invoices/${inv.id}`}
                  className="py-2.5 flex items-center justify-between gap-2 text-sm hover:bg-[var(--accent-tint)]/40 rounded-lg px-1"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--text-primary)] truncate">
                      {(inv.customers as { name?: string } | null)?.name ?? 'Customer'}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {inv.invoice_number} · {formatBusinessDateTime(inv.issued_at, ctx.settings.timezone)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <CurrencyDisplay paise={inv.invoice_total_paise} />
                    <div className="mt-0.5">
                      <PaymentStatus status={inv.status} />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </GlassCard>

        <GlassCard className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Recent Payments</h3>
            <Link href="/payments" className="text-xs text-[var(--accent-primary)] hover:underline">
              All Payments
            </Link>
          </div>
          {(recentPayments ?? []).length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No payments collected yet.</p>
          ) : (
            <div className="divide-y divide-[var(--glass-border)]">
              {(recentPayments ?? []).map((pay) => (
                <div key={pay.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--text-primary)] truncate">
                      {(pay.customers as { name?: string } | null)?.name ?? 'Customer'}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {pay.receipt_number} · {pay.payment_method.toUpperCase()}
                    </p>
                  </div>
                  <CurrencyDisplay paise={pay.amount_paise} className="text-[var(--status-success)]" />
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        <GlassCard className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Pending Customer Payments</h3>
            <Link href="/customers" className="text-xs text-[var(--accent-primary)] hover:underline">
              All Customers
            </Link>
          </div>
          {outstandingCustomers.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">All customer accounts are settled.</p>
          ) : (
            <div className="divide-y divide-[var(--glass-border)]">
              {outstandingCustomers.slice(0, 5).map((c) => (
                <Link
                  key={c.id}
                  href={`/customers/${c.id}`}
                  className="py-2.5 flex items-center justify-between gap-2 text-sm hover:bg-[var(--accent-tint)]/40 rounded-lg px-1"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--text-primary)] truncate">{c.name}</p>
                    <p className="text-xs text-[var(--text-secondary)] truncate">
                      {c.shop_name || c.customer_code}
                    </p>
                  </div>
                  <CurrencyDisplay paise={c.current_balance_paise} classify />
                </Link>
              ))}
            </div>
          )}
        </GlassCard>
      </div>

      {/* 7-Day Sales & Sack Distribution */}
      <DashboardCharts trendData={trendData} productData={productData} />
    </div>
  );
}
