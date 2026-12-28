import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

describe('ARS Garden Billing — PWA Manifest & Service Worker Safety', () => {
  it('configures manifest.webmanifest with ARS Garden identity, standalone mode, and PNG + maskable icons', () => {
    const raw = fs.readFileSync(path.join(ROOT, 'public/manifest.webmanifest'), 'utf8');
    const manifest = JSON.parse(raw) as {
      name: string;
      short_name: string;
      description: string;
      start_url: string;
      scope: string;
      display: string;
      theme_color: string;
      background_color: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    };

    expect(manifest.name).toBe('ARS Garden Billing');
    expect(manifest.short_name).toBe('ARS Billing');
    expect(manifest.description).toContain('Wholesale Onion and Function Order Billing Software');
    expect(manifest.start_url).toBe('/billing/onion');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe('#7A1E24');

    const iconSrcs = manifest.icons.map((i) => i.src);
    expect(iconSrcs).toContain('/icons/icon-192.png');
    expect(iconSrcs).toContain('/icons/icon-512.png');
    expect(iconSrcs).toContain('/icons/icon-maskable-192.png');
    expect(iconSrcs).toContain('/icons/icon-maskable-512.png');

    for (const icon of manifest.icons) {
      const iconPath = path.join(ROOT, 'public', icon.src.replace(/^\//, ''));
      expect(fs.existsSync(iconPath), `Missing icon file: ${icon.src}`).toBe(true);
      expect(fs.statSync(iconPath).size).toBeGreaterThan(200);
    }
  });

  it('enforces safe non-disruptive Service Worker updates and never caches API or Supabase calls', () => {
    const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');

    // Must NOT force skipWaiting inside install handler (ignoring comments)
    const installBlock = sw
      .slice(sw.indexOf("'install'"), sw.indexOf("'activate'"))
      .replace(/\/\/.*$/gm, '');
    expect(installBlock).not.toContain('skipWaiting()');

    // Must support explicit SKIP_WAITING & CLEAR_CACHES messages
    expect(sw).toContain("type === 'SKIP_WAITING'");
    expect(sw).toContain("type === 'CLEAR_CACHES'");

    // Must bypass API, Supabase, RSC, and navigation requests
    expect(sw).toContain("url.pathname.startsWith('/api/')");
    expect(sw).toContain("url.hostname.includes('supabase.co')");
    expect(sw).toContain("request.mode === 'navigate'");
  });

  it('redirects login and root directly to /billing/onion', () => {
    const rootPage = fs.readFileSync(path.join(ROOT, 'src/app/page.tsx'), 'utf8');
    const loginPage = fs.readFileSync(path.join(ROOT, 'src/app/(auth)/login/page.tsx'), 'utf8');
    expect(rootPage).toContain("redirect('/billing/onion')");
    expect(loginPage).toContain("'/billing/onion'");
  });
});
