import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { Noto_Sans_Tamil } from 'next/font/google';
import './globals.css';
import { AppProviders } from '@/components/providers/AppProviders';
import { SHOP_BRANDING } from '@/config/branding';

const shopSans = localFont({
  src: '../../public/fonts/NotoSans.ttf',
  variable: '--font-shop-sans',
  display: 'swap',
});

const notoTamil = Noto_Sans_Tamil({
  subsets: ['tamil'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-tamil-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'ARS Garden Billing',
  description: 'Customized Wholesale Onion and Function Order Billing Software — Developed by 6TH CIVILIANS',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { url: '/icons/icon-192.svg', type: 'image/svg+xml' },
    ],
    apple: [{ url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'ARS Billing',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: SHOP_BRANDING.brandAccentColor },
    { media: '(prefers-color-scheme: dark)', color: '#0B100F' },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${shopSans.variable} ${notoTamil.variable}`} suppressHydrationWarning>
      <body className="min-h-screen font-sans antialiased glass-ambient-bg">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
