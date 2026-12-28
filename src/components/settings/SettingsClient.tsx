'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Save, Download, MessageCircle, ShieldCheck, Languages } from 'lucide-react';
import { GlassButton, GlassCard, GlassInput, GlassSelect, GlassTextarea } from '@/components/glass';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { BillStorageCard } from './BillStorageCard';
import { BackupRestoreCard } from './BackupRestoreCard';
import type { BillLayout, Business, BusinessSettings } from '@/types/database';

export function SettingsClient({
  business,
  settings,
  whatsAppCloudConfigured,
}: {
  business: Business;
  settings: BusinessSettings;
  whatsAppCloudConfigured: boolean;
}) {
  const router = useRouter();
  const { language, setLanguage, t } = useLanguage();
  const [saving, setSaving] = React.useState(false);

  const [form, setForm] = React.useState({
    businessName: business.name,
    ownerName: business.owner_name,
    contactNumber: business.contact_number,
    whatsappNumber: business.whatsapp_number,
    email: business.email ?? '',
    address: business.address,
    shopNumber: settings.shop_number ?? '',
    businessDescription: settings.business_description ?? '',
    secondaryContact: settings.secondary_contact ?? '',
    gpayNumber: settings.gpay_number ?? '',
    invoicePrefix: settings.invoice_prefix,
    onionInvoicePrefix: settings.onion_invoice_prefix ?? 'ON',
    functionInvoicePrefix: settings.function_invoice_prefix ?? 'FN',
    defaultBillLayout: (settings.default_bill_layout ?? 'compact') as BillLayout,
    receiptPrefix: settings.receipt_prefix,
    invoiceFooter: settings.invoice_footer ?? '',
    showPoweredBy: settings.show_powered_by,
    stockTrackingEnabled: settings.stock_tracking_enabled,
    defaultLowStockThreshold: settings.default_low_stock_threshold,
    gstin: settings.gstin ?? '',
    taxEnabled: settings.tax_enabled,
    defaultTaxRateBps: settings.default_tax_rate_bps,
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? 'Failed to save settings');
        return;
      }
      toast.success('Business settings updated');
      router.refresh();
    } catch {
      toast.error('Network error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">Shop Settings</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Configure shop identity, invoice numbering, stock alerts, and data backups.
          </p>
        </div>
        <a href="/api/export">
          <GlassButton variant="outline">
            <Download className="h-4 w-4" />
            Export Backup (JSON)
          </GlassButton>
        </a>
      </div>

      <form onSubmit={handleSave} className="space-y-5">
        {business.is_demo && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-300">
            <strong>Demo profile active:</strong> Update the Business Profile below with{' '}
            <strong>ARS GARDEN VEGETABLES</strong> details and click <strong>Save Settings</strong> so all new bills and WhatsApp messages use your real shop identity.
          </div>
        )}

        {/* Language / Tamil Mode Switcher Card */}
        <GlassCard variant="strong" className="p-5 space-y-3 bg-[var(--bg-elevated)]">
          <div className="flex items-center gap-2">
            <Languages className="h-5 w-5 text-[var(--accent-primary)]" />
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {t('set.language')}
            </h3>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {t('set.languageDesc')}
          </p>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`min-h-12 rounded-xl border-2 px-4 text-sm font-bold transition-colors cursor-pointer ${
                language === 'en'
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-tint)] text-[var(--accent-primary)]'
                  : 'border-[var(--glass-border)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t('set.englishMode')}
            </button>
            <button
              type="button"
              onClick={() => setLanguage('ta')}
              className={`min-h-12 rounded-xl border-2 px-4 text-sm font-bold transition-colors cursor-pointer ${
                language === 'ta'
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-tint)] text-[var(--accent-primary)]'
                  : 'border-[var(--glass-border)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t('set.tamilMode')}
            </button>
          </div>
        </GlassCard>

        <GlassCard variant="strong" className="p-5 space-y-4">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">Business Profile</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <GlassInput
              label="Business Name"
              required
              value={form.businessName}
              onChange={(e) => setForm({ ...form, businessName: e.target.value })}
            />
            <GlassInput
              label="Owner Name"
              required
              value={form.ownerName}
              onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
            />
            <GlassInput
              label="Contact Number"
              required
              value={form.contactNumber}
              onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
            />
            <GlassInput
              label="WhatsApp Number"
              required
              value={form.whatsappNumber}
              onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
            />
            <GlassInput
              label="Shop Number (e.g. A-104)"
              value={form.shopNumber}
              placeholder="A-104"
              onChange={(e) => setForm({ ...form, shopNumber: e.target.value })}
            />
            <GlassInput
              label="Business Description"
              value={form.businessDescription}
              placeholder="Onion & Potato Commission Agent"
              onChange={(e) => setForm({ ...form, businessDescription: e.target.value })}
            />
            <GlassInput
              label="Secondary Contact (Optional)"
              value={form.secondaryContact}
              placeholder="9884993328"
              onChange={(e) => setForm({ ...form, secondaryContact: e.target.value })}
            />
            <GlassInput
              label="G-Pay Number (Optional)"
              value={form.gpayNumber}
              placeholder="9840788756"
              onChange={(e) => setForm({ ...form, gpayNumber: e.target.value })}
            />
            <GlassInput
              label="Email (Optional)"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <GlassInput
              label="Timezone & Currency"
              disabled
              value={`${settings.currency_code} (${settings.currency_symbol}) · ${settings.timezone}`}
            />
          </div>
          <GlassTextarea
            label="Business Address"
            required
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </GlassCard>

        <GlassCard variant="strong" className="p-5 space-y-4">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            Bill Numbering, Layout &amp; Inventory
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <GlassInput
              label="Onion Bill Prefix"
              required
              placeholder="ON"
              value={form.onionInvoicePrefix}
              onChange={(e) => setForm({ ...form, onionInvoicePrefix: e.target.value })}
            />
            <GlassInput
              label="Function Bill Prefix"
              required
              placeholder="FN"
              value={form.functionInvoicePrefix}
              onChange={(e) => setForm({ ...form, functionInvoicePrefix: e.target.value })}
            />
            <GlassInput
              label="Receipt Prefix"
              required
              value={form.receiptPrefix}
              onChange={(e) => setForm({ ...form, receiptPrefix: e.target.value })}
            />
            <GlassSelect
              label="Default Function Bill Layout"
              value={form.defaultBillLayout}
              onChange={(e) => setForm({ ...form, defaultBillLayout: e.target.value as BillLayout })}
            >
              <option value="compact">Purchased Items Only</option>
              <option value="full_catalogue">Full Catalogue Format</option>
            </GlassSelect>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <GlassInput
              label="Legacy Invoice Prefix (History)"
              required
              value={form.invoicePrefix}
              onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
            />
            <GlassInput
              label="Default Low-Stock Alert"
              type="number"
              min="0"
              value={form.defaultLowStockThreshold}
              onChange={(e) =>
                setForm({ ...form, defaultLowStockThreshold: parseInt(e.target.value || '0', 10) || 0 })
              }
            />
          </div>

          <GlassInput
            label="Invoice Footer Message"
            value={form.invoiceFooter}
            onChange={(e) => setForm({ ...form, invoiceFooter: e.target.value })}
          />

          <div className="flex flex-wrap gap-6 pt-1 text-sm">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.stockTrackingEnabled}
                onChange={(e) => setForm({ ...form, stockTrackingEnabled: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent-primary)]"
              />
              Enable global stock tracking
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.showPoweredBy}
                onChange={(e) => setForm({ ...form, showPoweredBy: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent-primary)]"
              />
              Show &ldquo;Developed by 6th Civilians Corporation&rdquo; on PDFs
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.taxEnabled}
                onChange={(e) => setForm({ ...form, taxEnabled: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent-primary)]"
              />
              Enable Tax / GST calculation (off by default)
            </label>
          </div>

          {form.taxEnabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <GlassInput
                label="GSTIN"
                value={form.gstin}
                onChange={(e) => setForm({ ...form, gstin: e.target.value })}
              />
              <GlassInput
                label="Tax Rate (Basis Points, e.g. 500 = 5%)"
                type="number"
                min="0"
                max="5000"
                value={form.defaultTaxRateBps}
                onChange={(e) =>
                  setForm({ ...form, defaultTaxRateBps: parseInt(e.target.value || '0', 10) || 0 })
                }
              />
            </div>
          )}
        </GlassCard>

        <BillStorageCard />

        <BackupRestoreCard />

        <GlassCard className="p-5 flex items-start gap-3">
          <MessageCircle className="h-5 w-5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
          <div className="text-sm space-y-1">
            <p className="font-semibold text-[var(--text-primary)] flex items-center gap-2">
              WhatsApp Integration Status
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  whatsAppCloudConfigured
                    ? 'bg-[var(--status-success-bg)] text-[var(--status-success)]'
                    : 'bg-[var(--accent-tint)] text-[var(--accent-primary)]'
                }`}
              >
                {whatsAppCloudConfigured ? 'Cloud API Configured' : 'Phase A: Manual Sharing Active'}
              </span>
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              {whatsAppCloudConfigured
                ? 'Server-side WhatsApp Cloud API credentials are configured for automated template delivery.'
                : 'WhatsApp Cloud API credentials (WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID) are not configured on the server. Manual PDF sharing via Web Share & wa.me is active.'}
            </p>
          </div>
        </GlassCard>

        <div className="flex items-center justify-between">
          <span className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5" />
            Protected by PostgreSQL Row Level Security
          </span>
          <GlassButton type="submit" size="lg" loading={saving}>
            <Save className="h-4 w-4" />
            Save Settings
          </GlassButton>
        </div>
      </form>
    </div>
  );
}
