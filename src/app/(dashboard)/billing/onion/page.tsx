import { requireBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { OnionBillClient } from '@/components/billing/OnionBillClient';

export default async function OnionBillingPage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string; duplicate?: string }>;
}) {
  const { customerId, duplicate } = await searchParams;
  const ctx = await requireBusinessContext();
  const supabase = await createClient();

  const [{ data: customers }, { data: products }, { data: preferredPrices }] = await Promise.all([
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
  ]);

  // Filter onion products (fallback to all products if category column isn't populated yet)
  const onionProducts = (products ?? []).filter(
    (p) => !p.category || p.category === 'onions' || p.billing_module === 'onion' || p.billing_module === 'both'
  );

  let duplicateItems: Array<{
    productId: string;
    quantity: string;
    unit: string;
    unitPricePaise: number;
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
      .select('product_id, quantity, quantity_milli, unit, unit_price_paise')
      .eq('invoice_id', duplicate)
      .eq('business_id', ctx.businessId);

    duplicateItems = (invItems ?? []).map((it) => ({
      productId: it.product_id,
      quantity: it.quantity_milli ? String(it.quantity_milli / 1000) : String(it.quantity),
      unit: it.unit,
      unitPricePaise: it.unit_price_paise,
    }));
  }

  return (
    <OnionBillClient
      businessId={ctx.businessId}
      businessName={ctx.business.name}
      businessAddress={ctx.business.address}
      businessPhone={ctx.business.contact_number}
      businessGstin={ctx.settings.gstin}
      businessFooter={ctx.settings.invoice_footer}
      timezone={ctx.settings.timezone}
      initialCustomers={customers ?? []}
      products={onionProducts.length > 0 ? onionProducts : (products ?? [])}
      preferredPrices={preferredPrices ?? []}
      preselectedCustomerId={duplicateCustomerId}
      duplicateItems={duplicateItems}
      taxEnabled={ctx.settings.tax_enabled}
      defaultTaxRateBps={ctx.settings.default_tax_rate_bps}
    />
  );
}
