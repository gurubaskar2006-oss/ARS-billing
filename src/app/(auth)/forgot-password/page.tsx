'use client';

import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Mail, ArrowLeft } from 'lucide-react';
import { GlassButton, GlassCard, GlassInput } from '@/components/glass';
import { createClient } from '@/lib/supabase/client';

export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [sent, setSent] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      setSent(true);
      toast.success('Password reset link sent to your email.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to send reset email');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <GlassCard variant="strong" className="w-full max-w-md p-6 sm:p-8 space-y-5">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-primary)]">Reset Password</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Enter your email to receive a secure password reset link.
          </p>
        </div>

        {sent ? (
          <div className="rounded-[var(--radius-control)] bg-[var(--status-success-bg)] p-4 text-sm text-[var(--status-success)]">
            Check your inbox for the reset link. You can close this window or return to login.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <GlassInput
              label="Email Address"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              leftIcon={<Mail className="h-4 w-4" />}
            />
            <GlassButton type="submit" className="w-full" loading={loading}>
              Send Reset Link
            </GlassButton>
          </form>
        )}

        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-primary)] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Sign In
        </Link>
      </GlassCard>
    </div>
  );
}
