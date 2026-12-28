/**
 * Centralized Client Shop Branding Configuration — ARS GARDEN VEGETABLES
 *
 * Confirmed client business details (no invented GSTIN or Tamil shop name).
 * Override via environment variables if needed.
 */

export const SHOP_BRANDING = {
  shopName: process.env.NEXT_PUBLIC_SHOP_NAME || 'ARS GARDEN VEGETABLES',
  shopSubtitle: process.env.NEXT_PUBLIC_SHOP_SUBTITLE || 'Onion & Potato Commission Agent',
  shopNumber: process.env.NEXT_PUBLIC_SHOP_NUMBER || 'A-104',
  shopLogoUrl: process.env.NEXT_PUBLIC_SHOP_LOGO_URL || '/icons/icon-192.svg',
  shopAddress:
    process.env.NEXT_PUBLIC_SHOP_ADDRESS || 'Periyar Vegetable Market, Koyambedu, Chennai – 600092',
  ownerName: process.env.NEXT_PUBLIC_OWNER_NAME || 'Abishek',
  contactNumber: process.env.NEXT_PUBLIC_CONTACT_NUMBER || '9840788756',
  secondaryContact: process.env.NEXT_PUBLIC_SECONDARY_CONTACT || '9884993328',
  gpayNumber: process.env.NEXT_PUBLIC_GPAY_NUMBER || '9840788756',
  whatsappNumber: process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '',
  email: process.env.NEXT_PUBLIC_SHOP_EMAIL || '',
  invoicePrefix: process.env.NEXT_PUBLIC_INVOICE_PREFIX || 'ON',
  appIcon: '/icons/icon-192.svg',
  brandAccentColor: process.env.NEXT_PUBLIC_BRAND_ACCENT || '#7A1E24',
  billMaroonColor: '#7A1E24',
  developerCredit: 'Developed by 6th Civilians Corporation',
} as const;
