import { describe, it, expect } from 'vitest';
import {
  buildBillFilename,
  formatUnitLabel,
  maskPhoneNumber,
  sanitizeFilenameSegment,
} from '@/lib/billing/filename';
import { computeOnionBillCanvasHeight } from '@/lib/billing/bill-image';

describe('POS Usability — Filename Formatting, Masking & Compact Onion Bill Height', () => {
  it('formats exact Asia/Kolkata bill filename matching Ramesh_26-12-2026_02-17-13-PM_ON-000002.png', () => {
    // 2026-12-26T08:47:13Z === 2026-12-26 14:17:13 IST (02:17:13 PM)
    const name = buildBillFilename({
      customerName: 'Ramesh',
      issuedAt: '2026-12-26T08:47:13.000Z',
      invoiceNumber: 'ON-000002',
    });
    expect(name).toBe('Ramesh_26-12-2026_02-17-13-PM_ON-000002.png');
  });

  it('sanitizes Windows-incompatible filename chars while preserving Tamil Unicode names', () => {
    expect(sanitizeFilenameSegment('Ramesh: Store / A*B?')).toBe('Ramesh_Store_AB');
    const tamilName = buildBillFilename({
      customerName: 'ரமேஷ் கடை',
      issuedAt: '2026-12-26T08:47:13.000Z',
      invoiceNumber: 'ON-000003',
    });
    expect(tamilName).toContain('ரமேஷ்_கடை');
    expect(tamilName).toContain('ON-000003.png');
  });

  it('masks customer phone numbers cleanly for WhatsApp sharing display', () => {
    expect(maskPhoneNumber('+919876543210')).toBe('+91 ••••• •3210');
    expect(maskPhoneNumber('9876543210')).toBe('••••• •3210');
    expect(maskPhoneNumber('')).toBe('No phone number');
  });

  it('normalizes unit capitalization consistently', () => {
    expect(formatUnitLabel('sack')).toBe('Sack');
    expect(formatUnitLabel('50 kg sack')).toBe('50 Kg Sack');
    expect(formatUnitLabel('kgs')).toBe('Kg');
  });

  it('computes compact dynamic height for Onion bill PNG without excessive blank space', () => {
    const h1 = computeOnionBillCanvasHeight({
      itemCount: 1,
      hasTamilNames: false,
      hasPrevBalance: false,
      hasNotes: false,
    });
    const h3 = computeOnionBillCanvasHeight({
      itemCount: 3,
      hasTamilNames: true,
      hasPrevBalance: false,
      hasNotes: false,
    });
    const h10 = computeOnionBillCanvasHeight({
      itemCount: 10,
      hasTamilNames: true,
      hasPrevBalance: true,
      hasNotes: true,
    });

    // 1-item and 3-item bills are dramatically shorter than the old 1800px fixed floor
    expect(h1).toBeLessThan(900);
    expect(h3).toBeLessThan(1150);
    expect(h10).toBeGreaterThan(h3);
  });
});
