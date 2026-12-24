import { requireBusinessContext } from '@/lib/auth/context';
import { HomeSelectorClient } from '@/components/home/HomeSelectorClient';

export default async function HomeSelectionPage() {
  const ctx = await requireBusinessContext();

  return (
    <HomeSelectorClient
      businessId={ctx.businessId}
      businessName={ctx.business.name}
      ownerName={ctx.business.owner_name}
    />
  );
}
