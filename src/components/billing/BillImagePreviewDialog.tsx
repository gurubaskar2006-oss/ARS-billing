'use client';

import * as React from 'react';
import { toast } from 'sonner';
import {
  Download,
  Share2,
  Printer,
  CheckCircle2,
  PlusCircle,
  FileText,
  Loader2,
  HardDrive,
  Copy,
  Eye,
  ZoomIn,
  ZoomOut,
  AlertTriangle,
} from 'lucide-react';
import { GlassButton, GlassDialog } from '@/components/glass';
import {
  generateBillPngImages,
  type BillImageData,
  type GeneratedBillImagePart,
} from '@/lib/billing/bill-image';
import {
  getAutoSaveEnabled,
  saveBlobToLocalFolder,
  type LocalRecordCategory,
} from '@/lib/billing/local-storage';
import { maskPhoneNumber } from '@/lib/billing/filename';
import { formatINR } from '@/lib/financial/money';
import { buildInvoiceWhatsAppText, buildWaMeUrl, shareImagesViaWebShare } from '@/lib/whatsapp/provider';
import type { BillLayout } from '@/types/database';

type LocalSaveStatus = 'idle' | 'saving' | 'saved' | 'permission_required' | 'error';

export function BillImagePreviewDialog({
  open,
  onOpenChange,
  billData,
  invoiceId,
  onDone,
  onCreateNew,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  billData: BillImageData | null;
  invoiceId?: string | null;
  onDone?: () => void;
  onCreateNew?: () => void;
}) {
  const defaultLayout: BillLayout =
    billData?.billType === 'function' ? 'full_catalogue' : billData?.layout ?? 'compact';
  const [parts, setParts] = React.useState<GeneratedBillImagePart[]>([]);
  const [generating, setGenerating] = React.useState(false);
  const [showFullPreview, setShowFullPreview] = React.useState(false);
  const [zoomed, setZoomed] = React.useState(false);
  const [copying, setCopying] = React.useState(false);
  const [localSaveState, setLocalSaveState] = React.useState<{
    status: LocalSaveStatus;
    message?: string;
  }>({ status: 'idle' });
  const autoSavedRef = React.useRef<string | null>(null);

  const savePartsLocally = React.useCallback(
    async (
      generated: GeneratedBillImagePart[],
      data: BillImageData,
      requestPermissionIfNeeded: boolean
    ) => {
      setLocalSaveState({ status: 'saving', message: 'Saving bill image...' });
      const category: LocalRecordCategory =
        data.billType === 'function' ? 'Function Bills' : 'Onion Bills';
      let lastPath = '';
      for (const part of generated) {
        const res = await saveBlobToLocalFolder({
          blob: part.blob,
          filename: part.filename,
          category,
          isoDate: data.issuedAt,
          requestPermissionIfNeeded,
        });
        if (!res.ok) {
          if (res.skippedReason === 'permission_denied') {
            setLocalSaveState({
              status: 'permission_required',
              message: 'Folder permission required',
            });
          } else {
            setLocalSaveState({
              status: 'error',
              message: res.error ?? 'Local save failed — Retry',
            });
          }
          return false;
        }
        lastPath = res.savedPath ?? part.filename;
      }
      setLocalSaveState({
        status: 'saved',
        message: `Saved to local folder (${lastPath})`,
      });
      return true;
    },
    []
  );

  React.useEffect(() => {
    if (!open || !billData) return;
    let cancelled = false;
    const run = async () => {
      setGenerating(true);
      setShowFullPreview(false);
      setZoomed(false);
      setLocalSaveState({ status: 'idle' });
      try {
        const res = await generateBillPngImages({ ...billData, layout: defaultLayout });
        if (cancelled) return;
        setParts(res);
        // Auto-save to local folder once per unique posted invoice number
        const saveKey = `${billData.billNumber}-${defaultLayout}`;
        if (billData.billNumber !== 'DRAFT' && autoSavedRef.current !== saveKey) {
          const autoSave = await getAutoSaveEnabled();
          if (autoSave && !cancelled) {
            autoSavedRef.current = saveKey;
            await savePartsLocally(res, billData, false);
          }
        }
      } catch {
        if (!cancelled) toast.error('Could not generate the bill image. Please try again.');
      } finally {
        if (!cancelled) setGenerating(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [open, billData, defaultLayout, savePartsLocally]);

  const activePart = parts[0] ?? null;

  const handleSaveImages = React.useCallback(() => {
    if (parts.length === 0) return;
    for (const part of parts) {
      const a = document.createElement('a');
      a.href = part.dataUrl;
      a.download = part.filename;
      a.click();
    }
    toast.success(`Downloaded ${parts[0].filename}`);
  }, [parts]);

  const tryCopyImageToClipboard = React.useCallback(async (blob: Blob): Promise<boolean> => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.clipboard?.write ||
      typeof ClipboardItem === 'undefined'
    ) {
      return false;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleCopyImage = React.useCallback(async () => {
    if (!activePart) return;
    setCopying(true);
    try {
      const copied = await tryCopyImageToClipboard(activePart.blob);
      if (copied) {
        toast.success('Bill image copied! Press Ctrl+V inside WhatsApp to paste it.');
      } else {
        toast.info('Clipboard image copy is not supported here. Use Save Image (PNG).');
      }
    } finally {
      setCopying(false);
    }
  }, [activePart, tryCopyImageToClipboard]);

  const handleShareWhatsApp = React.useCallback(async () => {
    if (!billData || parts.length === 0) return;

    const text = buildInvoiceWhatsAppText({
      businessName: billData.businessName,
      customerName: billData.customerName,
      customerPhone: billData.customerPhone ?? '',
      invoiceNumber: billData.billNumber,
      invoiceTotalPaise: billData.invoiceTotalPaise,
      previousBalancePaise: billData.previousBalancePaise ?? 0,
      amountReceivedPaise: billData.amountReceivedPaise ?? 0,
      closingBalancePaise: billData.closingBalancePaise ?? 0,
    });

    // Mobile native share sheet (does not claim recipient auto-selection)
    const result = await shareImagesViaWebShare({
      blobs: parts.map((p) => ({ blob: p.blob, filename: p.filename })),
      title: `Bill ${billData.billNumber}`,
      text,
    });

    if (result === 'shared') {
      toast.success('Share sheet opened with your bill PNG. Choose the recipient in WhatsApp.');
      return;
    }
    if (result === 'cancelled') return;

    // Desktop workflow: copy image to clipboard if possible + download if not auto-saved
    const copied = activePart ? await tryCopyImageToClipboard(activePart.blob) : false;
    if (localSaveState.status !== 'saved') {
      handleSaveImages();
    }

    toast.info(
      copied
        ? 'Image copied & ready! Paste (Ctrl+V) in the WhatsApp chat that just opened.'
        : 'Bill PNG downloaded. Please attach the saved image manually inside WhatsApp.',
      { duration: 6500 }
    );

    if (billData.customerPhone) {
      window.open(buildWaMeUrl(billData.customerPhone, text), '_blank', 'noopener,noreferrer');
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    }
  }, [billData, parts, activePart, localSaveState.status, tryCopyImageToClipboard, handleSaveImages]);

  const handlePrint = () => {
    if (parts.length === 0) return;
    const win = window.open('', '_blank', 'width=900,height=1000');
    if (!win) {
      toast.error('Please allow pop-ups to print the bill.');
      return;
    }
    const imgsHtml = parts
      .map(
        (p) =>
          `<div style="page-break-after: always; text-align: center;"><img src="${p.dataUrl}" style="max-width: 100%; height: auto;" /></div>`
      )
      .join('');
    win.document.write(
      `<!DOCTYPE html><html><head><title>Bill ${billData?.billNumber ?? ''}</title></head><body style="margin:0;padding:16px;background:#fff;">${imgsHtml}<script>window.onload=function(){window.print();}</script></body></html>`
    );
    win.document.close();
  };

  // Keyboard shortcuts while completion dialog is open: F9 (WhatsApp), Ctrl+Enter (New Bill)
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        e.preventDefault();
        if (!generating && parts.length > 0) void handleShareWhatsApp();
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (onCreateNew) onCreateNew();
        else onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, generating, parts.length, handleShareWhatsApp, onCreateNew, onOpenChange]);

  const totalPaise = billData?.invoiceTotalPaise ?? 0;
  const receivedPaise = billData?.amountReceivedPaise ?? 0;
  const closingPaise = billData?.closingBalancePaise ?? Math.max(0, totalPaise - receivedPaise);

  return (
    <GlassDialog
      open={open}
      onOpenChange={onOpenChange}
      title={billData?.billNumber === 'DRAFT' ? 'Offline Draft Saved' : 'Bill Saved Successfully'}
      description={billData ? `${billData.billNumber} · ${billData.customerName}` : undefined}
      maxWidthClass={showFullPreview ? 'max-w-4xl' : 'max-w-xl'}
    >
      <div className="space-y-4">
        {/* Compact Completion Summary (fits on screen with zero scrolling) */}
        {billData && (
          <div className="rounded-xl border border-[var(--accent-primary)]/25 bg-[var(--bg-canvas)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold text-sm">
                <CheckCircle2 className="h-5 w-5" />
                <span>{billData.billNumber}</span>
              </div>
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {billData.customerName} · {maskPhoneNumber(billData.customerPhone)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--glass-border)] p-2.5">
                <p className="text-[11px] text-[var(--text-secondary)]">Bill Total</p>
                <p className="text-base font-bold text-[var(--text-primary)] tabular-nums">
                  {formatINR(totalPaise)}
                </p>
              </div>
              <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--glass-border)] p-2.5">
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">Received</p>
                <p className="text-base font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {formatINR(receivedPaise)}
                </p>
              </div>
              <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--glass-border)] p-2.5">
                <p className="text-[11px] text-red-700 dark:text-red-400">Pending</p>
                <p className="text-base font-bold text-red-700 dark:text-red-400 tabular-nums">
                  {formatINR(Math.abs(closingPaise))}
                  {closingPaise < 0 ? ' Adv' : ''}
                </p>
              </div>
            </div>

            {/* Honest Local Image Saving Status */}
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium ${
                localSaveState.status === 'saved'
                  ? 'bg-[var(--status-success-bg)] text-[var(--status-success)]'
                  : localSaveState.status === 'permission_required' || localSaveState.status === 'error'
                    ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]'
                    : 'bg-[var(--bg-elevated)] border border-[var(--glass-border)] text-[var(--text-secondary)]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                {generating || localSaveState.status === 'saving' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : localSaveState.status === 'permission_required' || localSaveState.status === 'error' ? (
                  <AlertTriangle className="h-3.5 w-3.5" />
                ) : (
                  <HardDrive className="h-3.5 w-3.5" />
                )}
                {generating
                  ? 'Preparing bill PNG image...'
                  : localSaveState.status === 'idle'
                    ? activePart
                      ? `Ready: ${activePart.filename}`
                      : 'Preparing image...'
                    : localSaveState.message}
              </span>
              {(localSaveState.status === 'permission_required' || localSaveState.status === 'error') &&
                parts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void savePartsLocally(parts, billData, true)}
                    className="font-bold underline cursor-pointer"
                  >
                    Retry
                  </button>
                )}
            </div>
          </div>
        )}

        {/* Optional Expandable Full Bill Preview (fit-to-screen with zoom) */}
        {showFullPreview && activePart && (
          <div className="space-y-2">
            <div className="flex justify-end">
              <GlassButton size="sm" variant="ghost" onClick={() => setZoomed((z) => !z)}>
                {zoomed ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
                {zoomed ? 'Fit to Screen' : 'Zoom In'}
              </GlassButton>
            </div>
            <div className="rounded-xl border border-[var(--glass-border)] bg-neutral-100 p-2 max-h-[52vh] overflow-auto flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activePart.dataUrl}
                alt={`Bill ${billData?.billNumber ?? ''} preview`}
                className={zoomed ? 'max-w-none w-[1200px] bg-white rounded shadow' : 'max-h-[48vh] w-auto bg-white rounded shadow'}
              />
            </div>
          </div>
        )}

        {/* 3 Prominent Primary Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <GlassButton
            size="lg"
            className="w-full min-h-12 font-bold"
            onClick={() => void handleShareWhatsApp()}
            disabled={generating || parts.length === 0}
          >
            <Share2 className="h-4.5 w-4.5" />
            <span>Share on WhatsApp</span>
            <kbd className="hidden sm:inline ml-1 rounded bg-white/20 px-1.5 py-0.5 text-[10px]">F9</kbd>
          </GlassButton>

          <GlassButton
            size="lg"
            variant="outline"
            className="w-full min-h-12 font-bold"
            onClick={() => {
              if (onCreateNew) onCreateNew();
              else {
                onOpenChange(false);
                onDone?.();
              }
            }}
          >
            <PlusCircle className="h-4.5 w-4.5" />
            <span>New Bill</span>
          </GlassButton>

          <GlassButton
            size="lg"
            variant="glass"
            className="w-full min-h-12 font-semibold"
            onClick={() => setShowFullPreview((v) => !v)}
            disabled={generating || !activePart}
          >
            <Eye className="h-4.5 w-4.5" />
            <span>{showFullPreview ? 'Hide Preview' : 'View Bill'}</span>
          </GlassButton>
        </div>

        {/* Secondary Actions Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--glass-border)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <GlassButton
              size="sm"
              variant="ghost"
              loading={copying}
              onClick={() => void handleCopyImage()}
              disabled={generating || !activePart}
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Image
            </GlassButton>
            <GlassButton
              size="sm"
              variant="ghost"
              onClick={handleSaveImages}
              disabled={generating || parts.length === 0}
            >
              <Download className="h-3.5 w-3.5" />
              Save PNG
            </GlassButton>
            <GlassButton
              size="sm"
              variant="ghost"
              onClick={handlePrint}
              disabled={generating || parts.length === 0}
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </GlassButton>
            {invoiceId && (
              <a href={`/api/pdf/invoice/${invoiceId}`} target="_blank" rel="noreferrer">
                <GlassButton size="sm" variant="ghost">
                  <FileText className="h-3.5 w-3.5" />
                  Optional PDF
                </GlassButton>
              </a>
            )}
          </div>

          <GlassButton
            size="sm"
            variant="ghost"
            onClick={() => {
              onOpenChange(false);
              onDone?.();
            }}
          >
            Close
          </GlassButton>
        </div>
      </div>
    </GlassDialog>
  );
}
