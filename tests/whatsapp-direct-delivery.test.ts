import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { tryNormalizeIndianPhone, toWaMeDigits } from '@/lib/financial/phone';
import { buildWaMeUrl, buildInvoiceWhatsAppText } from '@/lib/whatsapp/provider';
import { buildBillFilename } from '@/lib/billing/filename';
import { getPaymentStatusLabel } from '@/lib/billing/bill-image';

const ROOT = process.cwd();

describe('ARS Garden Direct WhatsApp Delivery & Bill Identity Correction', () => {
  it('normalizes valid Indian 10-digit mobile numbers and formats wa.me digits cleanly', () => {
    expect(tryNormalizeIndianPhone('98407 88756')).toBe('+919840788756');
    expect(tryNormalizeIndianPhone('098407-88756')).toBe('+919840788756');
    expect(tryNormalizeIndianPhone('+91 (98407) 88756')).toBe('+919840788756');
    expect(toWaMeDigits('98407 88756')).toBe('919840788756');

    const url = buildWaMeUrl('98407 88756', 'Bill ON-000010');
    expect(url).toBe('https://wa.me/919840788756?text=Bill%20ON-000010');
  });

  it('preserves valid international numbers without forcing +91', () => {
    expect(tryNormalizeIndianPhone('+971 50 123 4567')).toBe('+971501234567');
    expect(toWaMeDigits('+971 50 123 4567')).toBe('971501234567');
  });

  it('returns null for missing or invalid phone numbers', () => {
    expect(tryNormalizeIndianPhone('')).toBeNull();
    expect(tryNormalizeIndianPhone('12345')).toBeNull();
    expect(tryNormalizeIndianPhone('abc')).toBeNull();
  });

  it('keeps primary Share on WhatsApp free of navigator.share / Windows share popup', () => {
    const dialogSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/billing/BillImagePreviewDialog.tsx'),
      'utf8'
    );

    const directBlock = dialogSrc
      .slice(
        dialogSrc.indexOf('const openDirectWhatsAppChat'),
        dialogSrc.indexOf('const handleMoreSharingOptions')
      )
      .replace(/\/\/.*$/gm, '');

    expect(directBlock).not.toContain('shareImagesViaWebShare');
    expect(directBlock).not.toContain('navigator.share');
    expect(dialogSrc).toContain('ClipboardItem');
    expect(directBlock).toContain('buildWaMeUrl');
    expect(directBlock).toContain("Bill image copied. Paste into the customer\\'s WhatsApp chat and press Send.");

    // Native share sheet is isolated strictly inside secondary button
    const moreBlock = dialogSrc.slice(dialogSrc.indexOf('const handleMoreSharingOptions'));
    expect(moreBlock).toContain('shareImagesViaWebShare');
    expect(moreBlock).toContain('More Sharing Options');
  });

  it('generates identical immutable filename across preview, save, clipboard, and regeneration', () => {
    const issuedAt = '2026-12-26T08:47:13.000Z'; // 02:17:13 PM IST
    const fn1 = buildBillFilename({ customerName: 'Ramesh', issuedAt, invoiceNumber: 'ON-000002' });
    const fn2 = buildBillFilename({ customerName: 'Ramesh', issuedAt, invoiceNumber: 'ON-000002' });
    expect(fn1).toBe('Ramesh_26-12-2026_02-17-13-PM_ON-000002.png');
    expect(fn1).toBe(fn2);
  });

  it('measures the Tamil customer label dynamically to prevent overlap on ARS Garden bills', () => {
    const billImageSrc = fs.readFileSync(path.join(ROOT, 'src/lib/billing/bill-image.ts'), 'utf8');
    const headerBlock = billImageSrc.slice(
      billImageSrc.indexOf('function drawArsGardenHeader'),
      billImageSrc.indexOf('function drawArsGardenFooter')
    );
    expect(headerBlock).toContain('ctx.measureText(custLabel).width');
    expect(headerBlock).not.toContain('padX + 240');
  });

  it('builds concise WhatsApp invoice message without repeating full bill breakdown', () => {
    const msg = buildInvoiceWhatsAppText({
      businessName: 'ARS GARDEN VEGETABLES',
      customerName: 'Ramesh',
      customerPhone: '9840788756',
      invoiceNumber: 'ON-000010',
      invoiceTotalPaise: 756000,
      previousBalancePaise: 100000,
      amountReceivedPaise: 500000,
      closingBalancePaise: 356000,
    });
    expect(msg).toContain('ARS GARDEN VEGETABLES');
    expect(msg).toContain('ON-000010');
    expect(msg).toContain('Ramesh');
    expect(msg).toContain('₹7,560');
    expect(msg).toContain('₹3,560');
    expect(msg).toContain('Thank you!');
    // Avoid repeating previous advance/outstanding breakdown already shown inside the bill PNG
    expect(msg).not.toContain('Previous outstanding:');
  });

  it('distinguishes current invoice payment status from carried-forward previous pending balance', () => {
    // Current bill = ₹2,000, paid = ₹2,000 -> PAID even if old pending balance exists
    expect(getPaymentStatusLabel(200000, 200000)).toContain('PAID');
    expect(getPaymentStatusLabel(200000, 100000)).toContain('PARTIALLY PAID');
    expect(getPaymentStatusLabel(200000, 0)).toContain('UNPAID');
  });
});
