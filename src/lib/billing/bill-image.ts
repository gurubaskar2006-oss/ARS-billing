'use client';

/**
 * Traditional High-Resolution A4 Portrait PNG Bill Generator (HTML5 Canvas)
 *
 * - Marriage & Function Bills (default):
 *   2480 × 3508 px A4 portrait matching the client's physical reference sheet:
 *     • Left column:  Products  1–47
 *     • Right column: Products 48–52, "CHINESE ITEMS" heading, 53–71,
 *                     "FRUITS" heading, 72–80 (+ extra purchased items if any)
 *     • Dark navy-blue headers (#1B365D), thin crisp grid lines, pure white background
 *     • Blank Qty / Rate / Amount for unpurchased items (NEVER zeros)
 *     • Traditional footer: Total Amount / மொத்தம், Amount Received / பெற்ற தொகை,
 *       Balance Amount / மீதித் தொகை, and Authorized Signature area.
 * - Onion Bills:
 *   Same traditional navy-blue identity preserving sack quantities, units & payment details.
 * - NO SK Enterprises identity anywhere. NO glassmorphism, blur, or UI chrome.
 * - Deterministic Canvas rendering; waits for document.fonts.ready for Tamil Unicode.
 */

import { formatINR, formatQuantityFromMilli } from '@/lib/financial/money';
import { formatBusinessDateTime } from '@/lib/financial/date';
import { formatPhoneForDisplay } from '@/lib/financial/phone';
import { FUNCTION_ORDER_CATALOGUE } from '@/lib/catalogue/function-catalogue';
import { buildBillFilename, formatUnitLabel } from './filename';
import type { BillLayout, BillType, ProductCategory } from '@/types/database';

export interface BillImageLineItem {
  productName: string;
  tamilName?: string | null;
  category?: ProductCategory;
  quantity: number;
  quantityMilli?: number | null;
  unit: string;
  unitPricePaise: number;
  lineTotalPaise: number;
  bagCount?: number | null;
  bagWeightsKg?: number[] | null;
  pricingBasis?: 'per_kg' | 'per_unit';
}

export interface BillImageCatalogueEntry {
  serialNumber?: number;
  productName: string;
  tamilName?: string | null;
  category: ProductCategory;
  unit: string;
}

export interface BillImageData {
  businessName: string;
  businessAddress?: string | null;
  businessPhone?: string | null;
  businessSecondaryPhone?: string | null;
  businessShopNumber?: string | null;
  businessDescription?: string | null;
  businessGpayNumber?: string | null;
  businessGstin?: string | null;
  businessFooter?: string | null;
  businessLogoUrl?: string | null;
  brandColor?: string;
  billNumber: string;
  billType: BillType;
  templateVersion?: string | null;
  totalSacks?: number;
  weighingChargePerSackPaise?: number;
  totalWeighingChargePaise?: number;
  issuedAt: string;
  timezone?: string;
  customerId?: string | null;
  customerName: string;
  customerPhone?: string | null;
  eventType?: string | null;
  functionName?: string | null;
  functionDate?: string | null;
  deliveryDate?: string | null;
  deliveryLocation?: string | null;
  notes?: string | null;
  items: BillImageLineItem[];
  catalogueItems?: BillImageCatalogueEntry[];
  subtotalPaise: number;
  taxPaise?: number;
  discountPaise?: number;
  invoiceTotalPaise: number;
  previousBalancePaise?: number;
  totalPayablePaise?: number;
  amountReceivedPaise?: number;
  closingBalancePaise?: number;
  paymentMethod?: string | null;
  showBalanceSummary?: boolean;
  layout?: BillLayout;
}

export interface GeneratedBillImagePart {
  partNumber: number;
  totalParts: number;
  filename: string;
  blob: Blob;
  dataUrl: string;
}

const NAVY = '#1B365D';
const NAVY_LIGHT = '#E8EEF5';
const MAROON = '#7A1E24';
const MAROON_LIGHT = '#FBF1F2';
const MAROON_BORDER = '#8C2A31';
const GRID_COLOR = '#334155';
const TEXT_DARK = '#0F172A';
const TEXT_MUTED = '#475569';

const FONT_STACK =
  '"Noto Sans Tamil", "Nirmala UI", "Latha", "Noto Sans", "Segoe UI", system-ui, sans-serif';

export function paginateBillItems<T>(items: T[], maxPerPart = 32): T[][] {
  if (items.length === 0) return [[]];
  const parts: T[][] = [];
  for (let i = 0; i < items.length; i += maxPerPart) {
    parts.push(items.slice(i, i + maxPerPart));
  }
  return parts;
}

function formatQtyOnly(item: BillImageLineItem): string {
  if (typeof item.quantityMilli === 'number' && item.quantityMilli > 0) {
    return formatQuantityFromMilli(item.quantityMilli);
  }
  return String(item.quantity);
}

function formatQtyWithUnit(item: BillImageLineItem): string {
  return `${formatQtyOnly(item)} ${formatUnitLabel(item.unit)}`;
}

export function computeOnionBillCanvasHeight(params: {
  itemCount: number;
  hasTamilNames: boolean;
  hasPrevBalance: boolean;
  hasNotes: boolean;
  isWeightBased?: boolean;
  hasBagBreakdown?: boolean;
  hasWeighingSummary?: boolean;
}): number {
  const headerBlockH = params.isWeightBased ? 375 : 345;
  const colHeaderH = 66;
  const rowH = params.hasBagBreakdown ? 114 : params.hasTamilNames ? 96 : 74;
  const totalsBarH = params.isWeightBased ? 60 : 0;
  const tableH = colHeaderH + Math.max(1, params.itemCount) * rowH + totalsBarH;
  const baseRows = params.hasWeighingSummary ? 5 : 3;
  const extraPrevRows = params.hasPrevBalance ? 2 : 0;
  const footerBoxH = (baseRows + extraPrevRows) * 58;
  const notesPad = params.hasNotes ? 20 : 0;
  const bottomCreditPad = 84;
  return headerBlockH + tableH + 24 + footerBoxH + notesPad + bottomCreditPad;
}

function formatPlainAmount(paise: number): string {
  const safe = Math.trunc(paise);
  const rupees = Math.floor(Math.abs(safe) / 100);
  const rem = Math.abs(safe) % 100;
  const whole = new Intl.NumberFormat('en-IN').format(rupees);
  return rem === 0 ? whole : `${whole}.${String(rem).padStart(2, '0')}`;
}

