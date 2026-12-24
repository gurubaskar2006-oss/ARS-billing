-- TradeFlow Initial Relational Schema (PostgreSQL / Supabase)
-- Developed by 6th Civilians Corporation
-- Financial amounts are stored as BIGINT paise (1 INR = 100 paise)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Profiles (linked to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Businesses (Tenant root)
CREATE TABLE IF NOT EXISTS public.businesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  whatsapp_number TEXT NOT NULL,
  email TEXT,
  address TEXT NOT NULL,
  logo_path TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Business Members (Server-enforced RBAC)
CREATE TABLE IF NOT EXISTS public.business_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'clerk', 'viewer')) DEFAULT 'owner',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_business_members_user ON public.business_members(user_id) WHERE is_active = TRUE;

-- 4. Business Settings
CREATE TABLE IF NOT EXISTS public.business_settings (
  business_id UUID PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
  invoice_prefix TEXT NOT NULL DEFAULT 'INV',
  receipt_prefix TEXT NOT NULL DEFAULT 'PAY',
  next_invoice_seq INTEGER NOT NULL DEFAULT 1 CHECK (next_invoice_seq >= 1),
  next_receipt_seq INTEGER NOT NULL DEFAULT 1 CHECK (next_receipt_seq >= 1),
  currency_code TEXT NOT NULL DEFAULT 'INR',
  currency_symbol TEXT NOT NULL DEFAULT '₹',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  gstin TEXT,
  tax_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  default_tax_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (default_tax_rate_bps >= 0 AND default_tax_rate_bps <= 5000),
  invoice_footer TEXT DEFAULT 'Thank you for your business.',
  show_powered_by BOOLEAN NOT NULL DEFAULT TRUE,
  stock_tracking_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  default_low_stock_threshold INTEGER NOT NULL DEFAULT 10 CHECK (default_low_stock_threshold >= 0),
  appearance_preference TEXT NOT NULL DEFAULT 'system' CHECK (appearance_preference IN ('light', 'dark', 'system')),
  whatsapp_cloud_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Customers
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_code TEXT NOT NULL,
  name TEXT NOT NULL,
  shop_name TEXT,
  mobile TEXT NOT NULL,
  whatsapp_number TEXT NOT NULL,
  address TEXT,
  notes TEXT,
  current_balance_paise BIGINT NOT NULL DEFAULT 0, -- Cached projection of SUM(debit - credit) in customer_ledger
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, customer_code)
);

CREATE INDEX IF NOT EXISTS idx_customers_business_name ON public.customers(business_id, name);
CREATE INDEX IF NOT EXISTS idx_customers_business_mobile ON public.customers(business_id, mobile);
CREATE INDEX IF NOT EXISTS idx_customers_business_balance ON public.customers(business_id, current_balance_paise) WHERE is_active = TRUE;

-- 6. Products
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  product_code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  unit TEXT NOT NULL DEFAULT 'Sack',
  current_price_paise BIGINT NOT NULL CHECK (current_price_paise >= 0),
  current_stock INTEGER NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  track_inventory BOOLEAN NOT NULL DEFAULT TRUE,
  low_stock_threshold INTEGER NOT NULL DEFAULT 10 CHECK (low_stock_threshold >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, product_code)
);

CREATE INDEX IF NOT EXISTS idx_products_business_active ON public.products(business_id, sort_order) WHERE is_active = TRUE;

-- 7. Product Price History
CREATE TABLE IF NOT EXISTS public.product_price_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  previous_price_paise BIGINT NOT NULL CHECK (previous_price_paise >= 0),
  new_price_paise BIGINT NOT NULL CHECK (new_price_paise >= 0),
  reason TEXT,
  changed_by UUID REFERENCES auth.users(id),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_price_history_product ON public.product_price_history(product_id, changed_at DESC);

-- 8. Customer Product Preferred Prices
CREATE TABLE IF NOT EXISTS public.customer_product_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  preferred_price_paise BIGINT NOT NULL CHECK (preferred_price_paise >= 0),
  updated_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, customer_id, product_id)
);

-- 9. Invoices
CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'posted', 'cancelled')) DEFAULT 'posted',
  subtotal_paise BIGINT NOT NULL CHECK (subtotal_paise >= 0),
  tax_paise BIGINT NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  discount_paise BIGINT NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  invoice_total_paise BIGINT NOT NULL CHECK (invoice_total_paise >= 0),
  previous_balance_paise BIGINT NOT NULL DEFAULT 0,
  total_payable_paise BIGINT NOT NULL DEFAULT 0,
  amount_received_paise BIGINT NOT NULL DEFAULT 0 CHECK (amount_received_paise >= 0),
  closing_balance_paise BIGINT NOT NULL DEFAULT 0,
  payment_method TEXT CHECK (payment_method IN ('cash', 'upi', 'bank_transfer', 'other')),
  notes TEXT,
  cancellation_reason TEXT,
  cancelled_at TIMESTAMPTZ,
  cancelled_by UUID REFERENCES auth.users(id),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, invoice_number)
);

