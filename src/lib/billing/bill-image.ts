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
  businessGstin?: string | null;
  businessFooter?: string | null;
  businessLogoUrl?: string | null;
  brandColor?: string;
  billNumber: string;
  billType: BillType;
  issuedAt: string;
  timezone?: string;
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
  return `${formatQtyOnly(item)} ${item.unit}`;
}

function formatPlainAmount(paise: number): string {
  const safe = Math.trunc(paise);
  const rupees = Math.floor(Math.abs(safe) / 100);
  const rem = Math.abs(safe) % 100;
  const whole = new Intl.NumberFormat('en-IN').format(rupees);
  return rem === 0 ? whole : `${whole}.${String(rem).padStart(2, '0')}`;
}

function getPaymentStatusLabel(totalPaise: number, receivedPaise: number): string {
  if (totalPaise > 0 && receivedPaise >= totalPaise) return 'PAID / முழுமையாக செலுத்தப்பட்டது';
  if (receivedPaise > 0) return 'PARTIALLY PAID / பகுதி செலுத்தப்பட்டது';
  return 'UNPAID / செலுத்தப்படவில்லை';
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
      ? 'MARRIAGE & FUNCTION ORDER BILL  •  திருமணம் மற்றும் விசேஷ ஆர்டர் பில்'
      : 'ONION WHOLESALE BILL  •  வெங்காயம் மொத்த விற்பனை பில்',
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
  const statusText = getPaymentStatusLabel(hasPrevBalance ? totalPayablePaise : totalPaise, receivedPaise);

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
    ctx.fillText('தமிழ் / ITEM', x + wSno + 10, y + 36);
    ctx.fillText('ENGLISH', x + wSno + wTa + 10, y + 36);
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
    ctx.fillText(`${titleEn}  —  ${titleTa}`, x + tableW / 2, y + 30);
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

  ry = drawSectionBar(rightX, ry, 'CHINESE ITEMS', 'சீன வகைகள்');
  rightChinese.forEach((r, idx) => {
    ry = drawProductRow(rightX, ry, rightCols, r, idx);
  });

  ry = drawSectionBar(rightX, ry, 'FRUITS', 'பழங்கள்');
  rightFruits.forEach((r, idx) => {
    ry = drawProductRow(rightX, ry, rightCols, r, idx);
  });

  if (extraItems.length > 0) {
    ry = drawSectionBar(rightX, ry, 'EXTRA ITEMS', 'கூடுதல் பொருட்கள்');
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
  const safeBillNo = data.billNumber.replace(/[^A-Za-z0-9-_]/g, '_');

  return [
    {
      partNumber: 1,
      totalParts: 1,
      filename: `Bill-${safeBillNo}.png`,
      blob,
      dataUrl,
    },
  ];
}

/**
 * Generates the Traditional Onion Wholesale Bill PNG (same navy identity, sack units preserved).
 */
async function generateTraditionalOnionBillPng(
  data: BillImageData
): Promise<GeneratedBillImagePart[]> {
  const width = 1800;
  const padX = 64;
  const tableW = width - padX * 2;
  const rowH = 88;
  const headerH = 380;
  const colHeaderH = 68;
  const footerH = 340;
  const minRows = Math.max(6, data.items.length);
  const height = Math.max(1800, headerH + colHeaderH + minRows * rowH + footerH + 80);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize canvas context');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  const logoImg = await loadLogoImage(data.businessLogoUrl);
  const tableTopY = drawTraditionalHeader(ctx, data, width, padX, logoImg);

  // Table header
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

    ctx.textAlign = 'center';
    ctx.fillStyle = TEXT_MUTED;
    ctx.font = `600 24px ${FONT_STACK}`;
    ctx.fillText(String(idx + 1), padX + 45, y + 52);

    ctx.textAlign = 'left';
    if (it.tamilName) {
      ctx.fillStyle = TEXT_DARK;
      ctx.font = `700 25px ${FONT_STACK}`;
      ctx.fillText(it.tamilName, padX + 100, y + 38);
      ctx.fillStyle = TEXT_MUTED;
      ctx.font = `500 21px ${FONT_STACK}`;
      ctx.fillText(it.productName, padX + 100, y + 68);
    } else {
      ctx.fillStyle = TEXT_DARK;
      ctx.font = `700 26px ${FONT_STACK}`;
      ctx.fillText(it.productName, padX + 100, y + 52);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = TEXT_DARK;
    ctx.font = `600 25px ${FONT_STACK}`;
    ctx.fillText(formatQtyWithUnit(it), padX + 1060, y + 52);
    ctx.fillText(formatINR(it.unitPricePaise), padX + 1340, y + 52);
    ctx.fillStyle = NAVY;
    ctx.font = `700 26px ${FONT_STACK}`;
    ctx.fillText(formatINR(it.lineTotalPaise), width - padX - 24, y + 52);

    y += rowH;
  });

  // Outer table frame
  ctx.strokeStyle = NAVY;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(padX, tableTopY, tableW, y - tableTopY);

  drawTraditionalFooter(ctx, data, Math.max(y + 40, height - 380), width, padX);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to export PNG'))), 'image/png', 1.0);
  });
  const dataUrl = canvas.toDataURL('image/png', 1.0);
  const safeBillNo = data.billNumber.replace(/[^A-Za-z0-9-_]/g, '_');

  return [
    {
      partNumber: 1,
      totalParts: 1,
      filename: `Bill-${safeBillNo}.png`,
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
