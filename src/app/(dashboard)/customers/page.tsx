import { requireBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { CustomersClient } from '@/components/customers/CustomersClient';
import type { Supplier } from '@/types/database';

export default async function CustomersPage() {
  const ctx = await requireBusinessContext();
  const supabase = await createClient();

  const [{ data: customers }, { data: suppliersData, error: supErr }] = await Promise.all([
    supabase
      .from('customers')
      .select('*')
      .eq('business_id', ctx.businessId)
      .order('name', { ascending: true }),
    supabase
      .from('suppliers')
      .select('*')
      .eq('business_id', ctx.businessId)
      .eq('is_active', true)
      .order('name', { ascending: true }),
  ]);

  const suppliers: Supplier[] = supErr ? [] : (suppliersData ?? []);

  return (
    <CustomersClient
      initialCustomers={customers ?? []}
      initialSuppliers={suppliers}
      suppliersAvailable={!supErr}
    />
  );
}
