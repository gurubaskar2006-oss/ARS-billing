import { requireBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { OnionBillClient } from '@/components/billing/OnionBillClient';
import { selectCanonicalSingleOnionProduct } from '@/lib/catalogue/onion-products';
import { SHOP_BRANDING } from '@/config/branding';

export default async function OnionBillingPage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string; duplicate?: string }>;
}) {
  const { customerId, duplicate } = await searchParams;
  const ctx = await requireBusinessContext();
  const supabase = await createClient();

  const [{ data: customers }, { data: products }] = await Promise.all([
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
  ]);

  const onionProduct = selectCanonicalSingleOnionProduct(products ?? []);

  let duplicateItems: Array<{
    bagCount: string;
    weightKg: string;
    rateRupees: string;
  }> = [];
  let duplicateWeighingCharge = '';
  let duplicateCustomerId = customerId;

  if (duplicate) {
    const { data: inv } = await supabase
      .from('invoices')
      .select('customer_id, weighing_charge_per_sack_paise')
      .eq('id', duplicate)
      .eq('business_id', ctx.businessId)
      .single();
    if (inv) {
      duplicateCustomerId = inv.customer_id;
      if (inv.weighing_charge_per_sack_paise && inv.weighing_charge_per_sack_paise > 0) {
        duplicateWeighingCharge = String(inv.weighing_charge_per_sack_paise / 100);
      }
    }

    const { data: invItems } = await supabase
      .from('invoice_items')
      .select('quantity, quantity_milli, unit_price_paise, bag_count')
      .eq('invoice_id', duplicate)
      .eq('business_id', ctx.businessId);

    duplicateItems = (invItems ?? []).map((it) => ({
      bagCount: it.bag_count ? String(it.bag_count) : String(it.quantity ?? ''),
      weightKg: it.quantity_milli ? String(it.quantity_milli / 1000) : String(it.quantity ?? ''),
      rateRupees: it.unit_price_paise ? String(it.unit_price_paise / 100) : '',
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
      onionProduct={onionProduct}
      preselectedCustomerId={duplicateCustomerId}
      duplicateItems={duplicateItems}
      duplicateWeighingCharge={duplicateWeighingCharge}
      taxEnabled={ctx.settings.tax_enabled}
      defaultTaxRateBps={ctx.settings.default_tax_rate_bps}
    />
  );
}
