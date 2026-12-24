import { requireBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { ProductsClient } from '@/components/products/ProductsClient';

export default async function ProductsPage() {
  const ctx = await requireBusinessContext();
  const supabase = await createClient();

  const [{ data: products }, { data: history }] = await Promise.all([
    supabase
      .from('products')
      .select('*')
      .eq('business_id', ctx.businessId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('product_price_history')
      .select('*, products(name, product_code)')
      .eq('business_id', ctx.businessId)
      .order('changed_at', { ascending: false })
      .limit(30),
  ]);

  return (
    <ProductsClient
      initialProducts={products ?? []}
      initialHistory={history ?? []}
      timezone={ctx.settings.timezone}
    />
  );
}
