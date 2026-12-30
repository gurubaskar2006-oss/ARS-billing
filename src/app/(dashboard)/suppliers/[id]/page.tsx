import { notFound } from 'next/navigation';
import { requireBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { SupplierProfileClient } from '@/components/suppliers/SupplierProfileClient';
import { selectCanonicalSingleOnionProduct } from '@/lib/catalogue/onion-products';

export default async function SupplierDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireBusinessContext();
  const supabase = await createClient();

  const [
    { data: supplier },
    { data: supplies },
    { data: payments },
    { data: ledger },
    { data: products },
  ] = await Promise.all([
    supabase
      .from('suppliers')
      .select('*')
      .eq('id', id)
      .eq('business_id', ctx.businessId)
      .single(),
    supabase
      .from('supplier_supplies')
      .select('*')
      .eq('supplier_id', id)
      .eq('business_id', ctx.businessId)
      .order('supply_date', { ascending: false }),
    supabase
      .from('supplier_payments')
      .select('*')
      .eq('supplier_id', id)
      .eq('business_id', ctx.businessId)
      .order('payment_date', { ascending: false }),
    supabase
      .from('supplier_ledger')
      .select('*')
      .eq('supplier_id', id)
      .eq('business_id', ctx.businessId)
      .order('created_at', { ascending: false }),
    supabase
      .from('products')
      .select('*')
      .eq('business_id', ctx.businessId)
      .eq('is_active', true),
  ]);

  if (!supplier) notFound();

  const canonicalOnion = selectCanonicalSingleOnionProduct(products ?? []);

  return (
    <SupplierProfileClient
      businessName={ctx.business.name}
      initialSupplier={supplier}
      initialSupplies={supplies ?? []}
      initialPayments={payments ?? []}
      initialLedger={ledger ?? []}
      onionProductId={canonicalOnion?.id ?? null}
      timezone={ctx.settings.timezone}
    />
  );
}
