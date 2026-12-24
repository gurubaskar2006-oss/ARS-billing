/**
 * Centralized Client Shop Branding Configuration
 *
 * Replace or override via environment variables once the client's final
 * shop name, logo, and contact details are provided.
 */

export const SHOP_BRANDING = {
  shopName: process.env.NEXT_PUBLIC_SHOP_NAME || 'Onion Wholesale',
  shopSubtitle: process.env.NEXT_PUBLIC_SHOP_SUBTITLE || 'Onion Wholesale Merchant',
  shopLogoUrl: process.env.NEXT_PUBLIC_SHOP_LOGO_URL || '/icons/icon-192.svg',
  shopAddress: process.env.NEXT_PUBLIC_SHOP_ADDRESS || 'APMC Market Yard',
  ownerName: process.env.NEXT_PUBLIC_OWNER_NAME || 'Owner',
  contactNumber: process.env.NEXT_PUBLIC_CONTACT_NUMBER || '',
  whatsappNumber: process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '',
  email: process.env.NEXT_PUBLIC_SHOP_EMAIL || '',
  invoicePrefix: process.env.NEXT_PUBLIC_INVOICE_PREFIX || 'INV',
  appIcon: '/icons/icon-192.svg',
  brandAccentColor: process.env.NEXT_PUBLIC_BRAND_ACCENT || '#176B50',
  developerCredit: 'Developed by 6th Civilians Corporation',
} as const;
