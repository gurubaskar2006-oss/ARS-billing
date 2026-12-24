import * as React from 'react';
import { requireBusinessContext } from '@/lib/auth/context';
import { AppShell } from '@/components/layout/AppShell';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireBusinessContext();

  return (
    <AppShell
      businessName={ctx.business.name}
      ownerName={ctx.business.owner_name}
      isDemo={ctx.business.is_demo}
      timezone={ctx.settings.timezone}
    >
      {children}
    </AppShell>
  );
}
