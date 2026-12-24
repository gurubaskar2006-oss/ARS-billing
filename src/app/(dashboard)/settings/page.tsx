import { requireBusinessContext } from '@/lib/auth/context';
import { SettingsClient } from '@/components/settings/SettingsClient';
import { whatsAppCloudProvider } from '@/lib/whatsapp/provider';

export default async function SettingsPage() {
  const ctx = await requireBusinessContext();

  return (
    <SettingsClient
      business={ctx.business}
      settings={ctx.settings}
      whatsAppCloudConfigured={whatsAppCloudProvider.isConfigured()}
    />
  );
}
