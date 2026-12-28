'use client';

import * as React from 'react';
import { ThemeProvider } from './ThemeProvider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { LanguageProvider } from './LanguageProvider';
import { PwaUpdateBanner } from '@/components/pwa/PwaUpdateBanner';

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 20_000,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <ThemeProvider>
      <LanguageProvider>
        <QueryClientProvider client={queryClient}>
          {children}
          <PwaUpdateBanner />
          <Toaster
            position="top-right"
            richColors
            toastOptions={{
              className: 'glass-surface-strong text-[var(--text-primary)]',
            }}
          />
        </QueryClientProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
