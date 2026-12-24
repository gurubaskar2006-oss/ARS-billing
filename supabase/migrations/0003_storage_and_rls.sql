-- TradeFlow Row Level Security (RLS) & Private Storage Configuration

-- Helper function: returns all active business IDs for the authenticated user
CREATE OR REPLACE FUNCTION public.user_business_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT business_id
  FROM public.business_members
  WHERE user_id = auth.uid() AND is_active = TRUE;
$$;

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_price_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_product_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY profiles_self_select ON public.profiles FOR SELECT USING (id = auth.uid());
CREATE POLICY profiles_self_upsert ON public.profiles FOR ALL USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- Businesses
CREATE POLICY businesses_member_select ON public.businesses
  FOR SELECT USING (id IN (SELECT public.user_business_ids()) OR created_by = auth.uid());
CREATE POLICY businesses_owner_insert ON public.businesses
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY businesses_owner_update ON public.businesses
  FOR UPDATE USING (id IN (SELECT public.user_business_ids()));

-- Business Members
CREATE POLICY business_members_select ON public.business_members
  FOR SELECT USING (user_id = auth.uid() OR business_id IN (SELECT public.user_business_ids()));
CREATE POLICY business_members_insert ON public.business_members
  FOR INSERT WITH CHECK (user_id = auth.uid());

-- Tenant-scoped tables (SELECT / INSERT / UPDATE scoped to user_business_ids)
CREATE POLICY business_settings_tenant ON public.business_settings
  FOR ALL USING (business_id IN (SELECT public.user_business_ids()))
  WITH CHECK (business_id IN (SELECT public.user_business_ids()));

CREATE POLICY customers_tenant ON public.customers
  FOR ALL USING (business_id IN (SELECT public.user_business_ids()))
  WITH CHECK (business_id IN (SELECT public.user_business_ids()));

CREATE POLICY products_tenant ON public.products
  FOR ALL USING (business_id IN (SELECT public.user_business_ids()))
  WITH CHECK (business_id IN (SELECT public.user_business_ids()));

CREATE POLICY price_history_tenant ON public.product_price_history
  FOR ALL USING (business_id IN (SELECT public.user_business_ids()))
  WITH CHECK (business_id IN (SELECT public.user_business_ids()));

CREATE POLICY customer_product_prices_tenant ON public.customer_product_prices
  FOR ALL USING (business_id IN (SELECT public.user_business_ids()))
  WITH CHECK (business_id IN (SELECT public.user_business_ids()));

CREATE POLICY invoices_tenant_select ON public.invoices
  FOR SELECT USING (business_id IN (SELECT public.user_business_ids()));
CREATE POLICY invoices_tenant_insert ON public.invoices
  FOR INSERT WITH CHECK (business_id IN (SELECT public.user_business_ids()));

CREATE POLICY invoice_items_tenant_select ON public.invoice_items
  FOR SELECT USING (business_id IN (SELECT public.user_business_ids()));

CREATE POLICY payments_tenant_select ON public.payments
  FOR SELECT USING (business_id IN (SELECT public.user_business_ids()));

-- Append-only ledger: SELECT only via RLS; writes happen inside SECURITY DEFINER RPCs
CREATE POLICY customer_ledger_tenant_select ON public.customer_ledger
  FOR SELECT USING (business_id IN (SELECT public.user_business_ids()));

CREATE POLICY inventory_movements_tenant_select ON public.inventory_movements
  FOR SELECT USING (business_id IN (SELECT public.user_business_ids()));

CREATE POLICY invoice_documents_tenant ON public.invoice_documents
  FOR ALL USING (business_id IN (SELECT public.user_business_ids()))
  WITH CHECK (business_id IN (SELECT public.user_business_ids()));

CREATE POLICY payment_documents_tenant ON public.payment_documents
  FOR ALL USING (business_id IN (SELECT public.user_business_ids()))
  WITH CHECK (business_id IN (SELECT public.user_business_ids()));

CREATE POLICY whatsapp_messages_tenant ON public.whatsapp_messages
  FOR ALL USING (business_id IN (SELECT public.user_business_ids()))
  WITH CHECK (business_id IN (SELECT public.user_business_ids()));

CREATE POLICY notification_outbox_tenant ON public.notification_outbox
  FOR ALL USING (business_id IN (SELECT public.user_business_ids()))
  WITH CHECK (business_id IN (SELECT public.user_business_ids()));

CREATE POLICY audit_logs_tenant_select ON public.audit_logs
  FOR SELECT USING (business_id IN (SELECT public.user_business_ids()));

CREATE POLICY idempotency_keys_tenant ON public.idempotency_keys
  FOR ALL USING (business_id IN (SELECT public.user_business_ids()))
  WITH CHECK (business_id IN (SELECT public.user_business_ids()));

-- Private Storage Bucket for PDFs and Business Logos
INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY documents_tenant_read ON storage.objects
  FOR SELECT USING (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1]::UUID IN (SELECT public.user_business_ids())
  );

CREATE POLICY documents_tenant_write ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1]::UUID IN (SELECT public.user_business_ids())
  );
