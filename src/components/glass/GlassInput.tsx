'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

export interface GlassInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  leftIcon?: React.ReactNode;
  rightElement?: React.ReactNode;
}

export const GlassInput = React.forwardRef<HTMLInputElement, GlassInputProps>(
  ({ className, label, error, hint, leftIcon, rightElement, id, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-medium tracking-wide text-[var(--text-secondary)]"
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <span className="pointer-events-none absolute left-3.5 text-[var(--text-muted)]">
              {leftIcon}
            </span>
          )}
          <input
            id={inputId}
            ref={ref}
            className={cn(
              'min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--bg-elevated)]/80 px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors',
              'focus:border-[var(--accent-primary)] focus:bg-[var(--bg-elevated)] focus:outline-none',
              'disabled:cursor-not-allowed disabled:opacity-50',
              leftIcon && 'pl-10',
              rightElement && 'pr-10',
              error && 'border-[var(--status-error)] focus:border-[var(--status-error)]',
              className
            )}
            {...props}
          />
          {rightElement && (
            <span className="absolute right-2.5 flex items-center">{rightElement}</span>
          )}
        </div>
        {error && <p className="text-xs text-[var(--status-error)]">{error}</p>}
        {!error && hint && <p className="text-xs text-[var(--text-muted)]">{hint}</p>}
      </div>
    );
  }
);
GlassInput.displayName = 'GlassInput';

export interface GlassSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

export const GlassSelect = React.forwardRef<HTMLSelectElement, GlassSelectProps>(
  ({ className, label, error, id, children, ...props }, ref) => {
    const generatedId = React.useId();
    const selectId = id ?? generatedId;

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label
            htmlFor={selectId}
            className="block text-xs font-medium tracking-wide text-[var(--text-secondary)]"
          >
            {label}
          </label>
        )}
        <select
          id={selectId}
          ref={ref}
          className={cn(
            'min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--bg-elevated)]/85 px-3.5 py-2 text-sm text-[var(--text-primary)] transition-colors',
            'focus:border-[var(--accent-primary)] focus:outline-none',
            error && 'border-[var(--status-error)]',
            className
          )}
          {...props}
        >
          {children}
        </select>
        {error && <p className="text-xs text-[var(--status-error)]">{error}</p>}
      </div>
    );
  }
);
GlassSelect.displayName = 'GlassSelect';

export interface GlassTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export const GlassTextarea = React.forwardRef<HTMLTextAreaElement, GlassTextareaProps>(
  ({ className, label, error, id, ...props }, ref) => {
    const generatedId = React.useId();
    const textareaId = id ?? generatedId;

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label
            htmlFor={textareaId}
            className="block text-xs font-medium tracking-wide text-[var(--text-secondary)]"
          >
            {label}
          </label>
        )}
        <textarea
          id={textareaId}
          ref={ref}
          className={cn(
            'min-h-22 w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--bg-elevated)]/80 px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors',
            'focus:border-[var(--accent-primary)] focus:bg-[var(--bg-elevated)] focus:outline-none',
            error && 'border-[var(--status-error)]',
            className
          )}
          {...props}
        />
        {error && <p className="text-xs text-[var(--status-error)]">{error}</p>}
      </div>
    );
  }
);
GlassTextarea.displayName = 'GlassTextarea';
