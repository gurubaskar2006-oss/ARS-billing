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
          ? 'bg-emerald-50/90 dark:bg-emerald-950/35'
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
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          placeholder=""
          aria-label={`Quantity for ${englishName}`}
          value={quantity}
          onKeyDown={onKeyDown}
          onChange={(e) => onQuantityChange(rowKey, e.target.value)}
          className={`w-full min-h-10 rounded-lg border px-2.5 text-right text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
            isPopulated
              ? 'border-emerald-500 bg-white dark:bg-emerald-950/60 text-[var(--text-primary)]'
              : 'border-[var(--glass-border)] bg-white dark:bg-[var(--bg-elevated)] text-[var(--text-primary)]'
          }`}
        />
      </td>
      <td className="py-1.5 px-2">
        <input
          data-sheet-input="true"
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          placeholder=""
          aria-label={`Rate for ${englishName}`}
          value={rateRupees}
          onKeyDown={onKeyDown}
          onChange={(e) => onRateChange(rowKey, e.target.value)}
          className="w-full min-h-10 rounded-lg border border-[var(--glass-border)] bg-white dark:bg-[var(--bg-elevated)] px-2.5 text-right text-sm font-semibold text-[var(--text-primary)] tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
      </td>
      <td className="py-2 px-3 text-right font-bold tabular-nums text-[var(--text-primary)]">
        {isPopulated ? formatINR(lineTotalPaise) : ''}
      </td>
    </tr>
  );
});
