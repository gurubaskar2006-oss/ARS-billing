'use client';

import * as React from 'react';
import { useTheme } from '@/components/providers/ThemeProvider';
import { Monitor, Moon, Sun } from 'lucide-react';
import { GlassDropdown } from '@/components/glass';

const emptySubscribe = () => () => {};

export function ThemeSwitcher() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const currentIcon = !mounted ? (
    <Sun className="h-4 w-4" />
  ) : resolvedTheme === 'dark' ? (
    <Moon className="h-4 w-4" />
  ) : (
    <Sun className="h-4 w-4" />
  );

  return (
    <GlassDropdown
      trigger={
        <button
          type="button"
          aria-label="Switch theme"
          title={`Theme: ${mounted ? theme : 'system'}`}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full glass-surface text-[var(--text-primary)] hover:border-[var(--accent-primary)]/40 transition-colors cursor-pointer"
        >
          {currentIcon}
        </button>
      }
      items={[
        { label: 'Light', icon: <Sun className="h-4 w-4" />, onSelect: () => setTheme('light') },
        { label: 'Dark', icon: <Moon className="h-4 w-4" />, onSelect: () => setTheme('dark') },
        { label: 'System', icon: <Monitor className="h-4 w-4" />, onSelect: () => setTheme('system') },
      ]}
    />
  );
}
