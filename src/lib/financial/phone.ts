/**
 * Indian Mobile Number Normalization & Formatting
 * Normalizes 10-digit Indian mobile numbers (6-9 start) to E.164 (+91XXXXXXXXXX)
 */

export function normalizeIndianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');

  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }

  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]\d{9}$/.test(digits.slice(1))) {
    return `+91${digits.slice(1)}`;
  }

  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    return `+${digits}`;
  }

  if (raw.trim().startsWith('+') && digits.length >= 10 && digits.length <= 15) {
    return `+${digits}`;
  }

  throw new Error('Please enter a valid 10-digit Indian mobile number');
}

export function tryNormalizeIndianPhone(raw: string): string | null {
  try {
    return normalizeIndianPhone(raw);
  } catch {
    return null;
  }
}

export function formatPhoneForDisplay(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return phone;
}

export function toWaMeDigits(phone: string): string {
  const normalized = tryNormalizeIndianPhone(phone) ?? phone;
  return normalized.replace(/\D/g, '');
}
