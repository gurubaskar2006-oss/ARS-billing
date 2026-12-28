import { notFound } from 'next/navigation';
import { requireBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { InvoiceDetailClient } from '@/components/invoices/InvoiceDetailClient';
import { SHOP_BRANDING } from '@/config/branding';

export default async function InvoiceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ viewImage?: string }>;
}) {
  const { id } = await params;
  const { viewImage } = await searchParams;
  const ctx = await requireBusinessContext();
  const supabase = await createClient();

  const { data: invoice } = await supabase
    .from('invoices')
    .select('*')
    .eq('id', id)
    .eq('business_id', ctx.businessId)
    .single();

  if (!invoice) {
    notFound();
  }

  const [{ data: customer }, { data: items }, { data: catalogue }] = await Promise.all([
    supabase
      .from('customers')
      .select('*')
      .eq('id', invoice.customer_id)
      .eq('business_id', ctx.businessId)
      .single(),
    supabase
      .from('invoice_items')
      .select('*')
      .eq('invoice_id', invoice.id)
      .eq('business_id', ctx.businessId)
      .order('created_at', { ascending: true }),
    supabase
      .from('products')
      .select('name, tamil_name, category, unit')
      .eq('business_id', ctx.businessId)
      .eq('is_active', true)
      .order('sort_order', { ascending: true }),
  ]);

  if (!customer) {
    notFound();
  }

  return (
    <InvoiceDetailClient
      businessName={ctx.business.name}
      businessAddress={ctx.business.address}
      businessPhone={ctx.business.contact_number}
      businessSecondaryPhone={ctx.settings.secondary_contact || SHOP_BRANDING.secondaryContact}
      businessShopNumber={ctx.settings.shop_number || SHOP_BRANDING.shopNumber}
      businessDescription={ctx.settings.business_description || SHOP_BRANDING.shopSubtitle}
      businessGpayNumber={ctx.settings.gpay_number || SHOP_BRANDING.gpayNumber}
      businessGstin={ctx.settings.gstin}
      businessFooter={ctx.settings.invoice_footer}
      invoice={invoice}
      customer={customer}
      items={items ?? []}
      catalogueItems={(catalogue ?? []).map((p) => ({
        productName: p.name,
        tamilName: p.tamil_name ?? null,
        category: p.category ?? 'vegetables',
        unit: p.unit,
      }))}
      timezone={ctx.settings.timezone}
      autoOpenImage={viewImage === '1'}
    />
  );
}
