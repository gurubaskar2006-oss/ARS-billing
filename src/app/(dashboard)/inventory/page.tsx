import { requireBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { InventoryClient } from '@/components/inventory/InventoryClient';

export default async function InventoryPage() {
  const ctx = await requireBusinessContext();
  const supabase = await createClient();

  const [{ data: products }, { data: movements }] = await Promise.all([
    supabase
      .from('products')
      .select('*')
      .eq('business_id', ctx.businessId)
      .order('sort_order', { ascending: true }),
    supabase
      .from('inventory_movements')
      .select('*, products(name, tamil_name, product_code, unit, stock_unit), invoices(invoice_number)')
      .eq('business_id', ctx.businessId)
      .order('created_at', { ascending: false })
      .limit(200),
  ]);

  return (
    <InventoryClient
      initialProducts={products ?? []}
      initialMovements={movements ?? []}
      timezone={ctx.settings.timezone}
    />
  );
}
