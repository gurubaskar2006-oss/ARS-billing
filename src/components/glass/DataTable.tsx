import * as React from 'react';
import { GlassCard } from './GlassCard';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  render: (row: T) => React.ReactNode;
}

export function DataTable<T>({
  data,
  columns,
  keyExtractor,
  mobileCardRender,
  emptyState,
  onRowClick,
}: {
  data: T[];
  columns: DataTableColumn<T>[];
  keyExtractor: (row: T) => string;
  mobileCardRender: (row: T) => React.ReactNode;
  emptyState?: React.ReactNode;
  onRowClick?: (row: T) => void;
}) {
  if (data.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  return (
    <>
      {/* Desktop / Tablet Table */}
      <GlassCard className="hidden md:block overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--glass-border)] text-xs font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className={`px-4 py-3.5 ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--glass-border)] text-sm">
              {data.map((row) => (
                <tr
                  key={keyExtractor(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={
                    onRowClick
                      ? 'cursor-pointer transition-colors hover:bg-[var(--accent-tint)]/60'
                      : 'transition-colors hover:bg-[var(--accent-tint)]/35'
                  }
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 py-3.5 ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {/* Mobile Card List (Zero Horizontal Overflow) */}
      <div className="space-y-3 md:hidden">
        {data.map((row) => (
          <div
            key={keyExtractor(row)}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            className={onRowClick ? 'cursor-pointer' : undefined}
          >
            {mobileCardRender(row)}
          </div>
        ))}
      </div>
    </>
  );
}
