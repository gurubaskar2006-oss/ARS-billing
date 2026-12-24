'use client';

import * as React from 'react';
import { toast } from 'sonner';
import { FolderOpen, CheckCircle2, AlertTriangle, RefreshCw, HardDrive } from 'lucide-react';
import { GlassButton, GlassCard } from '@/components/glass';
import {
  clearSavedBillFolder,
  getSavedBillFolderStatus,
  pickBillFolder,
  setAutoSaveEnabled,
  testBillFolderAccess,
  type BillFolderStatus,
} from '@/lib/billing/local-storage';

export function BillStorageCard() {
  const [status, setStatus] = React.useState<BillFolderStatus | null>(null);
  const [busy, setBusy] = React.useState(false);

  const loadStatus = React.useCallback(async () => {
    const s = await getSavedBillFolderStatus();
    setStatus(s);
  }, []);

  React.useEffect(() => {
    let active = true;
    getSavedBillFolderStatus()
      .then((s) => {
        if (active) setStatus(s);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleChooseFolder = async () => {
    setBusy(true);
    try {
      const res = await pickBillFolder();
      if (!res.ok) {
        if (res.error) toast.error(res.error);
        return;
      }
      toast.success(`Bill Folder set to "${res.folderName}".`);
      await loadStatus();
    } finally {
      setBusy(false);
    }
  };

  const handleTestFolder = async () => {
    setBusy(true);
    try {
      const res = await testBillFolderAccess();
      if (res.ok) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
      await loadStatus();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAutoSave = async (checked: boolean) => {
    await setAutoSaveEnabled(checked);
    await loadStatus();
    toast.success(checked ? 'Automatic local bill image saving enabled.' : 'Automatic local saving turned off.');
  };

  const handleClear = async () => {
    await clearSavedBillFolder();
    await loadStatus();
    toast.info('Local Bill Folder cleared. Standard Download remains available.');
  };

  const permBadge = () => {
    if (!status) return null;
    if (!status.supported) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-warning-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-warning)]">
          <AlertTriangle className="h-3.5 w-3.5" />
          Download Fallback Only
        </span>
      );
    }
    if (!status.configured) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-canvas)] border border-[var(--glass-border)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
          Not Configured
        </span>
      );
    }
    if (status.permission === 'granted') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-success-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-success)]">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Connected
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-warning-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-warning)]">
        <AlertTriangle className="h-3.5 w-3.5" />
        Permission Required
      </span>
    );
  };

  return (
    <GlassCard variant="strong" className="p-5 space-y-4 bg-[var(--bg-elevated)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HardDrive className="h-5 w-5 text-[var(--accent-primary)]" />
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            Bill Storage (Zero Cloud Image Cost)
          </h3>
        </div>
        {permBadge()}
      </div>

      <p className="text-xs text-[var(--text-secondary)]">
        Bill PNG images are generated on your device and never permanently uploaded to cloud database storage.
        Choose a local folder (including a synced <strong>Google Drive for desktop</strong> folder) to automatically
        organize bills under <code className="font-mono">TradeFlow Records/Year/Month/</code>.
        Google Drive handles its own cloud sync independently.
      </p>

      {status?.configured && status.folderName && (
        <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--glass-border)] px-3.5 py-2.5 text-xs">
          <span className="text-[var(--text-secondary)]">Current Folder: </span>
          <strong className="text-[var(--text-primary)]">{status.folderName}/TradeFlow Records/</strong>
        </div>
      )}

      {!status?.supported && (
        <div className="rounded-xl bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warning)]">
          Direct folder access requires Chrome or Edge on desktop (HTTPS or localhost). In this browser, bills use the standard Download fallback automatically.
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {status?.supported && (
          <>
            <GlassButton type="button" size="sm" onClick={handleChooseFolder} loading={busy}>
              <FolderOpen className="h-4 w-4" />
              {status.configured ? 'Change Folder' : 'Choose Bill Folder'}
            </GlassButton>
            {status.configured && (
              <>
                <GlassButton type="button" size="sm" variant="outline" onClick={handleTestFolder} loading={busy}>
                  <RefreshCw className="h-4 w-4" />
                  Test Folder Access
                </GlassButton>
                <GlassButton type="button" size="sm" variant="ghost" onClick={handleClear}>
                  Disconnect Folder
                </GlassButton>
              </>
            )}
          </>
        )}
      </div>

      <label className="flex items-center gap-2.5 text-sm cursor-pointer pt-1">
        <input
          type="checkbox"
          checked={status?.autoSaveEnabled ?? false}
          onChange={(e) => void handleToggleAutoSave(e.target.checked)}
          className="h-4 w-4 accent-[var(--accent-primary)]"
        />
        <span>Automatic Save Bill Image to selected local folder after saving a bill</span>
      </label>
    </GlassCard>
  );
}