CREATE INDEX IF NOT EXISTS idx_invoices_business_issued ON public.invoices(business_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON public.invoices(customer_id, issued_at DESC);

-- 10. Invoice Items
CREATE TABLE IF NOT EXISTS public.invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'Sack',
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  standard_price_paise BIGINT NOT NULL CHECK (standard_price_paise >= 0),
  unit_price_paise BIGINT NOT NULL CHECK (unit_price_paise >= 0),
  line_total_paise BIGINT NOT NULL CHECK (line_total_paise >= 0),
  price_source TEXT NOT NULL CHECK (price_source IN ('standard', 'preferred', 'negotiated')) DEFAULT 'standard',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON public.invoice_items(invoice_id);

-- 11. Payments
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  invoice_id UUID REFERENCES public.invoices(id) ON DELETE SET NULL,
  receipt_number TEXT NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'upi', 'bank_transfer', 'other')),
  reference_number TEXT,
  notes TEXT,
  previous_balance_paise BIGINT NOT NULL DEFAULT 0,
  closing_balance_paise BIGINT NOT NULL DEFAULT 0,
  is_reversed BOOLEAN NOT NULL DEFAULT FALSE,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, receipt_number)
);

CREATE INDEX IF NOT EXISTS idx_payments_business_received ON public.payments(business_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_customer ON public.payments(customer_id, received_at DESC);

-- 12. Append-Only Customer Ledger
CREATE TABLE IF NOT EXISTS public.customer_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  transaction_type TEXT NOT NULL CHECK (
    transaction_type IN (
      'opening_balance',
      'invoice_debit',
      'payment_credit',
      'credit_note',
      'debit_adjustment',
      'refund',
      'invoice_reversal',
      'authorized_correction'
    )
  ),
  invoice_id UUID REFERENCES public.invoices(id) ON DELETE RESTRICT,
  payment_id UUID REFERENCES public.payments(id) ON DELETE RESTRICT,
  debit_paise BIGINT NOT NULL DEFAULT 0 CHECK (debit_paise >= 0),
  credit_paise BIGINT NOT NULL DEFAULT 0 CHECK (credit_paise >= 0),
  balance_after_paise BIGINT NOT NULL,
  description TEXT NOT NULL,
  reference_info TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (debit_paise > 0 OR credit_paise > 0)
);

CREATE INDEX IF NOT EXISTS idx_ledger_customer_created ON public.customer_ledger(customer_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_ledger_business_created ON public.customer_ledger(business_id, created_at DESC);

-- 13. Inventory Movements
CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL CHECK (
    movement_type IN (
      'opening_stock',
      'stock_received',
      'sale',
      'sale_reversal',
      'damaged_stock',
      'spoiled_stock',
      'manual_adjustment'
    )
  ),
  quantity_delta INTEGER NOT NULL,
  previous_stock INTEGER NOT NULL,
  updated_stock INTEGER NOT NULL CHECK (updated_stock >= 0),
  invoice_id UUID REFERENCES public.invoices(id) ON DELETE SET NULL,
  reason TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inventory_product_created ON public.inventory_movements(product_id, created_at DESC);

-- 14. Invoice Documents
CREATE TABLE IF NOT EXISTS public.invoice_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Payment Documents
CREATE TABLE IF NOT EXISTS public.payment_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. WhatsApp Messages
CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  invoice_id UUID REFERENCES public.invoices(id) ON DELETE SET NULL,
  payment_id UUID REFERENCES public.payments(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('manual_share_sheet', 'manual_wa_link', 'cloud_api')),
  recipient_phone TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('initiated', 'queued', 'sent', 'delivered', 'read', 'failed')) DEFAULT 'initiated',
  provider_message_id TEXT,
  error_message TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. Notification Outbox (Durable retry queue for Phase B)
CREATE TABLE IF NOT EXISTS public.notification_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  whatsapp_message_id UUID REFERENCES public.whatsapp_messages(id) ON DELETE CASCADE,
  payload JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'completed', 'failed')) DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES auth.users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_business_created ON public.audit_logs(business_id, created_at DESC);

-- 19. Idempotency Keys
CREATE TABLE IF NOT EXISTS public.idempotency_keys (
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  operation TEXT NOT NULL,
  resource_id UUID,
  response_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (business_id, idempotency_key)
);
