'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Search, FileText, Users, PlusCircle, IndianRupee, Package, Boxes, BarChart3, Settings, LayoutDashboard } from 'lucide-react';
import { GlassDialog, GlassInput } from '@/components/glass';

interface SearchResult {
  id: string;
  label: string;
  sublabel?: string;
  href: string;
  category: 'Page' | 'Customer' | 'Invoice';
}

const STATIC_ROUTES: SearchResult[] = [
  { id: 'nav-overview', label: 'Dashboard', href: '/overview', category: 'Page' },
  { id: 'nav-new-bill', label: 'New Bill', href: '/billing/new', category: 'Page' },
  { id: 'nav-products', label: "Today's Onion Rates", href: '/products', category: 'Page' },
  { id: 'nav-customers', label: 'Customers', href: '/customers', category: 'Page' },
  { id: 'nav-payments', label: 'Pending Payments', href: '/payments', category: 'Page' },
  { id: 'nav-inventory', label: 'Onion Stock', href: '/inventory', category: 'Page' },
  { id: 'nav-invoices', label: 'Bill History', href: '/invoices', category: 'Page' },
  { id: 'nav-reports', label: 'Business Reports', href: '/reports', category: 'Page' },
  { id: 'nav-settings', label: 'Shop Settings', href: '/settings', category: 'Page' },
];

export function SearchCommandMenu() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [remoteResults, setRemoteResults] = React.useState<SearchResult[]>([]);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  React.useEffect(() => {
    if (!open || query.trim().length < 2) {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as { results: SearchResult[] };
          setRemoteResults(data.results ?? []);
        }
      } catch {
        // Ignore abort
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const filteredPages = STATIC_ROUTES.filter((r) =>
    r.label.toLowerCase().includes(query.trim().toLowerCase())
  );
  const combined = [...remoteResults, ...filteredPages].slice(0, 10);

  const iconFor = (cat: SearchResult['category'], href: string) => {
    if (cat === 'Customer') return <Users className="h-4 w-4 text-[var(--accent-primary)]" />;
    if (cat === 'Invoice') return <FileText className="h-4 w-4 text-[var(--accent-primary)]" />;
    if (href.includes('billing')) return <PlusCircle className="h-4 w-4" />;
    if (href.includes('payments')) return <IndianRupee className="h-4 w-4" />;
    if (href.includes('products')) return <Package className="h-4 w-4" />;
    if (href.includes('inventory')) return <Boxes className="h-4 w-4" />;
    if (href.includes('reports')) return <BarChart3 className="h-4 w-4" />;
    if (href.includes('settings')) return <Settings className="h-4 w-4" />;
    return <LayoutDashboard className="h-4 w-4" />;
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-10 items-center gap-2 rounded-full glass-surface px-3.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-primary)]/40 transition-colors cursor-pointer"
        aria-label="Global search"
      >
        <Search className="h-4 w-4" />
        <span className="hidden lg:inline">Search customers, bills...</span>
        <kbd className="hidden xl:inline-flex items-center rounded bg-[var(--accent-tint)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--accent-primary)]">
          ⌘K
        </kbd>
      </button>

      <GlassDialog
        open={open}
        onOpenChange={setOpen}
        title="Quick Search"
        description="Jump to any page, customer, or invoice"
      >
        <div className="space-y-3">
          <GlassInput
            autoFocus
            placeholder="Type customer name, mobile, invoice # or page..."
            value={query}
            onChange={(e) => {
              const val = e.target.value;
              setQuery(val);
              if (val.trim().length < 2) setRemoteResults([]);
            }}
            leftIcon={<Search className="h-4 w-4" />}
          />
          <div className="max-h-72 overflow-y-auto divide-y divide-[var(--glass-border)] rounded-[var(--radius-control)] border border-[var(--glass-border)]">
            {combined.length === 0 ? (
              <p className="p-4 text-center text-sm text-[var(--text-muted)]">No matching results</p>
            ) : (
              combined.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setQuery('');
                    router.push(item.href);
                  }}
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left hover:bg-[var(--accent-tint)] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {iconFor(item.category, item.href)}
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate">{item.label}</p>
                      {item.sublabel && (
                        <p className="text-xs text-[var(--text-secondary)] truncate">{item.sublabel}</p>
                      )}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-[var(--accent-tint)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent-primary)]">
                    {item.category}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </GlassDialog>
    </>
  );
}