export function getPaymentStatusLabel(
  currentBillTotalPaise: number,
  receivedPaise: number,
  englishOnly = true
): string {
  if (currentBillTotalPaise > 0 && receivedPaise >= currentBillTotalPaise) {
    return englishOnly ? 'PAID' : 'PAID / முழுமையாக செலுத்தப்பட்டது';
  }
  if (receivedPaise > 0) {
    return englishOnly ? 'PARTIALLY PAID' : 'PARTIALLY PAID / பகுதி செலுத்தப்பட்டது';
  }
  return englishOnly ? 'UNPAID' : 'UNPAID / செலுத்தப்படவில்லை';
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

async function ensureFontsLoaded(): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback OS Tamil fonts
    }
  }
}

async function loadLogoImage(url?: string | null): Promise<HTMLImageElement | null> {
  if (!url || typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawTraditionalHeader(
  ctx: CanvasRenderingContext2D,
  data: BillImageData,
  width: number,
  padX: number,
  logoImg: HTMLImageElement | null = null
): number {
  // Top navy stripe
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, width, 24);

  // Optional actual business logo on top-left
  if (logoImg) {
    try {
      ctx.drawImage(logoImg, padX, 42, 108, 108);
    } catch {
      // Ignore canvas taint/draw issues cleanly
    }
  }

  // Business Name (centered, bold, traditional bill style)
  let y = 96;
  ctx.textAlign = 'center';
  ctx.fillStyle = NAVY;
  ctx.font = `700 64px ${FONT_STACK}`;
  ctx.fillText(truncateText(ctx, data.businessName.toUpperCase(), width - padX * 2 - (logoImg ? 180 : 0)), width / 2, y);

  // Address & Phone
  y += 46;
  ctx.fillStyle = TEXT_MUTED;
  ctx.font = `500 26px ${FONT_STACK}`;
  const infoParts: string[] = [];
  if (data.businessAddress) infoParts.push(data.businessAddress);
  if (data.businessPhone) infoParts.push(`Ph: ${formatPhoneForDisplay(data.businessPhone)}`);
  if (data.businessGstin) infoParts.push(`GSTIN: ${data.businessGstin}`);
  if (infoParts.length > 0) {
    ctx.fillText(truncateText(ctx, infoParts.join('  |  '), width - padX * 2), width / 2, y);
  }

  // Sub-banner indicating bill type
  y += 44;
  ctx.fillStyle = NAVY;
  ctx.fillRect(padX, y - 30, width - padX * 2, 44);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 24px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.fillText(
    data.billType === 'function'
      ? 'MARRIAGE & FUNCTION ORDER BILL'
      : 'ONION WHOLESALE BILL',
    width / 2,
    y
  );

  // Customer / Bill No / Date Box
  y += 28;
  const boxH = data.billType === 'function' && (data.functionName || data.deliveryLocation || data.functionDate) ? 132 : 96;
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = GRID_COLOR;
  ctx.lineWidth = 2.5;
  ctx.fillRect(padX, y, width - padX * 2, boxH);
  ctx.strokeRect(padX, y, width - padX * 2, boxH);

  ctx.textAlign = 'left';
  ctx.fillStyle = TEXT_DARK;
  ctx.font = `700 28px ${FONT_STACK}`;
  ctx.fillText(`Customer / வாடிக்கையாளர் :  ${data.customerName}`, padX + 24, y + 40);

  if (data.customerPhone) {
    ctx.font = `500 23px ${FONT_STACK}`;
    ctx.fillStyle = TEXT_MUTED;
    ctx.fillText(`Phone: ${formatPhoneForDisplay(data.customerPhone)}`, padX + 24, y + 76);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = NAVY;
  ctx.font = `700 30px ${FONT_STACK}`;
  ctx.fillText(`Bill No: ${data.billNumber}`, width - padX - 24, y + 40);
  ctx.fillStyle = TEXT_MUTED;
  ctx.font = `500 23px ${FONT_STACK}`;
  ctx.fillText(
    `Date: ${formatBusinessDateTime(data.issuedAt, data.timezone ?? 'Asia/Kolkata')}`,
    width - padX - 24,
    y + 76
  );

  if (boxH > 96) {
    const extras: string[] = [];
    if (data.functionName) extras.push(`Function: ${data.functionName}`);
    if (data.functionDate) extras.push(`Func Date: ${data.functionDate}`);
    if (data.deliveryDate) extras.push(`Delivery: ${data.deliveryDate}`);
    if (data.deliveryLocation) extras.push(`Venue: ${data.deliveryLocation}`);
    ctx.textAlign = 'left';
    ctx.fillStyle = TEXT_DARK;
    ctx.font = `500 22px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, extras.join('   •   '), width - padX * 2 - 48), padX + 24, y + 114);
  }

  return y + boxH + 22;
}

function drawTraditionalFooter(
  ctx: CanvasRenderingContext2D,
  data: BillImageData,
  startY: number,
  width: number,
  padX: number
): void {
  const totalPaise = Math.trunc(data.invoiceTotalPaise);
  const prevBalancePaise = Math.trunc(data.previousBalancePaise ?? 0);
  const hasPrevBalance = prevBalancePaise !== 0;
  const totalPayablePaise = prevBalancePaise + totalPaise;
  const receivedPaise = Math.max(0, Math.trunc(data.amountReceivedPaise ?? 0));
  const balancePaise = hasPrevBalance
    ? totalPayablePaise - receivedPaise
    : Math.max(0, totalPaise - receivedPaise);
  // Current bill payment status is evaluated against THIS invoice total,
  // distinct from any carried-forward previous customer balance.
  const statusText = getPaymentStatusLabel(totalPaise, receivedPaise);

  const boxW = width - padX * 2;
  const boxH = hasPrevBalance ? 300 : 260;
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = NAVY;
  ctx.lineWidth = 3;
  ctx.fillRect(padX, startY, boxW, boxH);
  ctx.strokeRect(padX, startY, boxW, boxH);

  // Left side: Signature & Notes & Payment Status
  ctx.textAlign = 'left';
  ctx.fillStyle = NAVY;
  ctx.font = `700 24px ${FONT_STACK}`;
  ctx.fillText(`Status: ${statusText}`, padX + 28, startY + 48);

  if (data.paymentMethod && receivedPaise > 0) {
    ctx.fillStyle = TEXT_MUTED;
    ctx.font = `500 22px ${FONT_STACK}`;
    ctx.fillText(`Payment Mode: ${data.paymentMethod.toUpperCase()}`, padX + 28, startY + 86);
  }

  if (data.notes) {
    ctx.fillStyle = TEXT_MUTED;
    ctx.font = `500 21px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, `Note: ${data.notes}`, boxW * 0.52), padX + 28, startY + 128);
  }

  // Signature line
  ctx.strokeStyle = GRID_COLOR;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX + 28, startY + 206);
  ctx.lineTo(padX + 460, startY + 206);
  ctx.stroke();
  ctx.fillStyle = TEXT_DARK;
  ctx.font = `600 22px ${FONT_STACK}`;
  ctx.fillText(`For ${data.businessName} (Authorized Sign)`, padX + 28, startY + 236);

  // Vertical divider between left signature & right totals
  const splitX = padX + Math.round(boxW * 0.56);
  ctx.strokeStyle = NAVY;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(splitX, startY);
  ctx.lineTo(splitX, startY + boxH);
  ctx.stroke();

  // Right side: Total / (Optional Previous Balance + Total Payable) / Received / Final Balance
  const rows: Array<{ label: string; value: string; bg: string; fg: string; bold?: boolean }> = hasPrevBalance
    ? [
        {
          label: 'Current Bill / இன்றைய பில்',
          value: formatINR(totalPaise),
          bg: NAVY_LIGHT,
          fg: NAVY,
          bold: true,
        },
        {
          label: prevBalancePaise < 0 ? 'Previous Advance / முன் பணம்' : 'Previous Balance / முன் பாக்கி',
          value: prevBalancePaise < 0 ? `${formatINR(Math.abs(prevBalancePaise))} Cr` : formatINR(prevBalancePaise),
          bg: '#FFFFFF',
          fg: TEXT_DARK,
        },
        {
          label: 'Total Payable / மொத்த தொகை',
          value: formatINR(totalPayablePaise),
          bg: NAVY_LIGHT,
          fg: NAVY,
          bold: true,
        },
        {
          label: 'Amount Received / பெற்ற தொகை',
          value: formatINR(receivedPaise),
          bg: '#FFFFFF',
          fg: '#15803D',
          bold: true,
        },
        {
          label: balancePaise < 0 ? 'Advance Credit / முன் பணம்' : 'Balance Amount / மீதித் தொகை',
          value: balancePaise < 0 ? `${formatINR(Math.abs(balancePaise))} Adv` : formatINR(balancePaise),
          bg: balancePaise > 0 ? '#FEF2F2' : '#F0FDF4',
          fg: balancePaise > 0 ? '#B91C1C' : '#15803D',
          bold: true,
        },
      ]
    : [
        {
          label: 'Total Amount / மொத்தம்',
          value: formatINR(totalPaise),
          bg: NAVY_LIGHT,
          fg: NAVY,
          bold: true,
        },
        {
          label: 'Amount Received / பெற்ற தொகை',
          value: formatINR(receivedPaise),
          bg: '#FFFFFF',
          fg: '#15803D',
          bold: true,
        },
        {
          label: 'Balance Amount / மீதித் தொகை',
          value: formatINR(balancePaise),
          bg: balancePaise > 0 ? '#FEF2F2' : '#F0FDF4',
          fg: balancePaise > 0 ? '#B91C1C' : '#15803D',
          bold: true,
        },
      ];
  const rowH = boxH / rows.length;

  rows.forEach((r, i) => {
    const ry = startY + i * rowH;
    ctx.fillStyle = r.bg;
    ctx.fillRect(splitX + 1, ry + 1, padX + boxW - splitX - 2, rowH - 2);
    if (i > 0) {
      ctx.strokeStyle = GRID_COLOR;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(splitX, ry);
      ctx.lineTo(padX + boxW, ry);
      ctx.stroke();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = TEXT_DARK;
    ctx.font = `600 24px ${FONT_STACK}`;
    ctx.fillText(r.label, splitX + 24, ry + rowH / 2 + 8);

    ctx.textAlign = 'right';
    ctx.fillStyle = r.fg;
    ctx.font = `700 32px ${FONT_STACK}`;
    ctx.fillText(r.value, padX + boxW - 24, ry + rowH / 2 + 10);
  });

  // Bottom footer credit
  ctx.textAlign = 'center';
  ctx.fillStyle = TEXT_MUTED;
  ctx.font = `500 20px ${FONT_STACK}`;
  ctx.fillText(data.businessFooter || 'Thank you for your business!', width / 2, startY + boxH + 40);
}

