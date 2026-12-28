import { requireBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { OnionBillClient } from '@/components/billing/OnionBillClient';
import { filterAndOrderOnionProducts } from '@/lib/catalogue/onion-products';
import { SHOP_BRANDING } from '@/config/branding';

export default async function OnionBillingPage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string; duplicate?: string }>;
}) {
  const { customerId, duplicate } = await searchParams;
  const ctx = await requireBusinessContext();
  const supabase = await createClient();

  const [
    { data: customers },
    { data: products },
    { data: preferredPrices },
    { data: priceHistory },
  ] = await Promise.all([
    supabase
      .from('customers')
      .select('*')
      .eq('business_id', ctx.businessId)
      .eq('is_active', true)
      .order('name', { ascending: true }),
    supabase
      .from('products')
      .select('*')
      .eq('business_id', ctx.businessId)
      .eq('is_active', true)
      .order('sort_order', { ascending: true }),
    supabase
      .from('customer_product_prices')
      .select('*')
      .eq('business_id', ctx.businessId),
    supabase
      .from('product_price_history')
      .select('product_id, changed_at')
      .eq('business_id', ctx.businessId)
      .order('changed_at', { ascending: false })
      .limit(100),
  ]);

  // Strict exact 3-variety Onion Billing filter (Small, Medium, Large Onion — never includes Garlic)
  const onionProducts = filterAndOrderOnionProducts(products ?? []);

  // Build latest price update timestamp per product
  const lastUpdatedMap: Record<string, string> = {};
  for (const h of priceHistory ?? []) {
    if (!lastUpdatedMap[h.product_id]) {
      lastUpdatedMap[h.product_id] = h.changed_at;
    }
  }

  let duplicateItems: Array<{
    productId: string;
    quantity: string;
    unit: string;
    unitPricePaise: number;
    bagCount?: number | null;
    bagWeightsKg?: number[] | null;
    pricingBasis?: 'per_kg' | 'per_unit';
  }> = [];
  let duplicateCustomerId = customerId;

  if (duplicate) {
    const { data: inv } = await supabase
      .from('invoices')
      .select('customer_id')
      .eq('id', duplicate)
      .eq('business_id', ctx.businessId)
      .single();
    if (inv) duplicateCustomerId = inv.customer_id;

    const { data: invItems } = await supabase
      .from('invoice_items')
      .select('product_id, quantity, quantity_milli, unit, unit_price_paise, bag_count, bag_weights_kg, pricing_basis')
      .eq('invoice_id', duplicate)
      .eq('business_id', ctx.businessId);

    duplicateItems = (invItems ?? []).map((it) => ({
      productId: it.product_id,
      quantity: it.quantity_milli ? String(it.quantity_milli / 1000) : String(it.quantity),
      unit: it.unit,
      unitPricePaise: it.unit_price_paise,
      bagCount: it.bag_count ?? null,
      bagWeightsKg: it.bag_weights_kg ?? null,
      pricingBasis: it.pricing_basis === 'per_unit' ? 'per_unit' : 'per_kg',
    }));
  }

  return (
    <OnionBillClient
      businessId={ctx.businessId}
      businessName={ctx.business.name}
      businessAddress={ctx.business.address}
      businessPhone={ctx.business.contact_number}
      businessSecondaryPhone={ctx.settings.secondary_contact || SHOP_BRANDING.secondaryContact}
      businessShopNumber={ctx.settings.shop_number || SHOP_BRANDING.shopNumber}
      businessDescription={ctx.settings.business_description || SHOP_BRANDING.shopSubtitle}
      businessGpayNumber={ctx.settings.gpay_number || SHOP_BRANDING.gpayNumber}
      businessGstin={ctx.settings.gstin}
      businessFooter={ctx.settings.invoice_footer}
      timezone={ctx.settings.timezone}
      initialCustomers={customers ?? []}
      products={onionProducts}
      preferredPrices={preferredPrices ?? []}
      lastUpdatedMap={lastUpdatedMap}
      preselectedCustomerId={duplicateCustomerId}
      duplicateItems={duplicateItems}
      taxEnabled={ctx.settings.tax_enabled}
      defaultTaxRateBps={ctx.settings.default_tax_rate_bps}
    />
  );
}
