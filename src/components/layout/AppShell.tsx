'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Home,
  LayoutDashboard,
  PlusCircle,
  ShoppingBasket,
  PartyPopper,
  FileText,
  Users,
  IndianRupee,
  Tag,
  Boxes,
  BarChart3,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  MoreHorizontal,
  LogOut,
  Calendar,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { GlassButton, GlassDialog, GlassDropdown } from '@/components/glass';
import { ThemeSwitcher } from './ThemeSwitcher';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ConnectionBadge } from './ConnectionBadge';
import { SearchCommandMenu } from './SearchCommandMenu';
import { PwaInstallButton } from '@/components/pwa/PwaInstallButton';
import { clearSessionCachesOnLogout } from '@/lib/pwa/clear-session-caches';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { useQueryClient } from '@tanstack/react-query';
import { formatBusinessDate } from '@/lib/financial/date';
import { createClient } from '@/lib/supabase/client';
import { SHOP_BRANDING } from '@/config/branding';

const PRIMARY_NAV_ITEMS = [
  { labelKey: 'nav.billingHome', href: '/home', icon: Home },
  { labelKey: 'nav.onionBilling', href: '/billing/onion', icon: ShoppingBasket, primary: true },
  { labelKey: 'nav.functionOrders', href: '/billing/function', icon: PartyPopper, accent: 'amber' as const },
];

const SECONDARY_NAV_ITEMS = [
  { labelKey: 'nav.oldBills', href: '/invoices', icon: FileText },
  { labelKey: 'nav.customers', href: '/customers', icon: Users },
  { labelKey: 'nav.payments', href: '/payments', icon: IndianRupee },
  { labelKey: 'nav.settings', href: '/settings', icon: Settings },
];

const MANAGEMENT_NAV_ITEMS = [
  { labelKey: 'nav.productsRates', href: '/products', icon: Tag },
  { labelKey: 'nav.inventory', href: '/inventory', icon: Boxes },
  { labelKey: 'nav.reports', href: '/reports', icon: BarChart3 },
  { labelKey: 'nav.overview', href: '/overview', icon: LayoutDashboard },
];

const PAGE_TITLE_KEYS: Record<string, string> = {
  '/home': 'nav.billingHome',
  '/billing/onion': 'nav.onionBilling',
  '/billing/function': 'nav.marriageFunction',
  '/billing/new': 'nav.onionBilling',
  '/invoices': 'nav.oldBills',
  '/customers': 'nav.customers',
  '/payments': 'nav.payments',
  '/settings': 'nav.shopSettings',
  '/products': 'nav.productsRates',
  '/inventory': 'nav.inventory',
  '/reports': 'nav.reports',
  '/overview': 'nav.overview',
};

