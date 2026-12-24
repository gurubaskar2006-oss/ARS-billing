'use client';

import * as React from 'react';
import { Languages } from 'lucide-react';
import { useLanguage } from '@/components/providers/LanguageProvider';

export function LanguageSwitcher() {
  const { language, toggleLanguage } = useLanguage();
  const isTamil = language === 'ta';

  return (
    <button
      type="button"
      onClick={toggleLanguage}
      aria-label={isTamil ? 'Switch to English' : 'Switch to Tamil mode'}
      title={isTamil ? 'Switch to English mode' : 'தமிழ் முறைக்கு மாற்றவும்'}
      className={`inline-flex h-10 min-w-16 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-bold border transition-colors cursor-pointer ${
        isTamil
          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
          : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--glass-border)] hover:border-[var(--accent-primary)]/50'
      }`}
    >
      <Languages className="h-3.5 w-3.5 shrink-0" />
      <span>{isTamil ? 'EN' : 'தமிழ்'}</span>
    </button>
  );
}
