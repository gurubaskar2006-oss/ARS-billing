/**
 * Pure Integer-Paise Financial Arithmetic & Formatting
 * Never uses floating-point arithmetic for monetary totals.
 * 1 INR = 100 paise.
 */

export function rupeesToPaise(rupeesInput: string | number): number {
  if (typeof rupeesInput === 'number') {
    if (!Number.isFinite(rupeesInput)) {
      throw new Error('Invalid monetary amount');
    }
    return Math.round(rupeesInput * 100);
  }

  const cleaned = rupeesInput.replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return 0;

  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) {
    throw new Error(`Invalid INR amount format: "${rupeesInput}"`);
  }

  const negative = cleaned.startsWith('-');
  const unsigned = negative ? cleaned.slice(1) : cleaned;
  const [whole, frac = ''] = unsigned.split('.');
  const paise = parseInt(whole, 10) * 100 + parseInt(frac.padEnd(2, '0'), 10);
  return negative ? -paise : paise;
}

export function paiseToRupeesNumber(paise: number): number {
  return Math.trunc(paise) / 100;
}

export function formatINR(paise: number, options?: { showZeroDecimals?: boolean; absolute?: boolean }): string {
  const safePaise = Math.trunc(paise);
  const value = options?.absolute ? Math.abs(safePaise) : safePaise;
  const isNegative = value < 0;
  const absPaise = Math.abs(value);
  const rupees = Math.floor(absPaise / 100);
  const remPaise = absPaise % 100;

  const formattedWhole = new Intl.NumberFormat('en-IN').format(rupees);
  const showDecimals = options?.showZeroDecimals ?? remPaise !== 0;
  const decimalPart = showDecimals ? `.${String(remPaise).padStart(2, '0')}` : '';

  return `${isNegative ? '-' : ''}₹${formattedWhole}${decimalPart}`;
}

export type AccountBalanceKind = 'outstanding' | 'settled' | 'advance';

export interface BalanceClassification {
  kind: AccountBalanceKind;
  amountPaise: number;
  label: string;
  formatted: string;
}

/**
 * Classifies a customer balance without ever labeling an advance as "negative outstanding".
 * Positive balance => Customer owes business (Outstanding)
 * Zero balance => Settled
 * Negative balance => Customer has Advance Credit
 */
export function classifyBalance(balancePaise: number): BalanceClassification {
  const safe = Math.trunc(balancePaise);
  if (safe > 0) {
    return {
      kind: 'outstanding',
      amountPaise: safe,
      label: 'Outstanding',
      formatted: formatINR(safe),
    };
  }
  if (safe < 0) {
    const advance = Math.abs(safe);
    return {
      kind: 'advance',
      amountPaise: advance,
      label: 'Advance Credit',
      formatted: `${formatINR(advance)} Advance`,
    };
  }
  return {
    kind: 'settled',
    amountPaise: 0,
    label: 'Settled',
    formatted: '₹0',
  };
}

export function calculateLineTotalPaise(quantityMilli: number, unitPricePaise: number): number {
  const safeQty = Math.max(0, Math.trunc(quantityMilli));
  const safePrice = Math.max(0, Math.trunc(unitPricePaise));
  return Math.floor((safeQty * safePrice + 500) / 1000);
}

/**
 * Parses a decimal quantity string (e.g. "2.5", "10", "0.250") into integer milli-units (thousandths).
 */
export function parseQuantityToMilli(input: string | number): number {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input <= 0) return 0;
    return Math.round(input * 1000);
  }
  const cleaned = input.trim();
  if (!cleaned) return 0;
  if (!/^\d+(\.\d{1,3})?$/.test(cleaned)) return 0;
  const [whole, frac = ''] = cleaned.split('.');
  return parseInt(whole, 10) * 1000 + parseInt(frac.padEnd(3, '0'), 10);
}

export function formatQuantityFromMilli(quantityMilli: number): string {
  const safe = Math.max(0, Math.trunc(quantityMilli));
  const whole = Math.floor(safe / 1000);
  const frac = safe % 1000;
  if (frac === 0) return String(whole);
  return `${whole}.${String(frac).padStart(3, '0').replace(/0+$/, '')}`;
}

export interface InvoicePreviewInput {
  items: Array<{
    quantity: number;
    quantityMilli?: number;
    unitPricePaise: number;
  }>;
  previousBalancePaise: number;
  discountPaise?: number;
  taxRateBps?: number; // e.g., 500 = 5%
  taxEnabled?: boolean;
  amountReceivedPaise: number;
}

export interface InvoicePreviewResult {
  subtotalPaise: number;
  taxPaise: number;
  discountPaise: number;
  invoiceTotalPaise: number;
  previousBalancePaise: number;
  totalPayablePaise: number;
  amountReceivedPaise: number;
  closingBalancePaise: number;
  closingClassification: BalanceClassification;
}

export function calculateInvoicePreview(input: InvoicePreviewInput): InvoicePreviewResult {
  const subtotalPaise = input.items.reduce((sum, item) => {
    const qtyMilli =
      typeof item.quantityMilli === 'number' && item.quantityMilli > 0
        ? Math.trunc(item.quantityMilli)
        : Math.max(0, Math.trunc(item.quantity)) * 1000;
    return sum + calculateLineTotalPaise(qtyMilli, item.unitPricePaise);
  }, 0);

  const discountPaise = Math.max(0, Math.trunc(input.discountPaise ?? 0));
  const taxableBase = Math.max(0, subtotalPaise - discountPaise);
  const taxPaise =
    input.taxEnabled && (input.taxRateBps ?? 0) > 0
      ? Math.trunc((taxableBase * Math.trunc(input.taxRateBps!)) / 10000)
      : 0;

  const invoiceTotalPaise = Math.max(0, subtotalPaise + taxPaise - discountPaise);
  const previousBalancePaise = Math.trunc(input.previousBalancePaise);
  const totalPayablePaise = previousBalancePaise + invoiceTotalPaise;
  const amountReceivedPaise = Math.max(0, Math.trunc(input.amountReceivedPaise));
  const closingBalancePaise = totalPayablePaise - amountReceivedPaise;

  return {
    subtotalPaise,
    taxPaise,
    discountPaise,
    invoiceTotalPaise,
    previousBalancePaise,
    totalPayablePaise,
    amountReceivedPaise,
    closingBalancePaise,
    closingClassification: classifyBalance(closingBalancePaise),
  };
}
