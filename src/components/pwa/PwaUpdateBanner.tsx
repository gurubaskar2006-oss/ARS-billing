'use client';

import * as React from 'react';
import { RefreshCw, X } from 'lucide-react';
import { GlassButton } from '@/components/glass';

/**
 * Non-disruptive Service Worker registration & update banner.
 * - Never forces a page reload during an active billing transaction.
 * - Only activates the waiting worker and reloads when the user clicks "Update Now".
 */
export function PwaUpdateBanner() {
  const [waitingWorker, setWaitingWorker] = React.useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    if (process.env.NODE_ENV !== 'production') {
      // Unregister stale service workers in dev so cached chunks never break HMR
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => r.unregister().catch(() => {}));
      });
      if ('caches' in window) {
        caches.keys().then((keys) => keys.forEach((k) => caches.delete(k).catch(() => {})));
      }
      return;
    }

    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        if (reg.waiting) {
          setWaitingWorker(reg.waiting);
        }

        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              setWaitingWorker(newWorker);
              setDismissed(false);
            }
          });
        });
      })
      .catch(() => {});

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  if (!waitingWorker || dismissed) return null;

  const handleUpdateNow = () => {
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-5 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md rounded-2xl border border-[#7A1E24]/30 bg-[var(--bg-elevated)]/95 backdrop-blur-md p-3.5 shadow-xl flex items-center justify-between gap-3"
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          New version ready
        </p>
        <p className="text-xs text-[var(--text-secondary)]">
          Finish your current bill first, then tap Update Now.
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <GlassButton type="button" size="sm" onClick={handleUpdateNow}>
          <RefreshCw className="h-3.5 w-3.5" />
          Update Now
        </GlassButton>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss update notification"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
