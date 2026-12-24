import { formatINR, classifyBalance } from '@/lib/financial/money';
import { toWaMeDigits } from '@/lib/financial/phone';

export interface InvoiceShareSummary {
  businessName: string;
  customerName: string;
  customerPhone: string;
  invoiceNumber: string;
  invoiceTotalPaise: number;
  previousBalancePaise: number;
  amountReceivedPaise: number;
  closingBalancePaise: number;
}

export interface PaymentShareSummary {
  businessName: string;
  customerName: string;
  customerPhone: string;
  receiptNumber: string;
  amountPaise: number;
  previousBalancePaise: number;
  closingBalancePaise: number;
  paymentMethod: string;
}

export function buildInvoiceWhatsAppText(s: InvoiceShareSummary): string {
  const prev = classifyBalance(s.previousBalancePaise);
  const closing = classifyBalance(s.closingBalancePaise);

  const prevLine =
    prev.kind === 'advance'
      ? `Previous advance: ${formatINR(prev.amountPaise)}`
      : `Previous outstanding: ${formatINR(prev.amountPaise)}`;

  const closingLine =
    closing.kind === 'advance'
      ? `Advance credit: ${formatINR(closing.amountPaise)}`
      : closing.kind === 'settled'
        ? `Remaining outstanding: ₹0 (Settled)`
        : `Remaining outstanding: ${formatINR(closing.amountPaise)}`;

  return [
    `Hello ${s.customerName},`,
    ``,
    `Thank you for your purchase from ${s.businessName}.`,
    ``,
    `Invoice: ${s.invoiceNumber}`,
    `Current purchase: ${formatINR(s.invoiceTotalPaise)}`,
    prevLine,
    `Payment received: ${formatINR(s.amountReceivedPaise)}`,
    closingLine,
    ``,
    `Please find your invoice attached.`,
    ``,
    `Thank you for your business.`,
  ].join('\n');
}

export function buildPaymentWhatsAppText(s: PaymentShareSummary): string {
  const closing = classifyBalance(s.closingBalancePaise);
  const closingLine =
    closing.kind === 'advance'
      ? `Advance credit: ${formatINR(closing.amountPaise)}`
      : closing.kind === 'settled'
        ? `Remaining balance: ₹0 (Settled)`
        : `Remaining outstanding: ${formatINR(closing.amountPaise)}`;

  return [
    `Hello ${s.customerName},`,
    ``,
    `Payment receipt from ${s.businessName}:`,
    ``,
    `Receipt: ${s.receiptNumber}`,
    `Amount received: ${formatINR(s.amountPaise)} (${s.paymentMethod.toUpperCase()})`,
    closingLine,
    ``,
    `Thank you for your payment.`,
  ].join('\n');
}

export function buildWaMeUrl(phone: string, message: string): string {
  const digits = toWaMeDigits(phone);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/**
 * Client-side Web Share API check & invocation for PNG bill images.
 * Returns 'shared' if native share sheet was opened with PNG image file(s),
 * 'fallback_needed' if browser doesn't support file sharing.
 */
export async function shareImagesViaWebShare(params: {
  blobs: Array<{ blob: Blob; filename: string }>;
  title: string;
  text: string;
}): Promise<'shared' | 'fallback_needed' | 'cancelled'> {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
    return 'fallback_needed';
  }

  const files = params.blobs.map(
    (entry) => new File([entry.blob], entry.filename, { type: 'image/png' })
  );
  const shareData: ShareData = {
    files,
    title: params.title,
    text: params.text,
  };

  if (!navigator.canShare({ files })) {
    return 'fallback_needed';
  }

  try {
    await navigator.share(shareData);
    return 'shared';
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'fallback_needed';
  }
}

/**
 * Phase A — Client-side Web Share API check & invocation
 * Returns 'shared' if native share sheet was opened with PDF file,
 * 'fallback_needed' if browser doesn't support file sharing.
 */
export async function sharePdfViaWebShare(params: {
  pdfBlob: Blob;
  filename: string;
  title: string;
  text: string;
}): Promise<'shared' | 'fallback_needed' | 'cancelled'> {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
    return 'fallback_needed';
  }

  const file = new File([params.pdfBlob], params.filename, { type: 'application/pdf' });
  const shareData: ShareData = {
    files: [file],
    title: params.title,
    text: params.text,
  };

  if (!navigator.canShare({ files: [file] })) {
    return 'fallback_needed';
  }

  try {
    await navigator.share(shareData);
    return 'shared';
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'fallback_needed';
  }
}

// ============================================================================
// Phase B — Official WhatsApp Cloud API Provider Boundary (Server-Only Usage)
// ============================================================================

export interface CloudApiSendDocumentParams {
  toPhone: string;
  templateName: string;
  languageCode?: string;
  mediaId: string;
  filename: string;
  bodyParameters: string[];
}

export interface CloudApiResult {
  ok: boolean;
  providerMessageId?: string;
  error?: string;
  disabled?: boolean;
}

export interface WhatsAppCloudProvider {
  isConfigured(): boolean;
  uploadMedia(pdfBuffer: Buffer, filename: string): Promise<{ ok: boolean; mediaId?: string; error?: string }>;
  sendTemplateDocumentMessage(params: CloudApiSendDocumentParams): Promise<CloudApiResult>;
}

export class MetaWhatsAppCloudProvider implements WhatsAppCloudProvider {
  private readonly accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  private readonly phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  private readonly apiVersion = 'v21.0';

  isConfigured(): boolean {
    return Boolean(this.accessToken && this.phoneNumberId);
  }

  async uploadMedia(pdfBuffer: Buffer, filename: string): Promise<{ ok: boolean; mediaId?: string; error?: string }> {
    if (!this.isConfigured()) {
      return { ok: false, error: 'WhatsApp Cloud API credentials are not configured' };
    }

    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', 'application/pdf');
    form.append('file', new Blob([new Uint8Array(pdfBuffer)], { type: 'application/pdf' }), filename);

    const res = await fetch(`https://graph.facebook.com/${this.apiVersion}/${this.phoneNumberId}/media`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.accessToken}` },
      body: form,
    });

    if (!res.ok) {
      const errText = await res.text();
      return { ok: false, error: `Media upload failed (${res.status}): ${errText}` };
    }

    const data = (await res.json()) as { id?: string };
    return { ok: true, mediaId: data.id };
  }

  async sendTemplateDocumentMessage(params: CloudApiSendDocumentParams): Promise<CloudApiResult> {
    if (!this.isConfigured()) {
      return { ok: false, disabled: true, error: 'WhatsApp Cloud API credentials are not configured' };
    }

    const payload = {
      messaging_product: 'whatsapp',
      to: toWaMeDigits(params.toPhone),
      type: 'template',
      template: {
        name: params.templateName,
        language: { code: params.languageCode ?? 'en' },
        components: [
          {
            type: 'header',
            parameters: [
              {
                type: 'document',
                document: { id: params.mediaId, filename: params.filename },
              },
            ],
          },
          {
            type: 'body',
            parameters: params.bodyParameters.map((text) => ({ type: 'text', text })),
          },
        ],
      },
    };

    const res = await fetch(`https://graph.facebook.com/${this.apiVersion}/${this.phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text();
      return { ok: false, error: `Cloud API send failed (${res.status}): ${errText}` };
    }

    const data = (await res.json()) as { messages?: Array<{ id: string }> };
    return { ok: true, providerMessageId: data.messages?.[0]?.id };
  }
}

export const whatsAppCloudProvider = new MetaWhatsAppCloudProvider();
