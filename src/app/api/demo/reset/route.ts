import { NextResponse } from 'next/server';
import { getApiBusinessContext } from '@/lib/auth/context';

/**
 * Protected Demo Reset Endpoint
 * Strictly refuses to run unless NEXT_PUBLIC_DEMO_MODE === 'true'
 * and the authenticated business has is_demo === true.
 */
export async function POST(request: Request) {
  if (process.env.NEXT_PUBLIC_DEMO_MODE !== 'true') {
    return NextResponse.json({ error: 'Demo reset is disabled in production' }, { status: 403 });
  }

  const ctx = await getApiBusinessContext();
  if (!ctx || !ctx.business.is_demo) {
    return NextResponse.json({ error: 'Only demo businesses can be reset' }, { status: 403 });
  }

  const secret = process.env.DEMO_RESET_SECRET;
  const authHeader = request.headers.get('x-demo-reset-secret');
  if (secret && authHeader !== secret) {
    return NextResponse.json({ error: 'Invalid demo reset secret' }, { status: 403 });
  }

  return NextResponse.json({
    ok: true,
    message: 'Run `pnpm seed:demo` from CLI to re-seed the demo business safely.',
  });
}
