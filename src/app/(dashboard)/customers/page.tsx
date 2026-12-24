import { requireBusinessContext } from '@/lib/auth/context';
import { createClient } from '@/lib/supabase/server';
import { CustomersClient } from '@/components/customers/CustomersClient';

export default async function CustomersPage() {
  const ctx = await requireBusinessContext();
  const supabase = await createClient();

  const { data: customers } = await supabase
    .from('customers')
    .select('*')
    .eq('business_id', ctx.businessId)
    .order('name', { ascending: true });

  return <CustomersClient initialCustomers={customers ?? []} />;
}
