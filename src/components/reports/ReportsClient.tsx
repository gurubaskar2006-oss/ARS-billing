'use client';

import * as React from 'react';
import Link from 'next/link';
import { Download, BarChart3, IndianRupee, Users, Boxes } from 'lucide-react';
import { GlassButton, GlassCard, GlassInput, StatCard, CurrencyDisplay } from '@/components/glass';
import { paiseToRupeesNumber } from '@/lib/financial/money';
import { formatBusinessDateTime } from '@/lib/financial/date';
import type { Customer, InventoryMovement, Invoice, Payment, Product } from '@/types/database';

interface InvoiceItemRow {
  product_name: string;
  quantity: number;
  line_total_paise: number;
  invoices?: { status: string; issued_at: string } | null;
}

export function ReportsClient({
  invoices,
  payments,
  customers,
  products,
  items,
  movements,
  timezone,
}: {
  invoices: Invoice[];
  payments: Payment[];
  customers: Customer[];
  products: Product[];
  items: InvoiceItemRow[];
  movements: Array<InventoryMovement & { products?: { name: string } | null }>;
  timezone: string;
}) {
  const [tab, setTab] = React.useState<'sales' | 'payments' | 'outstanding' | 'inventory'>('sales');
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');

  const inRange = React.useCallback(
    (iso: string) => {
      if (fromDate && iso < new Date(`${fromDate}T00:00:00+05:30`).toISOString()) return false;
      if (toDate && iso > new Date(`${toDate}T23:59:59+05:30`).toISOString()) return false;
      return true;
    },
    [fromDate, toDate]
  );

  const filteredInvoices = React.useMemo(
    () => invoices.filter((i) => i.status === 'posted' && inRange(i.issued_at)),
    [invoices, inRange]
  );

  const filteredPayments = React.useMemo(
    () => payments.filter((p) => !p.is_reversed && inRange(p.received_at)),
    [payments, inRange]
  );

  const totalSalesPaise = filteredInvoices.reduce((s, i) => s + i.invoice_total_paise, 0);
  const totalCollectionsPaise = filteredPayments.reduce((s, p) => s + p.amount_paise, 0);

  const byMethod = React.useMemo(() => {
    const map = { cash: 0, upi: 0, bank_transfer: 0, other: 0 };
    filteredPayments.forEach((p) => {
      map[p.payment_method] = (map[p.payment_method] ?? 0) + p.amount_paise;
    });
    return map;
  }, [filteredPayments]);

  const productSummary = React.useMemo(() => {
    const map = new Map<string, { sacks: number; revenuePaise: number }>();
    items.forEach((it) => {
      if (it.invoices?.status !== 'posted' || !inRange(it.invoices.issued_at)) return;
      const curr = map.get(it.product_name) ?? { sacks: 0, revenuePaise: 0 };
      curr.sacks += it.quantity;
      curr.revenuePaise += it.line_total_paise;
      map.set(it.product_name, curr);
    });
    return Array.from(map.entries()).map(([name, val]) => ({
      name,
      sacks: val.sacks,
      revenuePaise: val.revenuePaise,
      avgPricePaise: val.sacks > 0 ? Math.round(val.revenuePaise / val.sacks) : 0,
    }));
  }, [items, inRange]);

  const totalSacksSold = productSummary.reduce((s, p) => s + p.sacks, 0);
  const receivables = customers.filter((c) => c.current_balance_paise > 0);
  const advances = customers.filter((c) => c.current_balance_paise < 0);
  const totalReceivablesPaise = receivables.reduce((s, c) => s + c.current_balance_paise, 0);

  const downloadCsv = (filename: string, rows: string[][]) => {
    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCurrentCsv = () => {
    if (tab === 'sales') {
      downloadCsv('onion-wholesale-sales-report.csv', [
        ['Invoice Number', 'Issued At', 'Current Purchase (INR)', 'Amount Received (INR)'],
        ...filteredInvoices.map((i) => [
          i.invoice_number,
          formatBusinessDateTime(i.issued_at, timezone),
          String(paiseToRupeesNumber(i.invoice_total_paise)),
          String(paiseToRupeesNumber(i.amount_received_paise)),
        ]),
      ]);
    } else if (tab === 'payments') {
      downloadCsv('onion-wholesale-payments-report.csv', [
        ['Receipt Number', 'Date', 'Method', 'Amount (INR)', 'Reference'],
        ...filteredPayments.map((p) => [
          p.receipt_number,
          formatBusinessDateTime(p.received_at, timezone),
          p.payment_method,
          String(paiseToRupeesNumber(p.amount_paise)),
          p.reference_number ?? '',
        ]),
      ]);
    } else if (tab === 'outstanding') {
      downloadCsv('onion-wholesale-pending-payments.csv', [
        ['Customer Code', 'Name', 'Mobile', 'Balance (INR, +Receivable / -Advance)'],
        ...customers.map((c) => [
          c.customer_code,
          c.name,
          c.mobile,
          String(paiseToRupeesNumber(c.current_balance_paise)),
        ]),
      ]);
    } else {
      downloadCsv('onion-wholesale-stock-report.csv', [
        ['Product', 'Movement Type', 'Delta', 'Previous', 'Updated', 'Date'],
        ...movements.map((m) => [
          m.products?.name ?? '',
          m.movement_type,
          String(m.quantity_delta),
          String(m.previous_stock),
          String(m.updated_stock),
          formatBusinessDateTime(m.created_at, timezone),
        ]),
      ]);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">Business Reports</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Sales revenue excludes previous pending balances so figures are always accurate.
          </p>
        </div>
        <GlassButton variant="glass" onClick={handleExportCurrentCsv}>
          <Download className="h-4 w-4" />
          Export CSV
        </GlassButton>
      </div>

      {/* Tabs + Date Range */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'sales', label: 'Sales', icon: BarChart3 },
              { id: 'payments', label: 'Payments', icon: IndianRupee },
              { id: 'outstanding', label: 'Outstanding', icon: Users },
              { id: 'inventory', label: 'Inventory', icon: Boxes },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <GlassButton
                key={t.id}
                size="sm"
                variant={tab === t.id ? 'primary' : 'glass'}
                onClick={() => setTab(t.id)}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </GlassButton>
            );
          })}
        </div>

        <div className="flex items-end gap-2">
          <GlassInput
            label="From"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="min-h-9"
          />
          <GlassInput
            label="To"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="min-h-9"
          />
          {(fromDate || toDate) && (
            <GlassButton
              size="sm"
              variant="outline"
              onClick={() => {
                setFromDate('');
                setToDate('');
              }}
            >
              Clear
            </GlassButton>
          )}
        </div>
      </div>

      {tab === 'sales' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard title="Total Sales Revenue" value={<CurrencyDisplay paise={totalSalesPaise} />} tone="accent" />
            <StatCard title="Posted Invoices" value={filteredInvoices.length} />
            <StatCard title="Total Sacks Sold" value={totalSacksSold} />
          </div>
          <GlassCard className="p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Product-wise Breakdown</h3>
            {productSummary.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">No sales in selected range.</p>
            ) : (
              <div className="divide-y divide-[var(--glass-border)]">
                {productSummary.map((p) => (
                  <div key={p.name} className="py-3 flex items-center justify-between text-sm">
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">{p.name}</p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {p.sacks} sacks · Avg <CurrencyDisplay paise={p.avgPricePaise} className="font-normal" />/sack
                      </p>
                    </div>
                    <CurrencyDisplay paise={p.revenuePaise} />
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {tab === 'payments' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard title="Total Collections" value={<CurrencyDisplay paise={totalCollectionsPaise} />} tone="success" />
          <StatCard title="Cash" value={<CurrencyDisplay paise={byMethod.cash} />} />
          <StatCard title="UPI" value={<CurrencyDisplay paise={byMethod.upi} />} />
          <StatCard title="Bank Transfer" value={<CurrencyDisplay paise={byMethod.bank_transfer} />} />
        </div>
      )}

      {tab === 'outstanding' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard
              title="Total Receivables"
              value={<CurrencyDisplay paise={totalReceivablesPaise} />}
              tone="warning"
            />
            <StatCard title="Customers Owing" value={receivables.length} />
            <StatCard title="Customers with Advance" value={advances.length} tone="success" />
          </div>
          <GlassCard className="p-5 divide-y divide-[var(--glass-border)]">
            {customers
              .filter((c) => c.current_balance_paise !== 0)
              .sort((a, b) => b.current_balance_paise - a.current_balance_paise)
              .map((c) => (
                <Link
                  key={c.id}
                  href={`/customers/${c.id}`}
                  className="py-3 flex items-center justify-between text-sm hover:bg-[var(--accent-tint)]/40 rounded-lg px-2"
                >
                  <div>
                    <p className="font-semibold text-[var(--text-primary)]">{c.name}</p>
                    <p className="text-xs text-[var(--text-secondary)]">{c.customer_code}</p>
                  </div>
                  <CurrencyDisplay paise={c.current_balance_paise} classify />
                </Link>
              ))}
          </GlassCard>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {products.map((p) => (
            <StatCard
              key={p.id}
              title={p.name}
              value={`${p.current_stock} ${p.unit}s`}
              subtitle={p.track_inventory ? `Low alert ≤ ${p.low_stock_threshold}` : 'Tracking disabled'}
            />
          ))}
        </div>
      )}
    </div>
  );
}
