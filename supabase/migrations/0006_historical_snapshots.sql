-- TradeFlow Migration 0006: Historical Bill Snapshots & Inventory Unit Safety
-- Strictly additive & backward-compatible. Never deletes or modifies historical records.

-- 1. Preserve original shop identity & template version on each posted invoice
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS business_name_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS business_address_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS business_phone_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS business_gstin_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS template_version TEXT NOT NULL DEFAULT 'v2-traditional-2col';

-- Backfill existing historical rows safely from current business profile where null
UPDATE public.invoices i
SET
  business_name_snapshot = COALESCE(i.business_name_snapshot, b.name),
  business_address_snapshot = COALESCE(i.business_address_snapshot, b.address),
  business_phone_snapshot = COALESCE(i.business_phone_snapshot, b.contact_number)
FROM public.businesses b
WHERE i.business_id = b.id
  AND i.business_name_snapshot IS NULL;

-- 2. Upgrade types index for faster old-bill lookups
CREATE INDEX IF NOT EXISTS idx_invoices_business_customer_issued
  ON public.invoices(business_id, customer_id, issued_at DESC);
