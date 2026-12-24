'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Lock, Mail, Eye, EyeOff, AlertCircle } from 'lucide-react';
import { GlassButton, GlassCard, GlassInput } from '@/components/glass';
import { createClient } from '@/lib/supabase/client';
import { ThemeSwitcher } from '@/components/layout/ThemeSwitcher';
import { SHOP_BRANDING } from '@/config/branding';

export function LoginForm({
  statusParam,
  redirectTo = '/billing/onion',
}: {
  statusParam?: string;
  redirectTo?: string;
}) {
  const router = useRouter();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [loading, setLoading] = React.useState(false);

  const isUnavailable = statusParam === 'unavailable';
  const isUnauthorized = statusParam === 'unauthorized';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(`Signed in to ${SHOP_BRANDING.shopName}`);
      router.push(redirectTo);
      router.refresh();
    } catch (err) {
      console.error('[Auth] Sign-in error:', err);
      toast.error('Unable to sign in right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-between p-4 sm:p-6">
      <div className="w-full flex justify-end">
        <ThemeSwitcher />
      </div>

      <GlassCard variant="strong" className="w-full max-w-md p-6 sm:p-8 space-y-6 my-auto">
        {/* Client Shop Identity */}
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-primary)]/10 border border-[var(--glass-border)] shadow-sm overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={SHOP_BRANDING.shopLogoUrl}
              alt={`${SHOP_BRANDING.shopName} logo`}
              className="h-11 w-11 object-contain"
            />
          </div>
          <div>
            <p className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              {SHOP_BRANDING.shopName}
            </p>
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              {SHOP_BRANDING.shopSubtitle}
            </p>
          </div>
        </div>

        <div className="border-t border-[var(--glass-border)] pt-5">
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Welcome back
          </h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Sign in with your authorized owner credentials to continue.
          </p>
        </div>

        {isUnavailable && (
          <div
            role="alert"
            className="rounded-[var(--radius-control)] bg-[var(--status-warning-bg)] p-3.5 text-xs text-[var(--status-warning)] flex gap-2.5"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Service Temporarily Unavailable</p>
              <p className="mt-0.5 opacity-90">
                The billing service is currently unavailable. Please contact your system administrator.
              </p>
            </div>
          </div>
        )}

        {isUnauthorized && (
          <div
            role="alert"
            className="rounded-[var(--radius-control)] bg-[var(--status-error-bg)] p-3.5 text-xs text-[var(--status-error)] flex gap-2.5"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Access Restricted</p>
              <p className="mt-0.5 opacity-90">
                This account is not authorized for {SHOP_BRANDING.shopName}.
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <GlassInput
            label="Email Address"
            type="email"
            required
            autoComplete="email"
            placeholder="owner@shop.in"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            leftIcon={<Mail className="h-4 w-4" />}
          />
          <GlassInput
            label="Password"
            type={showPassword ? 'text' : 'password'}
            required
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            leftIcon={<Lock className="h-4 w-4" />}
            rightElement={
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--accent-tint)] transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            }
          />

          <div className="flex justify-end">
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
            >
              Forgot password?
            </Link>
          </div>

          <GlassButton type="submit" className="w-full" size="lg" loading={loading}>
            Sign In
          </GlassButton>
        </form>
      </GlassCard>

      <footer className="py-4 text-center text-[11px] text-[var(--text-muted)]">
        {SHOP_BRANDING.developerCredit}
      </footer>
    </div>
  );
}
