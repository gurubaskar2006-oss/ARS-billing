/**
 * Immutable Bill Image Filename Formatter (Asia/Kolkata timezone)
 *
 * Exact format:
 *   CustomerName_DD-MM-YYYY_hh-mm-ss-AM-PM_InvoiceNumber.png
 * Example:
 *   Ramesh_26-12-2026_02-17-13-PM_ON-000002.png
 *
 * - Uses the ORIGINAL invoice creation timestamp in Asia/Kolkata.
 * - Sanitizes Windows-incompatible filename characters (< > : " / \ | ? *).
 * - Preserves valid Tamil Unicode characters.
 */

export function sanitizeFilenameSegment(raw: string, fallback = 'Customer'): string {
  const cleaned = raw
    .trim()
    // Remove Windows-forbidden & control characters while preserving Tamil Unicode
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '');

  return cleaned ? cleaned.slice(0, 60) : fallback;
}

export function formatIstFilenameTimestamp(isoDate: string): string {
  const parsed = new Date(isoDate);
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;

  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  const day = get('day');
  const month = get('month');
  const year = get('year');
  const hour = get('hour').padStart(2, '0');
  const minute = get('minute').padStart(2, '0');
  const second = get('second').padStart(2, '0');
  const dayPeriod = (get('dayPeriod') || 'AM').toUpperCase();

  return `${day}-${month}-${year}_${hour}-${minute}-${second}-${dayPeriod}`;
}

export function buildBillFilename(params: {
  customerName: string;
  issuedAt: string;
  invoiceNumber: string;
  partNumber?: number;
  totalParts?: number;
}): string {
  const safeCustomer = sanitizeFilenameSegment(params.customerName, 'Customer');
  const safeTimestamp = formatIstFilenameTimestamp(params.issuedAt);
  const safeInvoiceNo = sanitizeFilenameSegment(params.invoiceNumber, 'BILL');
  const partSuffix =
    params.totalParts && params.totalParts > 1 && params.partNumber
      ? `_Part${params.partNumber}of${params.totalParts}`
      : '';

  return `${safeCustomer}_${safeTimestamp}_${safeInvoiceNo}${partSuffix}.png`;
}

export function maskPhoneNumber(phone?: string | null): string {
  if (!phone || !phone.trim()) return 'No phone number';
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 6) return phone.trim();
  const last4 = digits.slice(-4);
  if (digits.length >= 10) {
    const prefix = digits.startsWith('91') && digits.length === 12 ? '+91 ' : '';
    return `${prefix}••••• •${last4}`;
  }
  return `••••${last4}`;
}

export function formatUnitLabel(unit: string): string {
  const trimmed = unit.trim();
  if (!trimmed) return '';
  return trimmed
    .split(/\s+/)
    .map((word) => {
      const lower = word.toLowerCase();
      if (lower === 'kg') return 'Kg';
      if (lower === 'kgs') return 'Kg';
      if (lower === 'gm' || lower === 'g') return 'Gram';
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}
