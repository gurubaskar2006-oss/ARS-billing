import * as React from 'react';
import { cn } from '@/lib/utils';
import { classifyBalance, formatINR } from '@/lib/financial/money';
import { GlassCard } from './GlassCard';

export function CurrencyDisplay({
  paise,
  className,
  showZeroDecimals = false,
  classify = false,
}: {
  paise: number;
  className?: string;
  showZeroDecimals?: boolean;
  classify?: boolean;
}) {
  if (classify) {
    const c = classifyBalance(paise);
    const colorClass =
      c.kind === 'outstanding'
        ? 'text-[var(--status-warning)]'
        : c.kind === 'advance'
          ? 'text-[var(--status-success)]'
          : 'text-[var(--text-secondary)]';
    return <span className={cn('tabular-nums font-semibold', colorClass, className)}>{c.formatted}</span>;
  }

  return (
    <span className={cn('tabular-nums font-semibold', className)}>
      {formatINR(paise, { showZeroDecimals })}
    </span>
  );
}

export function PaymentStatus({
  status,
  className,
}: {
  status: 'paid' | 'partial' | 'unpaid' | 'advance' | 'settled' | 'posted' | 'cancelled' | 'draft';
  className?: string;
}) {
  const styles: Record<string, { label: string; cls: string }> = {
    paid: { label: 'Paid', cls: 'bg-[var(--status-success-bg)] text-[var(--status-success)]' },
    settled: { label: 'Settled', cls: 'bg-[var(--status-success-bg)] text-[var(--status-success)]' },
    advance: { label: 'Advance', cls: 'bg-[var(--status-success-bg)] text-[var(--status-success)]' },
    partial: { label: 'Partial', cls: 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]' },
    unpaid: { label: 'Outstanding', cls: 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]' },
    posted: { label: 'Posted', cls: 'bg-[var(--accent-tint)] text-[var(--accent-primary)]' },
    draft: { label: 'Draft (Local)', cls: 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]' },
    cancelled: { label: 'Cancelled', cls: 'bg-[var(--status-error-bg)] text-[var(--status-error)]' },
  };
  const item = styles[status] ?? styles.posted;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium tracking-tight',
        item.cls,
        className
      )}
    >
      {item.label}
    </span>
  );
}

export function StatCard({
  title,
  value,
  subtitle,
  icon,
  tone = 'default',
  className,
}: {
  title: string;
  value: React.ReactNode;
  subtitle?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'accent' | 'warning' | 'success';
  className?: string;
}) {
  const iconBg =
    tone === 'accent'
      ? 'bg-[var(--accent-tint)] text-[var(--accent-primary)]'
      : tone === 'warning'
        ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]'
        : tone === 'success'
          ? 'bg-[var(--status-success-bg)] text-[var(--status-success)]'
          : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]';

  return (
    <GlassCard className={cn('p-4 sm:p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium text-[var(--text-secondary)] truncate">{title}</p>
          <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums">
            {value}
          </div>
          {subtitle && <p className="text-xs text-[var(--text-muted)] truncate">{subtitle}</p>}
        </div>
        {icon && (
          <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', iconBg)}>
            {icon}
          </div>
        )}
      </div>
    </GlassCard>
  );
}

export function CustomerAvatar({ name, className }: { name: string; className?: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div
      className={cn(
        'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-tint)] text-sm font-semibold text-[var(--accent-primary)] border border-[var(--accent-secondary)]/25',
        className
      )}
    >
      {initials || 'C'}
    </div>
  );
}

export function ProductCard({
  name,
  code,
  pricePaise,
  stock,
  trackInventory,
  lowStockThreshold,
  unit = 'Sack',
  actions,
}: {
  name: string;
  code: string;
  pricePaise: number;
  stock: number;
  trackInventory: boolean;
  lowStockThreshold: number;
  unit?: string;
  actions?: React.ReactNode;
}) {
  const isLow = trackInventory && stock <= lowStockThreshold;
  return (
    <GlassCard className="p-4 flex flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
            {code}
          </span>
          <h3 className="text-base font-semibold text-[var(--text-primary)]">{name}</h3>
        </div>
        {trackInventory && (
          <span
            className={cn(
              'rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums',
              isLow
                ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]'
                : 'bg-[var(--status-success-bg)] text-[var(--status-success)]'
            )}
          >
            {stock} {unit}s
          </span>
        )}
      </div>
      <div className="flex items-end justify-between gap-2 pt-1">
        <div>
          <p className="text-xs text-[var(--text-secondary)]">Standard Rate / {unit}</p>
          <CurrencyDisplay paise={pricePaise} className="text-xl text-[var(--accent-primary)]" />
        </div>
        {actions}
      </div>
    </GlassCard>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <GlassCard className="flex flex-col items-center justify-center p-8 sm:p-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-tint)] text-[var(--accent-primary)]">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-[var(--text-primary)]">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-[var(--text-secondary)]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </GlassCard>
  );
}

export function SkeletonLoader({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'animate-pulse rounded-[var(--radius-control)] bg-[var(--text-muted)]/15',
        className
      )}
    />
  );
}