export function AppShell({
  businessName,
  ownerName,
  isDemo,
  timezone,
  children,
}: {
  businessName: string;
  ownerName: string;
  isDemo: boolean;
  timezone: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [collapsed, setCollapsed] = React.useState(false);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [mgmtExpanded, setMgmtExpanded] = React.useState(() =>
    MANAGEMENT_NAV_ITEMS.some((i) => pathname.startsWith(i.href))
  );

  const displayShopName = businessName || SHOP_BRANDING.shopName;
  const pageTitleKey =
    Object.entries(PAGE_TITLE_KEYS).find(([prefix]) => pathname.startsWith(prefix))?.[1];
  const pageTitle = pageTitleKey ? t(pageTitleKey) : displayShopName;

  const todayFormatted = React.useMemo(() => formatBusinessDate(new Date(), timezone), [timezone]);

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    queryClient.clear();
    await clearSessionCachesOnLogout();
    router.push('/login');
    router.refresh();
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Desktop Collapsible Glass Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex flex-col shrink-0 p-3 transition-all duration-200',
          collapsed ? 'w-22' : 'w-64'
        )}
      >
        <div className="glass-surface-strong rounded-[var(--radius-glass)] flex flex-col h-[calc(100vh-1.5rem)] sticky top-3 p-3">
          <div className="flex items-center justify-between gap-2 px-2 py-2 mb-3">
            {!collapsed && (
              <Link href="/home" className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary)]/10 border border-[var(--glass-border)] overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={SHOP_BRANDING.shopLogoUrl}
                    alt={`${displayShopName} logo`}
                    className="h-7 w-7 object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold tracking-tight text-[var(--text-primary)] truncate">
                    {displayShopName}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] truncate">
                    {SHOP_BRANDING.shopSubtitle}
                  </p>
                </div>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--accent-tint)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href ||
                (item.href === '/billing/onion' && pathname.startsWith('/billing/new')) ||
                (item.href !== '/home' && pathname.startsWith(item.href));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? t(item.labelKey) : undefined}
                  className={cn(
                    'flex min-h-11 items-center gap-3 rounded-[var(--radius-control)] px-3 py-2.5 text-sm font-medium transition-colors',
                    item.primary &&
                      'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] shadow-sm',
                    item.primary && active && 'ring-2 ring-[var(--accent-secondary)]',
                    item.accent === 'amber' &&
                      'bg-amber-600 text-white hover:bg-amber-700 shadow-sm mb-2',
                    item.accent === 'amber' && active && 'ring-2 ring-amber-300',
                    !item.primary &&
                      !item.accent &&
                      active &&
                      'bg-[var(--accent-tint)] text-[var(--accent-primary)] font-semibold',
                    !item.primary &&
                      !item.accent &&
                      !active &&
                      'text-[var(--text-secondary)] hover:bg-[var(--accent-tint)]/60 hover:text-[var(--text-primary)]',
                    collapsed && 'justify-center px-0'
                  )}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" />
                  {!collapsed && <span className="truncate">{t(item.labelKey)}</span>}
                </Link>
              );
            })}

            <div className="my-2 border-t border-[var(--glass-border)]" />

            {SECONDARY_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? t(item.labelKey) : undefined}
                  className={cn(
                    'flex min-h-11 items-center gap-3 rounded-[var(--radius-control)] px-3 py-2.5 text-sm font-medium transition-colors',
                    active
                      ? 'bg-[var(--accent-tint)] text-[var(--accent-primary)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--accent-tint)]/60 hover:text-[var(--text-primary)]',
                    collapsed && 'justify-center px-0'
                  )}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" />
                  {!collapsed && <span className="truncate">{t(item.labelKey)}</span>}
                </Link>
              );
            })}

            <div className="pt-2">
              {!collapsed ? (
                <button
                  type="button"
                  onClick={() => setMgmtExpanded((prev) => !prev)}
                  className="w-full flex min-h-10 items-center justify-between rounded-[var(--radius-control)] px-3 py-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--accent-tint)]/40 transition-colors cursor-pointer"
                  aria-expanded={mgmtExpanded}
                >
                  <span>{t('nav.management')}</span>
                  {mgmtExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
              ) : (
                <div className="my-2 border-t border-[var(--glass-border)]" />
              )}

              {(mgmtExpanded || collapsed) && (
                <div className="space-y-1 mt-1">
                  {MANAGEMENT_NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        title={collapsed ? t(item.labelKey) : undefined}
                        className={cn(
                          'flex min-h-10 items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-sm font-medium transition-colors',
                          active
                            ? 'bg-[var(--accent-tint)] text-[var(--accent-primary)] font-semibold'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--accent-tint)]/60 hover:text-[var(--text-primary)]',
                          collapsed && 'justify-center px-0'
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {!collapsed && <span className="truncate">{t(item.labelKey)}</span>}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>

          {!collapsed && (
            <div className="pt-3 mt-2 border-t border-[var(--glass-border)] px-2">
              <p className="text-[11px] text-[var(--text-muted)]">{SHOP_BRANDING.developerCredit}</p>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-24 lg:pb-6">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 px-3 sm:px-6 pt-3">
          <div className="glass-surface-strong rounded-[var(--radius-glass)] px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h1 className="text-base sm:text-lg font-semibold text-[var(--text-primary)] truncate">
                  {pageTitle}
                </h1>
                {isDemo && (
                  <span className="inline-flex items-center rounded-full bg-[var(--status-warning-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-warning)]">
                    DEMO
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] truncate lg:hidden">
                {displayShopName}
              </p>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <div className="hidden md:flex items-center gap-1.5 text-xs text-[var(--text-secondary)] px-2.5 py-1 rounded-full bg-[var(--bg-elevated)]/70 border border-[var(--glass-border)]">
                <Calendar className="h-3.5 w-3.5" />
                <span>{todayFormatted}</span>
              </div>
              <SearchCommandMenu />
              <ConnectionBadge />
              <PwaInstallButton />
              <LanguageSwitcher />
              <ThemeSwitcher />

              <Link href="/home" className="hidden sm:inline-flex">
                <GlassButton size="sm" className="min-h-10 rounded-full px-4">
                  <PlusCircle className="h-4 w-4" />
                  <span>{t('nav.newBill')}</span>
                </GlassButton>
              </Link>

              <GlassDropdown
                trigger={
                  <button
                    type="button"
                    aria-label="Owner profile menu"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-tint)] text-xs font-bold text-[var(--accent-primary)] border border-[var(--accent-secondary)]/30 cursor-pointer"
                  >
                    {ownerName
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((p) => p[0]?.toUpperCase() ?? '')
                      .join('') || 'O'}
                  </button>
                }
                items={[
                  { label: `${ownerName}`, onSelect: () => router.push('/settings') },
                  {
                    label: 'Shop Settings',
                    icon: <Settings className="h-4 w-4" />,
                    onSelect: () => router.push('/settings'),
                  },
                  {
                    label: 'Sign Out',
                    icon: <LogOut className="h-4 w-4" />,
                    onSelect: handleLogout,
                    danger: true,
                  },
                ]}
              />
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 px-3 sm:px-6 pt-4 sm:pt-5 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Floating Glass Bottom Navigation */}
      <nav aria-label="Mobile Navigation" className="fixed bottom-3 inset-x-3 z-40 lg:hidden">
        <div className="glass-surface-strong rounded-2xl px-2 py-1.5 flex items-center justify-around shadow-2xl">
          <Link
            href="/home"
            className={cn(
              'flex min-h-11 min-w-12 flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-medium transition-colors',
              pathname === '/home' ? 'text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
            )}
          >
            <Home className="h-5 w-5" />
            <span>{t('nav.home')}</span>
          </Link>

          <Link
            href="/billing/onion"
            className={cn(
              'flex min-h-11 min-w-12 flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-medium transition-colors',
              pathname.startsWith('/billing/onion') || pathname.startsWith('/billing/new')
                ? 'text-[var(--accent-primary)]'
                : 'text-[var(--text-secondary)]'
            )}
          >
            <ShoppingBasket className="h-5 w-5" />
            <span>{t('nav.onion')}</span>
          </Link>

          <Link
            href="/billing/function"
            className="flex min-h-12 min-w-14 -mt-4 flex-col items-center justify-center gap-0.5 rounded-2xl bg-amber-600 px-3 py-2 text-[11px] font-semibold text-white shadow-lg active:scale-95 transition-transform"
          >
            <PartyPopper className="h-5 w-5" />
            <span>{t('nav.function')}</span>
          </Link>

          <Link
            href="/invoices"
            className={cn(
              'flex min-h-11 min-w-12 flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-medium transition-colors',
              pathname.startsWith('/invoices')
                ? 'text-[var(--accent-primary)]'
                : 'text-[var(--text-secondary)]'
            )}
          >
            <FileText className="h-5 w-5" />
            <span>{t('nav.bills')}</span>
          </Link>

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className="flex min-h-11 min-w-12 flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-medium text-[var(--text-secondary)] cursor-pointer"
          >
            <MoreHorizontal className="h-5 w-5" />
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* Mobile "More" Drawer Dialog */}
      <GlassDialog open={moreOpen} onOpenChange={setMoreOpen} title="More Options">
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { label: 'Customers', href: '/customers', icon: Users },
            { label: 'Payments', href: '/payments', icon: IndianRupee },
            { label: 'Products & Rates', href: '/products', icon: Tag },
            { label: 'Inventory Stock', href: '/inventory', icon: Boxes },
            { label: 'Business Reports', href: '/reports', icon: BarChart3 },
            { label: 'Analytics Overview', href: '/overview', icon: LayoutDashboard },
            { label: 'Shop Settings', href: '/settings', icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMoreOpen(false)}
                className="flex min-h-14 items-center gap-3 rounded-[var(--radius-control)] glass-surface p-3.5 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]/40"
              >
                <Icon className="h-5 w-5 text-[var(--accent-primary)] shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={handleLogout}
            className="flex min-h-14 items-center gap-3 rounded-[var(--radius-control)] glass-surface p-3.5 text-sm font-medium text-[var(--status-error)] cursor-pointer"
          >
            <LogOut className="h-5 w-5 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </GlassDialog>
    </div>
  );
}
