/**
 * Pure Financial Math & Statement Filtering for Customer & Supplier Account Books
 * All monetary amounts are strictly integer paise (1 INR = 100 paise).
 */

import { formatINR } from '@/lib/financial/money';

export interface AccountLedgerLike {
  created_at: string;
  debit_paise: number;
  credit_paise: number;
  balance_after_paise: number;
  description: string;
  reference_info?: string | null;
}

export interface AccountSummaryMetrics {
  moneyToReceivePaise: number;
  customerAdvancePaise: number;
  moneyToPayPaise: number;
  supplierAdvancePaise: number;
}

export function computeAccountSummaryMetrics(
  customers: Array<{ current_balance_paise: number }>,
  suppliers: Array<{ current_balance_paise: number }>
): AccountSummaryMetrics {
  let moneyToReceivePaise = 0;
  let customerAdvancePaise = 0;
  for (const c of customers) {
    if (c.current_balance_paise > 0) moneyToReceivePaise += c.current_balance_paise;
    else if (c.current_balance_paise < 0) customerAdvancePaise += Math.abs(c.current_balance_paise);
  }

  let moneyToPayPaise = 0;
  let supplierAdvancePaise = 0;
  for (const s of suppliers) {
    if (s.current_balance_paise > 0) moneyToPayPaise += s.current_balance_paise;
    else if (s.current_balance_paise < 0) supplierAdvancePaise += Math.abs(s.current_balance_paise);
  }

  return {
    moneyToReceivePaise,
    customerAdvancePaise,
    moneyToPayPaise,
    supplierAdvancePaise,
  };
}

export interface StatementWindowResult<T extends AccountLedgerLike> {
  openingBalancePaise: number;
  totalDebitPaise: number;
  totalCreditPaise: number;
  closingBalancePaise: number;
  entries: T[];
}

export function computeStatementForRange<T extends AccountLedgerLike>(
  allEntriesAsc: T[],
  startDate?: string, // YYYY-MM-DD inclusive (IST)
  endDate?: string    // YYYY-MM-DD inclusive (IST)
): StatementWindowResult<T> {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  let openingBalancePaise = 0;
  let totalDebitPaise = 0;
  let totalCreditPaise = 0;
  const entries: T[] = [];

  for (const entry of allEntriesAsc) {
    const dayKey = formatter.format(new Date(entry.created_at));
    if (startDate && dayKey < startDate) {
      openingBalancePaise += entry.debit_paise - entry.credit_paise;
      continue;
    }
    if (endDate && dayKey > endDate) {
      continue;
    }
    totalDebitPaise += entry.debit_paise;
    totalCreditPaise += entry.credit_paise;
    entries.push(entry);
  }

  return {
    openingBalancePaise,
    totalDebitPaise,
    totalCreditPaise,
    closingBalancePaise: openingBalancePaise + totalDebitPaise - totalCreditPaise,
    entries,
  };
}

export function buildCustomerReminderWhatsAppText(params: {
  businessName: string;
  customerName: string;
  balancePaise: number;
}): string {
  if (params.balancePaise > 0) {
    return [
      `Hello ${params.customerName},`,
      ``,
      `Pending Balance: ${formatINR(params.balancePaise)}`,
      ``,
      `Please arrange payment at your convenience. Thank you! — ${params.businessName}`,
    ].join('\n');
  }
  return [
    `Hello ${params.customerName},`,
    ``,
    params.balancePaise < 0
      ? `Advance Credit: ${formatINR(Math.abs(params.balancePaise))}`
      : `Account Status: Settled (₹0 pending)`,
    ``,
    `Thank you! — ${params.businessName}`,
  ].join('\n');
}

export function buildSupplierStatementWhatsAppText(params: {
  businessName: string;
  supplierName: string;
  balancePaise: number;
}): string {
  const statusLine =
    params.balancePaise > 0
      ? `Outstanding Payable: ${formatINR(params.balancePaise)}`
      : params.balancePaise < 0
        ? `Advance Paid: ${formatINR(Math.abs(params.balancePaise))}`
        : `Account Status: Settled (₹0 pending)`;
  return [
    `Hello ${params.supplierName},`,
    ``,
    statusLine,
    ``,
    `Account statement attached. Thank you! — ${params.businessName}`,
  ].join('\n');
}