/**
 * Generates the Traditional Two-Column 80-Product A4 Portrait Function Bill (2480 × 3508 px).
 */
async function generateTraditionalFunctionBillPng(
  data: BillImageData
): Promise<GeneratedBillImagePart[]> {
  const width = 2480;
  const padX = 56;
  const colGap = 24;
  const tableW = Math.floor((width - padX * 2 - colGap) / 2);

  // Build authoritative 80-product lookup ordered 1..80
  const purchasedByName = new Map<string, BillImageLineItem>();
  for (const it of data.items) {
    purchasedByName.set(it.productName.trim().toLowerCase(), it);
  }

  const baseList: BillImageCatalogueEntry[] =
    data.catalogueItems && data.catalogueItems.length >= 60
      ? data.catalogueItems.slice(0, 80).map((c, idx) => ({
          ...c,
          serialNumber: c.serialNumber ?? idx + 1,
        }))
      : FUNCTION_ORDER_CATALOGUE.map((c) => ({
          serialNumber: c.serialNumber,
          productName: c.name,
          tamilName: c.tamilName,
          category: c.category,
          unit: c.defaultUnit,
        }));

  const usedNames = new Set<string>();
  const resolveEntry = (c: BillImageCatalogueEntry, serial: number) => {
    const key = c.productName.trim().toLowerCase();
    const matched = purchasedByName.get(key);
    if (matched) usedNames.add(key);
    return {
      serial,
      tamilName: c.tamilName ?? '',
      productName: c.productName,
      purchased: matched ?? null,
    };
  };

  const resolvedAll = baseList.map((c, idx) => resolveEntry(c, c.serialNumber ?? idx + 1));

  const leftItems = resolvedAll.slice(0, 47); // Products 1–47
  const rightTop = resolvedAll.slice(47, 52); // Products 48–52
  const rightChinese = resolvedAll.slice(52, 71); // Products 53–71
  const rightFruits = resolvedAll.slice(71, 80); // Products 72–80

  const extraItems = data.items
    .filter((it) => !usedNames.has(it.productName.trim().toLowerCase()))
    .map((it, idx) => ({
      serial: 81 + idx,
      tamilName: it.tamilName ?? '',
      productName: it.productName,
      purchased: it,
    }));

  // Compute exact A4 height (3508px minimum; expands cleanly if extra rows exceed space)
  const rowH = 54;
  const colHeaderH = 58;
  const sectionHeaderH = 44;
  const headerReserve = 370;
  const footerReserve = 350;

  const leftRowsTotalH = colHeaderH + leftItems.length * rowH;
  const rightRowsTotalH =
    colHeaderH +
    rightTop.length * rowH +
    sectionHeaderH +
    rightChinese.length * rowH +
    sectionHeaderH +
    rightFruits.length * rowH +
    (extraItems.length > 0 ? sectionHeaderH + extraItems.length * rowH : 0);

  const neededBodyH = Math.max(leftRowsTotalH, rightRowsTotalH);
  const height = Math.max(3508, headerReserve + neededBodyH + footerReserve + 40);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize canvas context');

  // Solid white background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  const logoImg = await loadLogoImage(data.businessLogoUrl);
  const tableTopY = drawTraditionalHeader(ctx, data, width, padX, logoImg);

  // Relative column widths inside each half table (sum = tableW)
  // S.No | Tamil | English | KGS | RATE | AMOUNT
  const drawHalfHeader = (x: number, y: number) => {
    const wSno = 62;
    const wTa = 330;
    const wEn = 290;
    const wQty = 130;
    const wRate = 148;
    const wAmt = tableW - (wSno + wTa + wEn + wQty + wRate);

    ctx.fillStyle = NAVY;
    ctx.fillRect(x, y, tableW, colHeaderH);
    ctx.strokeStyle = GRID_COLOR;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(x, y, tableW, colHeaderH);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 20px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText('NO', x + wSno / 2, y + 36);
    ctx.textAlign = 'left';
    ctx.fillText('ITEM', x + wSno + 10, y + 36);
    ctx.fillText('UNIT', x + wSno + wTa + 10, y + 36);
    ctx.textAlign = 'right';
    ctx.fillText('KGS', x + wSno + wTa + wEn + wQty - 10, y + 36);
    ctx.fillText('RATE', x + wSno + wTa + wEn + wQty + wRate - 10, y + 36);
    ctx.fillText('AMOUNT', x + tableW - 10, y + 36);

    return { wSno, wTa, wEn, wQty, wRate, wAmt };
  };

  const drawSectionBar = (x: number, y: number, titleEn: string, titleTa: string) => {
    ctx.fillStyle = NAVY_LIGHT;
    ctx.fillRect(x, y, tableW, sectionHeaderH);
    ctx.strokeStyle = GRID_COLOR;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(x, y, tableW, sectionHeaderH);

    ctx.fillStyle = NAVY;
    ctx.font = `700 22px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText(titleTa ? `${titleEn}  —  ${titleTa}` : titleEn, x + tableW / 2, y + 30);
    return y + sectionHeaderH;
  };

  const drawProductRow = (
    x: number,
    y: number,
    cols: { wSno: number; wTa: number; wEn: number; wQty: number; wRate: number; wAmt: number },
    row: { serial: number; tamilName: string; productName: string; purchased: BillImageLineItem | null },
    idx: number
  ) => {
    const isPurchased = Boolean(row.purchased);
    ctx.fillStyle = isPurchased ? '#ECFDF5' : idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
    ctx.fillRect(x, y, tableW, rowH);

    // Outer & inner vertical grid lines
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x, y, tableW, rowH);

    const dividers = [
      x + cols.wSno,
      x + cols.wSno + cols.wTa,
      x + cols.wSno + cols.wTa + cols.wEn,
      x + cols.wSno + cols.wTa + cols.wEn + cols.wQty,
      x + cols.wSno + cols.wTa + cols.wEn + cols.wQty + cols.wRate,
    ];
    for (const dx of dividers) {
      ctx.beginPath();
      ctx.moveTo(dx, y);
      ctx.lineTo(dx, y + rowH);
      ctx.stroke();
    }

    const midY = y + 35;

    // Serial No
    ctx.textAlign = 'center';
    ctx.fillStyle = TEXT_MUTED;
    ctx.font = `600 20px ${FONT_STACK}`;
    ctx.fillText(String(row.serial), x + cols.wSno / 2, midY);

    // Tamil Name
    ctx.textAlign = 'left';
    ctx.fillStyle = isPurchased ? TEXT_DARK : '#1E293B';
    ctx.font = `${isPurchased ? '700' : '500'} 21px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, row.tamilName || row.productName, cols.wTa - 16), x + cols.wSno + 10, midY);

    // English Name
    ctx.fillStyle = isPurchased ? TEXT_DARK : '#334155';
    ctx.font = `${isPurchased ? '700' : '500'} 20px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, row.productName, cols.wEn - 16), x + cols.wSno + cols.wTa + 10, midY);

    // ONLY populate Qty, Rate, Amount if purchased (otherwise completely BLANK!)
    if (row.purchased) {
      ctx.textAlign = 'right';
      ctx.fillStyle = TEXT_DARK;
      ctx.font = `700 21px ${FONT_STACK}`;
      ctx.fillText(
        formatQtyOnly(row.purchased),
        x + cols.wSno + cols.wTa + cols.wEn + cols.wQty - 10,
        midY
      );
      ctx.fillText(
        formatPlainAmount(row.purchased.unitPricePaise),
        x + cols.wSno + cols.wTa + cols.wEn + cols.wQty + cols.wRate - 10,
        midY
      );
      ctx.fillStyle = NAVY;
      ctx.fillText(formatPlainAmount(row.purchased.lineTotalPaise), x + tableW - 10, midY);
    }

    return y + rowH;
  };

  // --- Draw LEFT Column (Products 1–47) ---
  const leftX = padX;
  const leftCols = drawHalfHeader(leftX, tableTopY);
  let ly = tableTopY + colHeaderH;
  leftItems.forEach((r, idx) => {
    ly = drawProductRow(leftX, ly, leftCols, r, idx);
  });

  // --- Draw RIGHT Column (48–52, Chinese 53–71, Fruits 72–80, + extra) ---
  const rightX = padX + tableW + colGap;
  const rightCols = drawHalfHeader(rightX, tableTopY);
  let ry = tableTopY + colHeaderH;
  rightTop.forEach((r, idx) => {
    ry = drawProductRow(rightX, ry, rightCols, r, idx);
  });

  ry = drawSectionBar(rightX, ry, 'CHINESE ITEMS', '');
  rightChinese.forEach((r, idx) => {
    ry = drawProductRow(rightX, ry, rightCols, r, idx);
  });

  ry = drawSectionBar(rightX, ry, 'FRUITS', '');
  rightFruits.forEach((r, idx) => {
    ry = drawProductRow(rightX, ry, rightCols, r, idx);
  });

  if (extraItems.length > 0) {
    ry = drawSectionBar(rightX, ry, 'EXTRA ITEMS', '');
    extraItems.forEach((r, idx) => {
      ry = drawProductRow(rightX, ry, rightCols, r, idx);
    });
  }

  // Outer borders framing both columns uniformly
  const tableBottomY = Math.max(ly, ry);
  ctx.strokeStyle = NAVY;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(leftX, tableTopY, tableW, ly - tableTopY);
  ctx.strokeRect(rightX, tableTopY, tableW, ry - tableTopY);

  // Traditional Footer anchored below table
  const footerY = Math.max(tableBottomY + 28, height - 340);
  drawTraditionalFooter(ctx, data, footerY, width, padX);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to export PNG'))), 'image/png', 1.0);
  });
  const dataUrl = canvas.toDataURL('image/png', 1.0);
  const filename = buildBillFilename({
    customerName: data.customerName,
    issuedAt: data.issuedAt,
    invoiceNumber: data.billNumber,
    partNumber: 1,
    totalParts: 1,
  });

  return [
    {
      partNumber: 1,
      totalParts: 1,
      filename,
      blob,
      dataUrl,
    },
  ];
}

/**
 * Formats G-Pay number cleanly for display (e.g. "9840788756" -> "98407 88756").
 */
function formatGpayDisplay(num: string): string {
  const digits = num.replace(/\D/g, '');
  if (digits.length === 10) {
    return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return formatPhoneForDisplay(num);
}

/**
 * Draws the compact ARS Garden maroon header (mirrors the client's physical bill).
 * Omits any unconfirmed fields (no invented GSTIN, no Lot column).
 */
function drawArsGardenHeader(
  ctx: CanvasRenderingContext2D,
  data: BillImageData,
  width: number,
  padX: number
): number {
  const accent = data.brandColor && /^#[0-9a-fA-F]{6}$/.test(data.brandColor) ? data.brandColor : MAROON;

  // Top solid maroon bar
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, width, 18);

  // Subtle top row: G-Pay on the right
  if (data.businessGpayNumber) {
    ctx.textAlign = 'right';
    ctx.fillStyle = accent;
    ctx.font = `700 24px ${FONT_STACK}`;
    ctx.fillText(`G-Pay: ${formatGpayDisplay(data.businessGpayNumber)}`, width - padX, 54);
  }

  // Oval ARS emblem on the left (matching physical ARS Garden bill)
  const emblemCx = padX + 104;
  const emblemCy = 122;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(emblemCx, emblemCy, 92, 54, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = accent;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(emblemCx, emblemCy, 80, 44, 0, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 44px ${FONT_STACK}`;
  const initials = data.businessName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || 'ARS';
  ctx.fillText(initials, emblemCx, emblemCy + 2);
  ctx.restore();
  ctx.textBaseline = 'alphabetic';

  // Shop number beneath emblem (e.g. A-104)
  if (data.businessShopNumber) {
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = `800 32px ${FONT_STACK}`;
    ctx.fillText(data.businessShopNumber, emblemCx, 212);
  }

  // Center-right business identity block
  const centerX = Math.round(width * 0.54);
  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  ctx.font = `800 54px ${FONT_STACK}`;
  ctx.fillText(
    truncateText(ctx, data.businessName.toUpperCase(), width - padX * 2 - 240),
    centerX,
    108
  );

  let iy = 148;
  if (data.businessDescription) {
    ctx.fillStyle = accent;
    ctx.font = `600 26px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, data.businessDescription, width - padX * 2 - 260), centerX, iy);
    iy += 36;
  }

  if (data.businessAddress) {
    ctx.fillStyle = TEXT_DARK;
    ctx.font = `500 23px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, data.businessAddress, width - padX * 2 - 260), centerX, iy);
    iy += 34;
  }

  const phones: string[] = [];
  if (data.businessPhone) phones.push(formatPhoneForDisplay(data.businessPhone));
  if (data.businessSecondaryPhone && data.businessSecondaryPhone !== data.businessPhone) {
    phones.push(formatPhoneForDisplay(data.businessSecondaryPhone));
  }
  if (phones.length > 0) {
    ctx.fillStyle = accent;
    ctx.font = `700 23px ${FONT_STACK}`;
    ctx.fillText(`Ph: ${phones.join('  /  ')}`, centerX, iy);
  }

  // Double maroon rule
  const ruleY = 236;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(padX, ruleY);
  ctx.lineTo(width - padX, ruleY);
  ctx.stroke();

  // Customer / Invoice No / Date & Time Strip
  // Dynamically measure BOTH the Tamil label and the right-aligned Bill No/Date
  // so customer names NEVER overlap either side.
  const boxY = ruleY + 14;
  ctx.textAlign = 'right';
  ctx.font = `800 30px ${FONT_STACK}`;
  const billNoText = `Bill No: ${data.billNumber}`;
  const billNoW = ctx.measureText(billNoText).width;

  ctx.font = `600 22px ${FONT_STACK}`;
  const dateText = formatBusinessDateTime(data.issuedAt, data.timezone ?? 'Asia/Kolkata');
  const dateW = ctx.measureText(dateText).width;
  const rightColW = Math.max(billNoW, dateW) + 48;

  ctx.textAlign = 'left';
  ctx.font = `700 22px ${FONT_STACK}`;
  const isV4EnglishOnly =
    data.templateVersion === 'v5-ars-garden-flat-weighing-en' ||
    data.templateVersion === 'v4-ars-garden-single-onion-en' ||
    !data.items.some((i) => i.tamilName);
  const custLabel = isV4EnglishOnly ? 'To:' : 'To / வாடிக்கையாளர்:';
  const custLabelW = ctx.measureText(custLabel).width;
  const nameStartX = padX + 20 + custLabelW + 18;
  const maxNameW = Math.max(180, width - padX - rightColW - nameStartX - 24);

  // Measure & wrap long customer names cleanly across up to 2 lines
  ctx.font = `700 28px ${FONT_STACK}`;
  const words = data.customerName.trim().split(/\s+/).filter(Boolean);
  const nameLines: string[] = [];
  let currentLine = '';
  for (const w of words) {
    const candidate = currentLine ? `${currentLine} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxNameW) {
      currentLine = candidate;
    } else {
      if (currentLine) nameLines.push(currentLine);
      currentLine = w;
      if (nameLines.length === 1) break;
    }
  }
  if (currentLine && nameLines.length < 2) nameLines.push(currentLine);
  if (nameLines.length === 0) nameLines.push(data.customerName);
  if (nameLines.length === 2) {
    nameLines[1] = truncateText(ctx, nameLines[1], maxNameW);
  } else {
    nameLines[0] = truncateText(ctx, nameLines[0], maxNameW);
  }

  const boxH = nameLines.length > 1 ? 122 : 98;
  ctx.fillStyle = MAROON_LIGHT;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.fillRect(padX, boxY, width - padX * 2, boxH);
  ctx.strokeRect(padX, boxY, width - padX * 2, boxH);

  // Left: label + measured customer name + phone
  ctx.textAlign = 'left';
  ctx.fillStyle = accent;
  ctx.font = `700 22px ${FONT_STACK}`;
  ctx.fillText(custLabel, padX + 20, boxY + 36);

  ctx.fillStyle = TEXT_DARK;
  ctx.font = `700 28px ${FONT_STACK}`;
  nameLines.forEach((line, idx) => {
    ctx.fillText(line, nameStartX, boxY + 36 + idx * 34);
  });

  if (data.customerPhone) {
    ctx.fillStyle = TEXT_MUTED;
    ctx.font = `500 22px ${FONT_STACK}`;
    const phoneY = nameLines.length > 1 ? boxY + 104 : boxY + 76;
    ctx.fillText(`Mobile: ${formatPhoneForDisplay(data.customerPhone)}`, padX + 20, phoneY);
  }

  // Right: Bill No & Date/Time
  ctx.textAlign = 'right';
  ctx.fillStyle = accent;
  ctx.font = `800 30px ${FONT_STACK}`;
  ctx.fillText(billNoText, width - padX - 20, boxY + 38);
  ctx.fillStyle = TEXT_DARK;
  ctx.font = `600 22px ${FONT_STACK}`;
  ctx.fillText(dateText, width - padX - 20, boxY + 76);

  return boxY + boxH + 18;
}

/**
 * Draws the compact ARS Garden maroon payment summary directly below the table.
 */
function drawArsGardenFooter(
  ctx: CanvasRenderingContext2D,
  data: BillImageData,
  startY: number,
  width: number,
  padX: number
): void {
  const accent = data.brandColor && /^#[0-9a-fA-F]{6}$/.test(data.brandColor) ? data.brandColor : MAROON;
  const totalPaise = Math.trunc(data.invoiceTotalPaise);
  const onionPurchasePaise = Math.trunc(data.subtotalPaise);
  const totalSacks = Math.max(0, Math.trunc(data.totalSacks ?? 0));
  const weighingPerSackPaise = Math.max(0, Math.trunc(data.weighingChargePerSackPaise ?? 0));
  const totalWeighingPaise = Math.max(0, Math.trunc(data.totalWeighingChargePaise ?? 0));
  const prevBalancePaise = Math.trunc(data.previousBalancePaise ?? 0);
  const hasPrevBalance = prevBalancePaise !== 0;
  const totalPayablePaise = prevBalancePaise + totalPaise;
  const receivedPaise = Math.max(0, Math.trunc(data.amountReceivedPaise ?? 0));
  const balancePaise = hasPrevBalance
    ? totalPayablePaise - receivedPaise
    : Math.max(0, totalPaise - receivedPaise);
  const statusText = getPaymentStatusLabel(totalPaise, receivedPaise, true);

  const showWeighing =
    data.templateVersion === 'v5-ars-garden-flat-weighing-en' ||
    data.templateVersion === 'v4-ars-garden-single-onion-en' ||
    totalWeighingPaise > 0 ||
    weighingPerSackPaise > 0;

  // Flat weighing charge for v5/new bills; preserve historical per-sack breakdown ONLY for older v4 rows
  const isHistoricalPerSack =
    data.templateVersion !== 'v5-ars-garden-flat-weighing-en' &&
    weighingPerSackPaise > 0 &&
    totalSacks > 0;

  const weighingLabel = isHistoricalPerSack
    ? `Weighing Charges (${totalSacks} sacks × ${formatINR(weighingPerSackPaise)})`
    : 'Weighing Charge';

  const rows: Array<{ label: string; value: string; bg: string; fg: string }> = [
    ...(showWeighing
      ? [
          {
            label: 'Onion Purchase',
            value: formatINR(onionPurchasePaise),
            bg: '#FFFFFF',
            fg: TEXT_DARK,
          },
          {
            label: weighingLabel,
            value: formatINR(totalWeighingPaise),
            bg: '#FFFFFF',
            fg: TEXT_DARK,
          },
        ]
      : []),
    {
      label: 'Current Bill Total',
      value: formatINR(totalPaise),
      bg: MAROON_LIGHT,
      fg: accent,
    },
    ...(hasPrevBalance
      ? [
          {
            label: prevBalancePaise < 0 ? 'Previous Advance' : 'Previous Pending',
            value:
              prevBalancePaise < 0
                ? `${formatINR(Math.abs(prevBalancePaise))} Cr`
                : formatINR(prevBalancePaise),
            bg: '#FFFFFF',
            fg: TEXT_DARK,
          },
          {
            label: 'Total Payable',
            value: formatINR(totalPayablePaise),
            bg: MAROON_LIGHT,
            fg: accent,
          },
        ]
      : []),
    {
      label: 'Payment Received',
      value: formatINR(receivedPaise),
      bg: '#FFFFFF',
      fg: '#15803D',
    },
    {
      label: balancePaise < 0 ? 'Advance Credit' : 'Remaining Pending',
      value: balancePaise < 0 ? `${formatINR(Math.abs(balancePaise))} Adv` : formatINR(balancePaise),
      bg: balancePaise > 0 ? '#FEF2F2' : '#F0FDF4',
      fg: balancePaise > 0 ? '#B91C1C' : '#15803D',
    },
  ];

  const boxW = width - padX * 2;
  const rowH = 58;
  const boxH = rows.length * rowH;
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.fillRect(padX, startY, boxW, boxH);
  ctx.strokeRect(padX, startY, boxW, boxH);

  // Left side: Status, Mode, G-Pay, Notes, Authorized Sign
  const splitX = padX + Math.round(boxW * 0.50);
  ctx.textAlign = 'left';
  ctx.fillStyle = accent;
  ctx.font = `700 23px ${FONT_STACK}`;
  ctx.fillText(truncateText(ctx, `Status: ${statusText}`, splitX - padX - 40), padX + 24, startY + 42);

  let leftY = startY + 78;
  if (data.paymentMethod && receivedPaise > 0) {
    ctx.fillStyle = TEXT_DARK;
    ctx.font = `600 21px ${FONT_STACK}`;
    ctx.fillText(`Payment Mode: ${data.paymentMethod.toUpperCase()}`, padX + 24, leftY);
    leftY += 32;
  }

  if (data.businessGpayNumber) {
    ctx.fillStyle = accent;
    ctx.font = `700 22px ${FONT_STACK}`;
    ctx.fillText(`G-Pay: ${formatGpayDisplay(data.businessGpayNumber)}`, padX + 24, leftY);
    leftY += 32;
  }

  if (data.notes) {
    ctx.fillStyle = TEXT_MUTED;
    ctx.font = `500 20px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, `Note: ${data.notes}`, splitX - padX - 40), padX + 24, leftY);
  }

  // Signature line near bottom-left
  const sigY = startY + boxH - 46;
  ctx.strokeStyle = MAROON_BORDER;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX + 24, sigY);
  ctx.lineTo(padX + 430, sigY);
  ctx.stroke();
  ctx.fillStyle = TEXT_DARK;
  ctx.font = `600 20px ${FONT_STACK}`;
  ctx.fillText(`For ${data.businessName}`, padX + 24, sigY + 26);

  // Vertical divider
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(splitX, startY);
  ctx.lineTo(splitX, startY + boxH);
  ctx.stroke();

  rows.forEach((r, i) => {
    const ry = startY + i * rowH;
    ctx.fillStyle = r.bg;
    ctx.fillRect(splitX + 1, ry + 1, padX + boxW - splitX - 2, rowH - 2);
    if (i > 0) {
      ctx.strokeStyle = MAROON_BORDER;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(splitX, ry);
      ctx.lineTo(padX + boxW, ry);
      ctx.stroke();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = TEXT_DARK;
    ctx.font = `600 21px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, r.label, padX + boxW - splitX - 230), splitX + 20, ry + rowH / 2 + 7);

    ctx.textAlign = 'right';
    ctx.fillStyle = r.fg;
    ctx.font = `800 28px ${FONT_STACK}`;
    ctx.fillText(r.value, padX + boxW - 20, ry + rowH / 2 + 9);
  });

  // Footer note
  ctx.textAlign = 'center';
  ctx.fillStyle = TEXT_MUTED;
  ctx.font = `500 19px ${FONT_STACK}`;
  ctx.fillText(data.businessFooter || 'Thank you for your business!', width / 2, startY + boxH + 38);
}

/**
 * Generates the Compact Dynamic-Height ARS Garden Onion Wholesale Bill PNG.
 *
 * - For `per_kg` weight-based bills:
 *   Maroon ARS Garden design matching the client's physical bill:
 *   Columns: # | Onion Variety (Tamil + English) | Bags | Kg | Rate (₹/kg) | Amount (₹)
 *   (Lot column intentionally omitted until confirmed by the client.)
 *   Total Bags & Total Kg summary row + payment summary directly below.
 *
 * - For historical `per_unit` sack bills:
 *   Preserves original Qty / Unit columns and calculation basis cleanly.
 */
async function generateTraditionalOnionBillPng(
  data: BillImageData
): Promise<GeneratedBillImagePart[]> {
  const isWeightBased = data.items.some((it) => it.pricingBasis === 'per_kg');
  const hasBagBreakdown = data.items.some(
    (it) => Array.isArray(it.bagWeightsKg) && it.bagWeightsKg.length > 0
  );
  const hasTamilNames = data.items.some((it) => Boolean(it.tamilName));
  const hasPrevBalance = Math.trunc(data.previousBalancePaise ?? 0) !== 0;

  const width = 1800;
  const padX = 56;
  const tableW = width - padX * 2;
  const colHeaderH = 66;
  const rowH = hasBagBreakdown ? 114 : hasTamilNames ? 96 : 74;

  const height = computeOnionBillCanvasHeight({
    itemCount: data.items.length,
    hasTamilNames,
    hasPrevBalance,
    hasNotes: Boolean(data.notes),
    isWeightBased,
    hasBagBreakdown,
    hasWeighingSummary:
      data.templateVersion === 'v5-ars-garden-flat-weighing-en' ||
      data.templateVersion === 'v4-ars-garden-single-onion-en' ||
      (data.totalWeighingChargePaise ?? 0) > 0 ||
      (data.weighingChargePerSackPaise ?? 0) > 0,
  });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize canvas context');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  if (!isWeightBased) {
    // Historical sack-based invoice rendering preserved intact
    const logoImg = await loadLogoImage(data.businessLogoUrl);
    const tableTopY = drawTraditionalHeader(ctx, data, width, padX, logoImg);

    ctx.fillStyle = NAVY;
    ctx.fillRect(padX, tableTopY, tableW, colHeaderH);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 24px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText('#', padX + 45, tableTopY + 42);
    ctx.textAlign = 'left';
    ctx.fillText('Item / வெங்காயம் வகை', padX + 100, tableTopY + 42);
    ctx.textAlign = 'right';
    ctx.fillText('Qty / Unit', padX + 1060, tableTopY + 42);
    ctx.fillText('Rate (₹)', padX + 1340, tableTopY + 42);
    ctx.fillText('Amount (₹)', width - padX - 24, tableTopY + 42);

    let y = tableTopY + colHeaderH;
    data.items.forEach((it, idx) => {
      ctx.fillStyle = idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
      ctx.fillRect(padX, y, tableW, rowH);
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(padX, y, tableW, rowH);

      const midY = y + Math.round(rowH / 2) + 8;
      ctx.textAlign = 'center';
      ctx.fillStyle = TEXT_MUTED;
      ctx.font = `600 24px ${FONT_STACK}`;
      ctx.fillText(String(idx + 1), padX + 45, midY);

      ctx.textAlign = 'left';
      if (it.tamilName) {
        ctx.fillStyle = TEXT_DARK;
        ctx.font = `700 25px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, it.tamilName, 740), padX + 100, y + 39);
        ctx.fillStyle = TEXT_MUTED;
        ctx.font = `500 21px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, it.productName, 740), padX + 100, y + 72);
      } else {
        ctx.fillStyle = TEXT_DARK;
        ctx.font = `700 26px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, it.productName, 740), padX + 100, midY);
      }

      ctx.textAlign = 'right';
      ctx.fillStyle = TEXT_DARK;
      ctx.font = `600 25px ${FONT_STACK}`;
      ctx.fillText(formatQtyWithUnit(it), padX + 1060, midY);
      ctx.fillText(formatINR(it.unitPricePaise), padX + 1340, midY);
      ctx.fillStyle = NAVY;
      ctx.font = `700 26px ${FONT_STACK}`;
      ctx.fillText(formatINR(it.lineTotalPaise), width - padX - 24, midY);

      y += rowH;
    });

    ctx.strokeStyle = NAVY;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(padX, tableTopY, tableW, y - tableTopY);

    drawTraditionalFooter(ctx, data, y + 24, width, padX);
  } else {
    // New ARS Garden Maroon weight-based Onion Bill
    const accent = data.brandColor && /^#[0-9a-fA-F]{6}$/.test(data.brandColor) ? data.brandColor : MAROON;
    const tableTopY = drawArsGardenHeader(ctx, data, width, padX);

    // Column anchors (Lot column intentionally omitted until confirmed)
    const colSno = padX + 74;
    const colItem = padX + 860;
    const colBags = padX + 1020;
    const colKg = padX + 1210;
    const colRate = padX + 1440;

    // Header bar
    ctx.fillStyle = accent;
    ctx.fillRect(padX, tableTopY, tableW, colHeaderH);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 24px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText('#', padX + 37, tableTopY + 42);
    ctx.textAlign = 'left';
    ctx.fillText('Product', colSno + 16, tableTopY + 42);
    ctx.textAlign = 'right';
    ctx.fillText('Sacks', colBags - 16, tableTopY + 42);
    ctx.fillText('Weight (kg)', colKg - 16, tableTopY + 42);
    ctx.fillText('Rate (₹/kg)', colRate - 16, tableTopY + 42);
    ctx.fillText('Amount (₹)', width - padX - 20, tableTopY + 42);

    let y = tableTopY + colHeaderH;
    let totalBags = 0;
    let totalWeightMilli = 0;

    data.items.forEach((it, idx) => {
      const bags = typeof it.bagCount === 'number' && it.bagCount > 0 ? it.bagCount : 0;
      const qtyMilli =
        typeof it.quantityMilli === 'number' && it.quantityMilli > 0
          ? it.quantityMilli
          : Math.round(it.quantity * 1000);
      totalBags += bags;
      totalWeightMilli += qtyMilli;

      ctx.fillStyle = idx % 2 === 1 ? MAROON_LIGHT : '#FFFFFF';
      ctx.fillRect(padX, y, tableW, rowH);
      ctx.strokeStyle = MAROON_BORDER;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(padX, y, tableW, rowH);

      // Vertical dividers
      for (const vx of [colSno, colItem, colBags, colKg, colRate]) {
        ctx.beginPath();
        ctx.moveTo(vx, y);
        ctx.lineTo(vx, y + rowH);
        ctx.stroke();
      }

      const midY = y + Math.round(rowH / 2) + 8;
      ctx.textAlign = 'center';
      ctx.fillStyle = accent;
      ctx.font = `700 24px ${FONT_STACK}`;
      ctx.fillText(String(idx + 1), padX + 37, midY);

      ctx.textAlign = 'left';
      const maxItemW = colItem - colSno - 28;
      const hasBags = Array.isArray(it.bagWeightsKg) && it.bagWeightsKg.length > 0;
      if (it.tamilName) {
        ctx.fillStyle = TEXT_DARK;
        ctx.font = `700 25px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, it.tamilName, maxItemW), colSno + 16, y + (hasBags ? 34 : 38));
        ctx.fillStyle = TEXT_MUTED;
        ctx.font = `500 21px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, it.productName, maxItemW), colSno + 16, y + (hasBags ? 64 : 70));
      } else {
        ctx.fillStyle = TEXT_DARK;
        ctx.font = `700 26px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, it.productName, maxItemW), colSno + 16, hasBags ? y + 46 : midY);
      }

      if (hasBags) {
        ctx.fillStyle = accent;
        ctx.font = `600 18px ${FONT_STACK}`;
        const bagLabel = `Bags: ${it.bagWeightsKg!.map((w) => `${w}kg`).join(' + ')}`;
        ctx.fillText(truncateText(ctx, bagLabel, maxItemW), colSno + 16, y + 96);
      }

      ctx.textAlign = 'right';
      ctx.fillStyle = TEXT_DARK;
      ctx.font = `700 25px ${FONT_STACK}`;
      ctx.fillText(bags > 0 ? String(bags) : '-', colBags - 16, midY);
      ctx.fillText(formatQuantityFromMilli(qtyMilli), colKg - 16, midY);
      ctx.fillText(formatINR(it.unitPricePaise), colRate - 16, midY);
      ctx.fillStyle = accent;
      ctx.font = `800 26px ${FONT_STACK}`;
      ctx.fillText(formatINR(it.lineTotalPaise), width - padX - 20, midY);

      y += rowH;
    });

    // Total Bags & Total Weight Summary Row
    const totalsBarH = 60;
    ctx.fillStyle = MAROON_LIGHT;
    ctx.fillRect(padX, y, tableW, totalsBarH);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(padX, y, tableW, totalsBarH);

    for (const vx of [colItem, colBags, colKg, colRate]) {
      ctx.beginPath();
      ctx.moveTo(vx, y);
      ctx.lineTo(vx, y + totalsBarH);
      ctx.stroke();
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = accent;
    ctx.font = `800 24px ${FONT_STACK}`;
    ctx.fillText('TOTAL', colItem - 18, y + 38);
    ctx.fillText(totalBags > 0 ? String(totalBags) : '-', colBags - 16, y + 38);
    ctx.fillText(`${formatQuantityFromMilli(totalWeightMilli)} kg`, colKg - 16, y + 38);
    ctx.fillText('-', colRate - 16, y + 38);
    ctx.font = `800 26px ${FONT_STACK}`;
    ctx.fillText(formatINR(data.subtotalPaise), width - padX - 20, y + 38);

    y += totalsBarH;

    // Outer table frame
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(padX, tableTopY, tableW, y - tableTopY);

    // Compact payment summary directly below table
    drawArsGardenFooter(ctx, data, y + 24, width, padX);
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to export PNG'))), 'image/png', 1.0);
  });
  const dataUrl = canvas.toDataURL('image/png', 1.0);
  const filename = buildBillFilename({
    customerName: data.customerName,
    issuedAt: data.issuedAt,
    invoiceNumber: data.billNumber,
    partNumber: 1,
    totalParts: 1,
  });

  return [
    {
      partNumber: 1,
      totalParts: 1,
      filename,
      blob,
      dataUrl,
    },
  ];
}

export async function generateBillPngImages(
  data: BillImageData
): Promise<GeneratedBillImagePart[]> {
  await ensureFontsLoaded();

  if (data.billType === 'function') {
    return generateTraditionalFunctionBillPng(data);
  }
  return generateTraditionalOnionBillPng(data);
}
