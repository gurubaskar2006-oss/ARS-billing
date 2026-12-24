import { NextResponse } from 'next/server';
import { SHOP_BRANDING } from '@/config/branding';

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: SHOP_BRANDING.shopName,
    developer: '6th Civilians Corporation',
    timestamp: new Date().toISOString(),
  });
}
