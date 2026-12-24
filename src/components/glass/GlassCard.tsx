import * as React from 'react';
import { cn } from '@/lib/utils';

export interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'strong' | 'subtle';
  interactive?: boolean;
}

export const GlassCard = React.forwardRef<HTMLDivElement, GlassCardProps>(
  ({ className, variant = 'default', interactive = false, children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          'rounded-[var(--radius-glass)] transition-all duration-200',
          variant === 'strong'
            ? 'glass-surface-strong'
            : variant === 'subtle'
              ? 'bg-[var(--bg-elevated)]/60 border border-[var(--glass-border)]'
              : 'glass-surface',
          interactive &&
            'hover:border-[var(--accent-secondary)]/50 hover:shadow-lg active:scale-[0.99] cursor-pointer',
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);
GlassCard.displayName = 'GlassCard';

export const GlassPanel = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('glass-surface-strong rounded-[var(--radius-glass)] p-4 sm:p-6', className)}
      {...props}
    >
      {children}
    </div>
  )
);
GlassPanel.displayName = 'GlassPanel';
