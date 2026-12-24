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
  ChevronLeft,
  ChevronRight,
  Loader2,
  LayoutList,
  HardDrive,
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
import { buildInvoiceWhatsAppText, buildWaMeUrl, shareImagesViaWebShare } from '@/lib/whatsapp/provider';
import type { BillLayout } from '@/types/database';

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
  const [layoutOverride, setLayoutOverride] = React.useState<BillLayout | null>(null);
  const layout: BillLayout = layoutOverride ?? defaultLayout;
  const [parts, setParts] = React.useState<GeneratedBillImagePart[]>([]);
  const [activeIdx, setActiveIdx] = React.useState(0);
  const [generating, setGenerating] = React.useState(false);
  const [localSaveState, setLocalSaveState] = React.useState<{
    status: 'idle' | 'saved' | 'error';
    message?: string;
  }>({ status: 'idle' });
  const autoSavedRef = React.useRef<string | null>(null);

  const setLayout = React.useCallback((next: BillLayout) => {
    setLayoutOverride(next);
  }, []);

  const savePartsLocally = React.useCallback(
    async (
      generated: GeneratedBillImagePart[],
      data: BillImageData,
      requestPermissionIfNeeded: boolean
    ) => {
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
          setLocalSaveState({
            status: 'error',
            message: res.error ?? 'Could not save to local folder. Use Save Image below.',
          });
          return;
        }
        lastPath = res.savedPath ?? part.filename;
      }
      setLocalSaveState({
        status: 'saved',
        message: `Saved locally to ${lastPath}`,
      });
    },
    []
  );

  React.useEffect(() => {
    if (!open || !billData) return;
    let cancelled = false;
    const run = async () => {
      setGenerating(true);
      setActiveIdx(0);
      setLocalSaveState({ status: 'idle' });
      try {
        const res = await generateBillPngImages({ ...billData, layout });
        if (cancelled) return;
        setParts(res);
        // Auto-save to local folder once per unique posted bill number
        const saveKey = `${billData.billNumber}-${layout}`;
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
  }, [open, billData, layout, savePartsLocally]);

  const activePart = parts[activeIdx] ?? null;

  const handleSaveImages = () => {
    if (parts.length === 0) return;
    for (const part of parts) {
      const a = document.createElement('a');
      a.href = part.dataUrl;
      a.download = part.filename;
      a.click();
    }
    toast.success(
      parts.length > 1
        ? `Saved ${parts.length} PNG bill images.`
        : `Saved ${parts[0].filename}`
    );
  };

  const handleShareWhatsApp = async () => {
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

    const result = await shareImagesViaWebShare({
      blobs: parts.map((p) => ({ blob: p.blob, filename: p.filename })),
      title: `Bill ${billData.billNumber}`,
      text,
    });

    if (result === 'shared') {
      toast.success('Share sheet opened with your PNG bill image.');
      return;
    }
    if (result === 'cancelled') return;

    // Desktop fallback: honestly download PNG + open WhatsApp chat
    handleSaveImages();
    toast.info('Image downloaded. Please attach the saved PNG inside WhatsApp to send it.', {
      duration: 6000,
    });
    if (billData.customerPhone) {
      window.open(buildWaMeUrl(billData.customerPhone, text), '_blank', 'noopener,noreferrer');
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    }
  };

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

  return (
    <GlassDialog
      open={open}
      onOpenChange={onOpenChange}
      title={billData ? `Bill Ready — ${billData.billNumber}` : 'Bill Image Preview'}
      description="High-quality PNG image ready to share directly on WhatsApp."
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Optional layout switcher only for non-function bills if catalogue provided */}
        {billData?.billType !== 'function' && billData?.catalogueItems && billData.catalogueItems.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--glass-border)] p-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] px-1">
              <LayoutList className="h-3.5 w-3.5" />
              Bill Layout:
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setLayout('compact')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  layout === 'compact'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--accent-tint)]'
                }`}
              >
                Purchased Items Only
              </button>
              <button
                type="button"
                onClick={() => setLayout('full_catalogue')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  layout === 'full_catalogue'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--accent-tint)]'
                }`}
              >
                Full Catalogue Format
              </button>
            </div>
          </div>
        )}

        {/* Preview Area */}
        <div className="rounded-xl border border-[var(--glass-border)] bg-neutral-100 p-3 max-h-[55vh] overflow-auto flex flex-col items-center justify-center min-h-[240px]">
          {generating ? (
            <div className="flex flex-col items-center gap-2 py-12 text-[var(--text-secondary)]">
              <Loader2 className="h-7 w-7 animate-spin text-[var(--accent-primary)]" />
              <p className="text-sm font-medium">Creating crisp PNG bill image...</p>
            </div>
          ) : activePart ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={activePart.dataUrl}
              alt={`Bill ${billData?.billNumber ?? ''} preview`}
              className="max-w-full rounded-lg shadow-md bg-white"
            />
          ) : (
            <p className="text-sm text-[var(--text-secondary)]">Unable to render preview.</p>
          )}
        </div>

        {/* Multi-part Pagination */}
        {parts.length > 1 && (
          <div className="flex items-center justify-center gap-3 text-xs font-semibold">
            <GlassButton
              size="sm"
              variant="outline"
              disabled={activeIdx === 0}
              onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft className="h-4 w-4" />
              Prev Part
            </GlassButton>
            <span className="text-[var(--text-primary)]">
              Image {activeIdx + 1} of {parts.length}
            </span>
            <GlassButton
              size="sm"
              variant="outline"
              disabled={activeIdx === parts.length - 1}
              onClick={() => setActiveIdx((i) => Math.min(parts.length - 1, i + 1))}
            >
              Next Part
              <ChevronRight className="h-4 w-4" />
            </GlassButton>
          </div>
        )}

        {/* Local Folder Save Status / Retry */}
        {localSaveState.status !== 'idle' && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs ${
              localSaveState.status === 'saved'
                ? 'bg-[var(--status-success-bg)] text-[var(--status-success)]'
                : 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              <HardDrive className="h-3.5 w-3.5 shrink-0" />
              {localSaveState.message}
            </span>
            {localSaveState.status === 'error' && billData && parts.length > 0 && (
              <button
                type="button"
                onClick={() => void savePartsLocally(parts, billData, true)}
                className="font-bold underline cursor-pointer"
              >
                Retry Local Save
              </button>
            )}
          </div>
        )}

        {/* Primary Action Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <GlassButton
            size="lg"
            className="w-full min-h-12 text-base font-semibold"
            onClick={handleShareWhatsApp}
            disabled={generating || parts.length === 0}
          >
            <Share2 className="h-5 w-5" />
            Share on WhatsApp
          </GlassButton>

          <GlassButton
            size="lg"
            variant="outline"
            className="w-full min-h-12 text-base font-semibold"
            onClick={handleSaveImages}
            disabled={generating || parts.length === 0}
          >
            <Download className="h-5 w-5" />
            Save Image{parts.length > 1 ? `s (${parts.length})` : ' (PNG)'}
          </GlassButton>
        </div>

        {/* Secondary Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--glass-border)]">
          <div className="flex flex-wrap items-center gap-2">
            <GlassButton
              size="sm"
              variant="ghost"
              onClick={handlePrint}
              disabled={generating || parts.length === 0}
            >
              <Printer className="h-4 w-4" />
              Print Bill
            </GlassButton>
            {invoiceId && (
              <a href={`/api/pdf/invoice/${invoiceId}`} target="_blank" rel="noreferrer">
                <GlassButton size="sm" variant="ghost">
                  <FileText className="h-4 w-4" />
                  Optional PDF
                </GlassButton>
              </a>
            )}
          </div>

          <div className="flex items-center gap-2">
            {onCreateNew && (
              <GlassButton size="sm" variant="glass" onClick={onCreateNew}>
                <PlusCircle className="h-4 w-4" />
                Create New Bill
              </GlassButton>
            )}
            <GlassButton
              size="sm"
              variant="glass"
              onClick={() => {
                onOpenChange(false);
                onDone?.();
              }}
            >
              <CheckCircle2 className="h-4 w-4" />
              Done
            </GlassButton>
          </div>
        </div>
      </div>
    </GlassDialog>
  );
}
