'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  FileText,
  Users,
  IndianRupee,
  Settings,
  ShoppingBasket,
  PartyPopper,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Tag,
  Boxes,
  BarChart3,
  LayoutDashboard,
  Clock,
} from 'lucide-react';
import { GlassCard } from '@/components/glass';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { getActiveAutoDraft } from '@/lib/db/offline-drafts';

export function HomeSelectorClient({
  businessId,
  businessName,
  ownerName,
}: {
  businessId: string;
  businessName: string;
  ownerName: string;
}) {
  const { t } = useLanguage();
  const [mgmtOpen, setMgmtOpen] = React.useState(false);
  const [hasOnionDraft, setHasOnionDraft] = React.useState(false);
  const [hasFunctionDraft, setHasFunctionDraft] = React.useState(false);

  React.useEffect(() => {
    getActiveAutoDraft(businessId, 'onion')
      .then((d) => setHasOnionDraft(Boolean(d && d.items.length > 0)))
      .catch(() => {});
    getActiveAutoDraft(businessId, 'function')
      .then((d) => setHasFunctionDraft(Boolean(d && d.items.length > 0)))
      .catch(() => {});
  }, [businessId]);

  return (
    <div className="max-w-5xl mx-auto space-y-7 py-2 sm:py-4">
      {/* Friendly Greeting */}
      <div className="space-y-1">
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          {t('home.welcome')}, {ownerName || 'Owner'}
        </h2>
        <p className="text-sm sm:text-base text-[var(--text-secondary)]">
          {t('home.subtitle')} <strong>{businessName}</strong>
        </p>
      </div>

      {/* TWO PRIMARY BILLING CARDS */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Option A — Onion Billing */}
        <Link href="/billing/onion" className="group block focus:outline-none">
          <GlassCard
            variant="strong"
            className="h-full p-6 sm:p-8 flex flex-col justify-between gap-6 border-2 border-[var(--accent-primary)]/25 hover:border-[var(--accent-primary)] hover:shadow-xl transition-all duration-150 cursor-pointer"
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--accent-primary)]/12 text-[var(--accent-primary)] border border-[var(--accent-primary)]/20">
                  <ShoppingBasket className="h-9 w-9" />
                </div>
                {hasOnionDraft && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-warning-bg)] px-3 py-1 text-xs font-semibold text-[var(--status-warning)]">
                    <Clock className="h-3.5 w-3.5" />
                    {t('home.draftSaved')}
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                  {t('home.optionA')}
                </p>
                <h3 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
                  {t('nav.onionBilling')}
                </h3>
                <p className="text-sm sm:text-base text-[var(--text-secondary)]">
                  {t('home.onionDesc')}
                </p>
              </div>
            </div>

            <div className="flex min-h-14 items-center justify-between rounded-2xl bg-[var(--accent-primary)] px-5 py-3 text-base font-bold text-[var(--accent-primary-fg)] group-hover:bg-[var(--accent-primary-hover)] transition-colors shadow-sm">
              <span>{hasOnionDraft ? t('home.continueBill') : t('home.createBill')}</span>
              <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
            </div>
          </GlassCard>
        </Link>

        {/* Option B — Marriage & Function Orders */}
        <Link href="/billing/function" className="group block focus:outline-none">
          <GlassCard
            variant="strong"
            className="h-full p-6 sm:p-8 flex flex-col justify-between gap-6 border-2 border-amber-500/30 hover:border-amber-500 hover:shadow-xl transition-all duration-150 cursor-pointer"
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/12 text-amber-700 dark:text-amber-400 border border-amber-500/25">
                  <PartyPopper className="h-9 w-9" />
                </div>
                {hasFunctionDraft && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-warning-bg)] px-3 py-1 text-xs font-semibold text-[var(--status-warning)]">
                    <Clock className="h-3.5 w-3.5" />
                    {t('home.draftSaved')}
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  {t('home.optionB')}
                </p>
                <h3 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
                  {t('nav.marriageFunction')}
                </h3>
                <p className="text-sm sm:text-base text-[var(--text-secondary)]">
                  {t('home.functionDesc')}
                </p>
              </div>
            </div>

            <div className="flex min-h-14 items-center justify-between rounded-2xl bg-amber-600 px-5 py-3 text-base font-bold text-white group-hover:bg-amber-700 transition-colors shadow-sm">
              <span>{hasFunctionDraft ? t('home.continueBill') : t('home.createBill')}</span>
              <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
            </div>
          </GlassCard>
        </Link>
      </div>

      {/* SECONDARY QUICK ACTIONS */}
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] px-1">
          {t('home.quickAccess')}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: t('nav.oldBills'), desc: t('home.oldBillsDesc'), href: '/invoices', icon: FileText },
            { label: t('nav.customers'), desc: t('home.customersDesc'), href: '/customers', icon: Users },
            { label: t('nav.payments'), desc: t('home.paymentsDesc'), href: '/payments', icon: IndianRupee },
            { label: t('nav.settings'), desc: t('home.settingsDesc'), href: '/settings', icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} className="block">
                <GlassCard
                  interactive
                  className="h-full p-4 flex flex-col gap-2 min-h-24 justify-center"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-tint)] text-[var(--accent-primary)]">
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <span className="text-sm sm:text-base font-semibold text-[var(--text-primary)]">
                      {item.label}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">{item.desc}</p>
                </GlassCard>
              </Link>
            );
          })}
        </div>
      </div>

      {/* ORGANIZED MANAGEMENT SECTION (Collapsed by default to reduce clutter) */}
      <GlassCard className="overflow-hidden">
        <button
          type="button"
          onClick={() => setMgmtOpen((o) => !o)}
          className="w-full min-h-14 px-5 py-3 flex items-center justify-between text-left hover:bg-[var(--accent-tint)]/40 transition-colors cursor-pointer"
          aria-expanded={mgmtOpen}
        >
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {t('home.moreMgmt')}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              {t('home.moreMgmtDesc')}
            </p>
          </div>
          {mgmtOpen ? (
            <ChevronUp className="h-5 w-5 text-[var(--text-secondary)] shrink-0" />
          ) : (
            <ChevronDown className="h-5 w-5 text-[var(--text-secondary)] shrink-0" />
          )}
        </button>

        {mgmtOpen && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 pt-2 border-t border-[var(--glass-border)]">
            {[
              { label: 'Products & Rates', desc: 'Bilingual catalogue & prices', href: '/products', icon: Tag },
              { label: 'Inventory Stock', desc: 'Shared sack & item stock', href: '/inventory', icon: Boxes },
              { label: 'Business Reports', desc: 'Summaries & exports', href: '/reports', icon: BarChart3 },
              { label: 'Analytics Overview', desc: 'Sales dashboard & charts', href: '/overview', icon: LayoutDashboard },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex min-h-14 items-center gap-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--glass-border)] p-3.5 hover:border-[var(--accent-primary)]/40 transition-colors"
                >
                  <Icon className="h-5 w-5 text-[var(--accent-primary)] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {item.label}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] truncate">{item.desc}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
