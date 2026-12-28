'use client';

/**
 * Safely clears Cache Storage on logout without breaking unsaved browser preferences.
 * Never deletes IndexedDB offline drafts here so owners do not lose unposted local drafts
 * if they sign out accidentally while offline.
 */
export async function clearSessionCachesOnLogout(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_CACHES' });
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
    }
  } catch {
    // Non-fatal: continue logout cleanly
  }
}
