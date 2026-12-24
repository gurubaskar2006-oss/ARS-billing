'use client';

import * as React from 'react';
import { toast } from 'sonner';
import { Download, Upload, ShieldCheck, CheckCircle2, AlertTriangle } from 'lucide-react';
import { GlassButton, GlassCard } from '@/components/glass';
import { saveBlobToLocalFolder } from '@/lib/billing/local-storage';

interface DryRunPreview {
  backupVersion: string;
  schemaVersion: string;
  exportedAt: string;
  integrityValid: boolean | null;
  counts: Record<string, number>;
}

export function BackupRestoreCard() {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [downloading, setDownloading] = React.useState(false);
  const [validating, setValidating] = React.useState(false);
  const [restoring, setRestoring] = React.useState(false);
  const [rawBackup, setRawBackup] = React.useState<unknown>(null);
  const [preview, setPreview] = React.useState<DryRunPreview | null>(null);
  const [confirmed, setConfirmed] = React.useState(false);

  const handleDownloadBackup = async () => {
    setDownloading(true);
    try {
      const res = await fetch('/api/export');
      if (!res.ok) {
        toast.error('Could not create backup. Please try again.');
        return;
      }
      const blob = await res.blob();
      const dateTag = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `tradeflow-backup-${dateTag}.json`;

      // Try saving to configured local folder first; always offer download fallback
      const localRes = await saveBlobToLocalFolder({
        blob,
        filename,
        category: 'Database Backups',
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);

      toast.success(
        localRes.ok
          ? `Backup downloaded and saved locally to ${localRes.savedPath}`
          : 'Complete JSON backup downloaded safely.'
      );
    } catch {
      toast.error('Network error while exporting backup.');
    } finally {
      setDownloading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPreview(null);
    setConfirmed(false);
    setValidating(true);
    try {
      const text = await file.text();
      const json = JSON.parse(text) as unknown;
      setRawBackup(json);

      const res = await fetch('/api/backup/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ backup: json, dryRun: true }),
      });
      const data = (await res.json()) as DryRunPreview & { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? 'Backup file validation failed.');
        setRawBackup(null);
        return;
      }
      setPreview(data);
      toast.success('Backup verified! Review the preview below before restoring.');
    } catch {
      toast.error('Could not read backup JSON file.');
      setRawBackup(null);
    } finally {
      setValidating(false);
      e.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!rawBackup || !confirmed) return;
    setRestoring(true);
    try {
      const res = await fetch('/api/backup/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ backup: rawBackup, dryRun: false, confirmed: true }),
      });
      const data = (await res.json()) as { error?: string; restored?: boolean };
      if (!res.ok) {
        toast.error(data.error ?? 'Restore failed. No existing records were deleted.');
        return;
      }
      toast.success('Missing records restored safely without overwriting existing financial entries.');
      setPreview(null);
      setRawBackup(null);
      setConfirmed(false);
    } catch {
      toast.error('Network error while restoring backup.');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <GlassCard variant="strong" className="p-5 space-y-4 bg-[var(--bg-elevated)]">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-[var(--accent-primary)]" />
        <h3 className="text-base font-semibold text-[var(--text-primary)]">
          Complete Backup &amp; Safe Recovery
        </h3>
      </div>
      <p className="text-xs text-[var(--text-secondary)]">
        Exports all business records (customers, products, invoices, line items, payments, ledger,
        inventory movements, price history, and sequences) with a SHA-256 integrity checksum.
        Never contains passwords, API keys, or secrets. Restoration only adds missing records and
        never silently deletes production financial data.
      </p>

      <div className="flex flex-wrap gap-2.5">
        <GlassButton type="button" size="sm" onClick={handleDownloadBackup} loading={downloading}>
          <Download className="h-4 w-4" />
          Download Full Backup (JSON)
        </GlassButton>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={handleFileChange}
        />
        <GlassButton
          type="button"
          size="sm"
          variant="outline"
          loading={validating}
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload className="h-4 w-4" />
          Select Backup to Validate / Restore
        </GlassButton>
      </div>

      {preview && (
        <div className="rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--bg-canvas)] p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[var(--text-primary)]">
              Dry-Run Preview — Backup v{preview.backupVersion} (Schema {preview.schemaVersion})
            </span>
            {preview.integrityValid === true ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-success-bg)] px-2.5 py-0.5 font-semibold text-[var(--status-success)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Checksum Valid
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-warning-bg)] px-2.5 py-0.5 font-semibold text-[var(--status-warning)]">
                <AlertTriangle className="h-3.5 w-3.5" />
                No Checksum (Legacy)
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
            {Object.entries(preview.counts).map(([table, count]) => (
              <div key={table} className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--glass-border)] p-2">
                <p className="text-[10px] uppercase text-[var(--text-muted)] truncate">{table}</p>
                <p className="text-sm font-bold text-[var(--text-primary)]">{count}</p>
              </div>
            ))}
          </div>

          <label className="flex items-center gap-2 cursor-pointer pt-1 text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent-primary)]"
            />
            <span>I confirm I want to safely restore missing records from this verified backup.</span>
          </label>

          <div className="flex gap-2">
            <GlassButton
              type="button"
              size="sm"
              disabled={!confirmed}
              loading={restoring}
              onClick={handleConfirmRestore}
            >
              Restore Missing Records
            </GlassButton>
            <GlassButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setPreview(null);
                setRawBackup(null);
                setConfirmed(false);
              }}
            >
              Cancel
            </GlassButton>
          </div>
        </div>
      )}
    </GlassCard>
  );
}
