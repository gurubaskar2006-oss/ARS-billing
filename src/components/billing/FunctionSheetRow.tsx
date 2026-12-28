'use client';

import * as React from 'react';
import { formatINR } from '@/lib/financial/money';

export interface FunctionSheetRowProps {
  rowKey: string;
  serialNumber: number;
  tamilName: string;
  englishName: string;
  unit: string;
  quantity: string;
  rateRupees: string;
  lineTotalPaise: number;
  isPopulated: boolean;
  onQuantityChange: (rowKey: string, value: string) => void;
  onRateChange: (rowKey: string, value: string) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

function sanitizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 2) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('')}`;
}

export const FunctionSheetRow = React.memo(function FunctionSheetRow({
  rowKey,
  serialNumber,
  tamilName,
  englishName,
  unit,
  quantity,
  rateRupees,
  lineTotalPaise,
  isPopulated,
  onQuantityChange,
  onRateChange,
  onKeyDown,
}: FunctionSheetRowProps) {
  return (
    <tr
      className={
        isPopulated
          ? 'bg-emerald-500/12 dark:bg-emerald-500/15'
          : 'hover:bg-[var(--bg-canvas)]/70'
      }
    >
      <td className="py-2 px-2.5 text-center text-xs font-semibold text-[var(--text-secondary)]">
        {serialNumber}
      </td>
      <td className="py-2 px-2.5 font-semibold text-[var(--text-primary)]">{tamilName}</td>
      <td className="py-2 px-2.5 text-[var(--text-secondary)] font-medium">
        {englishName}
        <span className="ml-1.5 text-[11px] text-[var(--text-muted)]">({unit})</span>
      </td>
      <td className="py-1.5 px-2">
        <input
          data-sheet-input="true"
          type="text"
          inputMode="decimal"
          placeholder="0"
          aria-label={`Quantity for ${englishName}`}
          value={quantity}
          onKeyDown={onKeyDown}
          onChange={(e) => onQuantityChange(rowKey, sanitizeDecimalInput(e.target.value))}
          className={`w-full min-h-10 rounded-lg border px-2.5 text-right text-sm font-semibold tabular-nums placeholder:text-[var(--text-muted)]/50 focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
            isPopulated
              ? 'border-emerald-500 bg-[var(--bg-elevated)] text-[var(--text-primary)]'
              : 'border-[var(--glass-border)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
          }`}
        />
      </td>
      <td className="py-1.5 px-2">
        <input
          data-sheet-input="true"
          type="text"
          inputMode="decimal"
          placeholder="0"
          aria-label={`Rate for ${englishName}`}
          value={rateRupees}
          onKeyDown={onKeyDown}
          onChange={(e) => onRateChange(rowKey, sanitizeDecimalInput(e.target.value))}
          className="w-full min-h-10 rounded-lg border border-[var(--glass-border)] bg-[var(--bg-canvas)] px-2.5 text-right text-sm font-semibold text-[var(--text-primary)] tabular-nums placeholder:text-[var(--text-muted)]/50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
      </td>
      <td className="py-2 px-3 text-right font-bold tabular-nums text-[var(--text-primary)]">
        {isPopulated ? formatINR(lineTotalPaise) : ''}
      </td>
    </tr>
  );
});
