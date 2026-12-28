'use client';

import * as React from 'react';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { GlassButton } from '@/components/glass';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

/**
 * Compact PWA Install Button for Chrome & Edge on Windows.
 * - Hidden automatically when already running in standalone desktop window.
 * - Shown only when the browser fires `beforeinstallprompt`.
 */
export function PwaInstallButton() {
  const [deferredPrompt, setDeferredPrompt] = React.useState<BeforeInstallPromptEvent | null>(null);
  const [installing, setInstalling] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isStandalone) return;

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      toast.success('ARS Garden Billing installed on this device!');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (!deferredPrompt) return null;

  const handleInstall = async () => {
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredPrompt(null);
      }
    } catch {
      toast.error('Could not open install prompt. Use your browser menu → Install app.');
    } finally {
      setInstalling(false);
    }
  };

  return (
    <GlassButton
      type="button"
      size="sm"
      variant="outline"
      onClick={() => void handleInstall()}
      loading={installing}
      title="Install ARS Garden Billing on your desktop"
      className="hidden sm:inline-flex min-h-10 rounded-full px-3.5"
    >
      <Download className="h-4 w-4" />
      <span className="hidden md:inline">Install App</span>
    </GlassButton>
  );
}
