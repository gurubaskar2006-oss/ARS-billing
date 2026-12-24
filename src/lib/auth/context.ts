import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { Business, BusinessRole, BusinessSettings } from '@/types/database';

export interface BusinessContext {
  userId: string;
  userEmail: string | null;
  businessId: string;
  role: BusinessRole;
  business: Business;
  settings: BusinessSettings;
}

export function isBackendConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/**
 * Resolves the authenticated owner/member and restricts access to the client's authorized business.
 */
export const requireBusinessContext = cache(async (): Promise<BusinessContext> => {
  if (!isBackendConfigured()) {
    console.error('[BillingService] Backend environment configuration is missing.');
    redirect('/login?status=unavailable');
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect('/login');
  }

  const lockedBusinessId = process.env.NEXT_PUBLIC_BUSINESS_ID?.trim();
  let memberQuery = supabase
    .from('business_members')
    .select('business_id, role')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .limit(1);

  if (lockedBusinessId) {
    memberQuery = memberQuery.eq('business_id', lockedBusinessId);
  }

  const { data: membership, error: memberError } = await memberQuery.maybeSingle();

  if (memberError || !membership) {
    redirect('/login?status=unauthorized');
  }

  const [{ data: business }, { data: settings }] = await Promise.all([
    supabase.from('businesses').select('*').eq('id', membership.business_id).single(),
    supabase.from('business_settings').select('*').eq('business_id', membership.business_id).single(),
  ]);

  if (!business || !settings) {
    redirect('/login?status=unauthorized');
  }

  return {
    userId: user.id,
    userEmail: user.email ?? null,
    businessId: membership.business_id,
    role: membership.role as BusinessRole,
    business: business as Business,
    settings: settings as BusinessSettings,
  };
});

/**
 * Used in Server Actions & API routes to enforce authentication and single-business membership.
 */
export async function getApiBusinessContext(): Promise<BusinessContext | null> {
  if (!isBackendConfigured()) {
    console.error('[BillingService] Backend environment configuration is missing.');
    return null;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const lockedBusinessId = process.env.NEXT_PUBLIC_BUSINESS_ID?.trim();
  let memberQuery = supabase
    .from('business_members')
    .select('business_id, role')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .limit(1);

  if (lockedBusinessId) {
    memberQuery = memberQuery.eq('business_id', lockedBusinessId);
  }

  const { data: membership } = await memberQuery.maybeSingle();
  if (!membership) return null;

  const [{ data: business }, { data: settings }] = await Promise.all([
    supabase.from('businesses').select('*').eq('id', membership.business_id).single(),
    supabase.from('business_settings').select('*').eq('business_id', membership.business_id).single(),
  ]);

  if (!business || !settings) return null;

  return {
    userId: user.id,
    userEmail: user.email ?? null,
    businessId: membership.business_id,
    role: membership.role as BusinessRole,
    business: business as Business,
    settings: settings as BusinessSettings,
  };
}
