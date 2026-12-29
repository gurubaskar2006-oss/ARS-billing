'use client';

import * as React from 'react';
import { Wallet, CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import { GlassButton, GlassCard, GlassInput, GlassSelect } from '@/components/glass';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { formatINR, paiseToRupeesNumber, rupeesToPaise } from '@/lib/financial/money';
import type { PaymentMethod } from '@/types/database';

export type BillPaymentStatus = 'paid' | 'partial' | 'unpaid';

export interface PaymentSummaryResult {
  status: BillPaymentStatus;
  label: string;
  remainingBalancePaise: number;
  isOverpaid: boolean;
}

export function computePaymentSummary(
  grandTotalPaise: number,
  amountReceivedPaise: number
): PaymentSummaryResult {
  const total = Math.max(0, Math.trunc(grandTotalPaise));
  const received = Math.max(0, Math.trunc(amountReceivedPaise));

  if (total === 0) {
    return {
      status: received > 0 ? 'paid' : 'unpaid',
      label: received > 0 ? 'Paid' : 'Unpaid',
      remainingBalancePaise: 0,
      isOverpaid: received > 0,
    };
  }
  if (received >= total) {
    return {
      status: 'paid',
      label: 'Paid',
      remainingBalancePaise: 0,
      isOverpaid: received > total,
    };
  }
  if (received > 0) {
    return {
      status: 'partial',
      label: 'Partially Paid',
      remainingBalancePaise: total - received,
      isOverpaid: false,
    };
  }
  return {
    status: 'unpaid',
    label: 'Unpaid',
    remainingBalancePaise: total,
    isOverpaid: false,
  };
}

export function PaymentDetailsPanel({
  grandTotalPaise,
  amountReceivedRupees,
  onAmountReceivedChange,
  paymentMethod,
  onPaymentMethodChange,
  notes,
  onNotesChange,
  accentClass = 'emerald',
}: {
  grandTotalPaise: number;
  amountReceivedRupees: string;
  onAmountReceivedChange: (value: string) => void;
  paymentMethod: PaymentMethod;
  onPaymentMethodChange: (method: PaymentMethod) => void;
  notes: string;
  onNotesChange: (value: string) => void;
  accentClass?: 'emerald' | 'amber';
}) {
  const { t } = useLanguage();
  const parsedReceivedPaise = React.useMemo(() => {
    const trimmed = amountReceivedRupees.trim();
    if (!trimmed) return 0;
    try {
      const p = rupeesToPaise(trimmed);
      return p < 0 ? 0 : p;
    } catch {
      return 0;
    }
  }, [amountReceivedRupees]);

  const summary = computePaymentSummary(grandTotalPaise, parsedReceivedPaise);

  const handleFullPayment = () => {
    onAmountReceivedChange(String(paiseToRupeesNumber(grandTotalPaise)));
  };

  const handleNoPayment = () => {
    onAmountReceivedChange('0');
  };

  const handleReceivedInput = (raw: string) => {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    onAmountReceivedChange(parts.length <= 2 ? cleaned : `${parts[0]}.${parts.slice(1).join('')}`);
  };

  const statusStyles: Record<BillPaymentStatus, string> = {
    paid: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300',
    partial: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300',
    unpaid: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-500/20 dark:text-red-300',
  };

  const StatusIcon =
    summary.status === 'paid'
      ? CheckCircle2
      : summary.status === 'partial'
        ? Clock
        : AlertCircle;

  const borderTint =
    accentClass === 'amber' ? 'border-amber-500/35' : 'border-[var(--accent-primary)]/30';

  return (
    <div className="space-y-4">
      {/* Permanent Payment Details Section (NOT collapsible, NOT optional) */}
      <GlassCard variant="strong" className={`p-4 sm:p-5 space-y-4 bg-[var(--bg-elevated)] border-2 ${borderTint}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-[var(--accent-primary)]" />
            <h3 className="text-base font-bold text-[var(--text-primary)]">
              {t('pay.title')}
            </h3>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${statusStyles[summary.status]}`}
          >
            <StatusIcon className="h-3.5 w-3.5" />
            {summary.status === 'paid'
              ? t('pay.paid')
              : summary.status === 'partial'
                ? t('pay.partial')
                : t('pay.unpaid')}
          </span>
        </div>

        {/* Summary Numbers Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--glass-border)] p-3">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">{t('pay.grandTotal')}</p>
            <p className="text-xl font-bold text-[var(--text-primary)] tabular-nums mt-0.5">
              {formatINR(grandTotalPaise)}
            </p>
          </div>
          <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 p-3">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {t('pay.received')}
            </p>
            <p className="text-xl font-bold text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5">
              {formatINR(parsedReceivedPaise)}
            </p>
          </div>
          <div className="rounded-xl bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-800/40 p-3">
            <p className="text-xs font-semibold text-red-700 dark:text-red-300">
              {t('pay.remaining')}
            </p>
            <p className="text-xl font-bold text-red-700 dark:text-red-300 tabular-nums mt-0.5">
              {formatINR(summary.remainingBalancePaise)}
            </p>
          </div>
        </div>

        {/* Quick Payment Actions */}
        <div className="flex flex-wrap gap-2">
          <GlassButton
            type="button"
            size="sm"
            variant="outline"
            onClick={handleFullPayment}
            disabled={grandTotalPaise === 0}
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {t('pay.fullPayment')} ({formatINR(grandTotalPaise)})
          </GlassButton>
          <GlassButton type="button" size="sm" variant="outline" onClick={handleNoPayment}>
            {t('pay.noPayment')}
          </GlassButton>
        </div>

        {/* Payment Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <GlassInput
            id="payment-received-input"
            label={`${t('pay.received')} (₹)  [F6]`}
            type="text"
            inputMode="decimal"
            placeholder="0"
            value={amountReceivedRupees}
            onChange={(e) => handleReceivedInput(e.target.value)}
          />
          <GlassSelect
            label={t('pay.method')}
            value={paymentMethod}
            onChange={(e) => onPaymentMethodChange(e.target.value as PaymentMethod)}
          >
            <option value="cash">{t('pay.cash')}</option>
            <option value="upi">{t('pay.upi')}</option>
            <option value="bank_transfer">{t('pay.bank')}</option>
            <option value="other">{t('pay.other')}</option>
          </GlassSelect>
        </div>

        {summary.isOverpaid && (
          <div
            role="alert"
            className="rounded-xl bg-[var(--status-error-bg)] border border-[var(--status-error)]/30 px-3.5 py-2.5 text-xs font-semibold text-[var(--status-error)]"
          >
            Amount received ({formatINR(parsedReceivedPaise)}) is more than the Grand Total (
            {formatINR(grandTotalPaise)}). Please correct the amount before saving.
          </div>
        )}
      </GlassCard>

      {/* Separate Optional Bill Notes */}
      <GlassCard className="p-4 bg-[var(--bg-elevated)]">
        <GlassInput
          label={t('pay.notesLabel')}
          placeholder={t('pay.notesPlaceholder')}
          value={notes}
          onChange={(e) => onNotesChange(e.target.value)}
        />
      </GlassCard>
    </div>
  );
}
