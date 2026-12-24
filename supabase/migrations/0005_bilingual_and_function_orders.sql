-- TradeFlow Upgrade Migration: Bilingual Products, Independent Bill Types & Function Orders
-- Strictly additive & backward-compatible. Preserves all existing historical bills, customers,
-- payments, inventory, and numbering sequences.

-- 1. Extend business_settings with independent module prefixes/sequences & bill layout defaults
ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS onion_invoice_prefix TEXT NOT NULL DEFAULT 'ON',
  ADD COLUMN IF NOT EXISTS function_invoice_prefix TEXT NOT NULL DEFAULT 'FN',
  ADD COLUMN IF NOT EXISTS next_onion_seq INTEGER NOT NULL DEFAULT 1 CHECK (next_onion_seq >= 1),
  ADD COLUMN IF NOT EXISTS next_function_seq INTEGER NOT NULL DEFAULT 1 CHECK (next_function_seq >= 1),
  ADD COLUMN IF NOT EXISTS default_bill_layout TEXT NOT NULL DEFAULT 'compact'
    CHECK (default_bill_layout IN ('compact', 'full_catalogue'));

-- 2. Extend products with bilingual Tamil names, category, aliases & verification flag
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS tamil_name TEXT,
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'onions'
    CHECK (category IN ('onions', 'vegetables', 'leafy_vegetables', 'chinese_exotic', 'fruits', 'other')),
  ADD COLUMN IF NOT EXISTS aliases TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  ADD COLUMN IF NOT EXISTS tamil_verified BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS billing_module TEXT NOT NULL DEFAULT 'both'
    CHECK (billing_module IN ('onion', 'function', 'both'));

CREATE INDEX IF NOT EXISTS idx_products_business_category
  ON public.products(business_id, category, sort_order)
  WHERE is_active = TRUE;

-- 3. Extend invoices with bill_type & optional Marriage/Function order metadata
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS bill_type TEXT NOT NULL DEFAULT 'onion'
    CHECK (bill_type IN ('onion', 'function')),
  ADD COLUMN IF NOT EXISTS event_type TEXT
    CHECK (event_type IS NULL OR event_type IN ('marriage', 'reception', 'catering', 'birthday', 'religious', 'corporate', 'other')),
  ADD COLUMN IF NOT EXISTS function_name TEXT,
  ADD COLUMN IF NOT EXISTS function_date DATE,
  ADD COLUMN IF NOT EXISTS delivery_date DATE,
  ADD COLUMN IF NOT EXISTS delivery_location TEXT,
  ADD COLUMN IF NOT EXISTS customer_name_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS customer_phone_snapshot TEXT;

CREATE INDEX IF NOT EXISTS idx_invoices_business_type_issued
  ON public.invoices(business_id, bill_type, issued_at DESC);

-- 4. Extend invoice_items with historical Tamil name snapshot & milli-unit quantity precision
ALTER TABLE public.invoice_items
  ADD COLUMN IF NOT EXISTS tamil_name TEXT,
  ADD COLUMN IF NOT EXISTS quantity_milli BIGINT;

UPDATE public.invoice_items
SET quantity_milli = quantity::BIGINT * 1000
WHERE quantity_milli IS NULL;

-- 5. Make customers.mobile/whatsapp optional for one-time quick customers (preserving existing data)
ALTER TABLE public.customers
  ALTER COLUMN mobile DROP NOT NULL,
  ALTER COLUMN whatsapp_number DROP NOT NULL;

-- 6. Upgrade create_invoice_tx to support bill_type, independent numbering, bilingual snapshots,
--    per-line unit overrides, and integer milli-unit quantities (backward-compatible defaults).
CREATE OR REPLACE FUNCTION public.create_invoice_tx(
  p_business_id UUID,
  p_user_id UUID,
  p_customer_id UUID,
  p_idempotency_key TEXT,
  p_items JSONB, -- [{ product_id, quantity, quantity_milli?, unit?, unit_price_paise, save_preferred_price? }]
  p_amount_received_paise BIGINT DEFAULT 0,
  p_payment_method TEXT DEFAULT NULL,
  p_discount_paise BIGINT DEFAULT 0,
  p_notes TEXT DEFAULT NULL,
  p_bill_type TEXT DEFAULT 'onion',
  p_event_type TEXT DEFAULT NULL,
  p_function_name TEXT DEFAULT NULL,
  p_function_date DATE DEFAULT NULL,
  p_delivery_date DATE DEFAULT NULL,
  p_delivery_location TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing JSONB;
  v_settings RECORD;
  v_customer RECORD;
  v_product RECORD;
  v_item JSONB;
  v_qty_milli BIGINT;
  v_qty_int INTEGER;
  v_line_unit TEXT;
  v_unit_price BIGINT;
  v_line_total BIGINT;
  v_subtotal BIGINT := 0;
  v_tax_paise BIGINT := 0;
  v_invoice_total BIGINT;
  v_prev_balance BIGINT;
  v_total_payable BIGINT;
  v_closing_balance BIGINT;
  v_invoice_id UUID;
  v_invoice_number TEXT;
  v_payment_id UUID := NULL;
  v_receipt_number TEXT := NULL;
  v_year TEXT := TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY');
  v_price_source TEXT;
  v_pref_price BIGINT;
  v_after_invoice_balance BIGINT;
  v_bill_type TEXT := CASE WHEN p_bill_type = 'function' THEN 'function' ELSE 'onion' END;
  v_stock_deduct INTEGER;
BEGIN
  PERFORM public.assert_business_write_access(p_business_id, p_user_id);

  IF p_amount_received_paise < 0 OR p_discount_paise < 0 THEN
    RAISE EXCEPTION 'Amounts cannot be negative';
  END IF;

  IF p_amount_received_paise > 0 AND p_payment_method IS NULL THEN
    RAISE EXCEPTION 'Payment method is required when amount received > 0';
  END IF;

  -- Check idempotency key (lock or return existing)
  SELECT response_payload INTO v_existing
  FROM public.idempotency_keys
  WHERE business_id = p_business_id AND idempotency_key = p_idempotency_key;

  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  INSERT INTO public.idempotency_keys (business_id, idempotency_key, operation)
  VALUES (p_business_id, p_idempotency_key, 'create_invoice');

  -- Lock settings row for sequential numbering
  SELECT * INTO v_settings
  FROM public.business_settings
  WHERE business_id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business settings not found';
  END IF;

  -- Lock customer row for authoritative balance carry-forward
  SELECT * INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id AND business_id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  -- Authoritative balance from ledger
  SELECT COALESCE(SUM(debit_paise - credit_paise), 0) INTO v_prev_balance
  FROM public.customer_ledger
  WHERE customer_id = p_customer_id AND business_id = p_business_id;

  IF jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Bill must contain at least one item';
  END IF;

  -- Validate and sum line items using pure integer arithmetic
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty_milli := COALESCE(
      NULLIF((v_item->>'quantity_milli')::BIGINT, 0),
      ((v_item->>'quantity')::INTEGER)::BIGINT * 1000
    );

    IF v_qty_milli IS NULL OR v_qty_milli <= 0 THEN
      RAISE EXCEPTION 'Item quantity must be greater than zero';
    END IF;

    v_qty_int := GREATEST(1, ROUND(v_qty_milli::NUMERIC / 1000.0)::INTEGER);

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item->>'product_id')::UUID AND business_id = p_business_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product not found';
    END IF;

    v_line_unit := COALESCE(NULLIF(TRIM(v_item->>'unit'), ''), v_product.unit);

    -- Only enforce stock check when tracking is enabled AND billing unit matches base stock unit
    IF v_product.track_inventory
       AND v_settings.stock_tracking_enabled
       AND LOWER(v_line_unit) = LOWER(v_product.unit)
       AND v_product.current_stock < v_qty_int THEN
      RAISE EXCEPTION 'Insufficient stock for % (available: %, requested: %)',
        v_product.name, v_product.current_stock, v_qty_int;
    END IF;

    v_unit_price := COALESCE((v_item->>'unit_price_paise')::BIGINT, v_product.current_price_paise);
    IF v_unit_price < 0 THEN
      RAISE EXCEPTION 'Unit price cannot be negative';
    END IF;

    v_line_total := (v_qty_milli * v_unit_price + 500) / 1000;
    v_subtotal := v_subtotal + v_line_total;
  END LOOP;

  IF v_settings.tax_enabled AND v_settings.default_tax_rate_bps > 0 THEN
    v_tax_paise := ((v_subtotal - p_discount_paise) * v_settings.default_tax_rate_bps) / 10000;
    IF v_tax_paise < 0 THEN v_tax_paise := 0; END IF;
  END IF;

  v_invoice_total := GREATEST(0, v_subtotal + v_tax_paise - p_discount_paise);
  v_total_payable := v_prev_balance + v_invoice_total;
  v_closing_balance := v_total_payable - p_amount_received_paise;

  -- Independent sequential numbering per billing module
  IF v_bill_type = 'function' THEN
    v_invoice_number := COALESCE(NULLIF(TRIM(v_settings.function_invoice_prefix), ''), 'FN')
      || '-' || LPAD(v_settings.next_function_seq::TEXT, 6, '0');
  ELSE
    v_invoice_number := COALESCE(NULLIF(TRIM(v_settings.onion_invoice_prefix), ''), 'ON')
      || '-' || LPAD(v_settings.next_onion_seq::TEXT, 6, '0');
  END IF;

  INSERT INTO public.invoices (
    business_id, customer_id, invoice_number, bill_type, status,
    subtotal_paise, tax_paise, discount_paise, invoice_total_paise,
    previous_balance_paise, total_payable_paise, amount_received_paise, closing_balance_paise,
    payment_method, notes,
    event_type, function_name, function_date, delivery_date, delivery_location,
    customer_name_snapshot, customer_phone_snapshot,
    created_by
  )
  VALUES (
    p_business_id, p_customer_id, v_invoice_number, v_bill_type, 'posted',
    v_subtotal, v_tax_paise, p_discount_paise, v_invoice_total,
    v_prev_balance, v_total_payable, p_amount_received_paise, v_closing_balance,
    CASE WHEN p_amount_received_paise > 0 THEN p_payment_method ELSE NULL END,
    NULLIF(TRIM(p_notes), ''),
    CASE WHEN v_bill_type = 'function' THEN NULLIF(TRIM(p_event_type), '') ELSE NULL END,
    CASE WHEN v_bill_type = 'function' THEN NULLIF(TRIM(p_function_name), '') ELSE NULL END,
    CASE WHEN v_bill_type = 'function' THEN p_function_date ELSE NULL END,
    CASE WHEN v_bill_type = 'function' THEN p_delivery_date ELSE NULL END,
    CASE WHEN v_bill_type = 'function' THEN NULLIF(TRIM(p_delivery_location), '') ELSE NULL END,
    v_customer.name,
    v_customer.mobile,
    p_user_id
  )
  RETURNING id INTO v_invoice_id;

  -- Insert items with historical bilingual snapshots & shared inventory deduction
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty_milli := COALESCE(
      NULLIF((v_item->>'quantity_milli')::BIGINT, 0),
      ((v_item->>'quantity')::INTEGER)::BIGINT * 1000
    );
    v_qty_int := GREATEST(1, ROUND(v_qty_milli::NUMERIC / 1000.0)::INTEGER);

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item->>'product_id')::UUID AND business_id = p_business_id;

    v_line_unit := COALESCE(NULLIF(TRIM(v_item->>'unit'), ''), v_product.unit);
    v_unit_price := COALESCE((v_item->>'unit_price_paise')::BIGINT, v_product.current_price_paise);
    v_line_total := (v_qty_milli * v_unit_price + 500) / 1000;

    SELECT preferred_price_paise INTO v_pref_price
    FROM public.customer_product_prices
    WHERE business_id = p_business_id AND customer_id = p_customer_id AND product_id = v_product.id;

    IF v_unit_price = v_product.current_price_paise THEN
      v_price_source := 'standard';
    ELSIF v_pref_price IS NOT NULL AND v_unit_price = v_pref_price THEN
      v_price_source := 'preferred';
    ELSE
      v_price_source := 'negotiated';
    END IF;

    INSERT INTO public.invoice_items (
      business_id, invoice_id, product_id, product_name, tamil_name, unit,
      quantity, quantity_milli, standard_price_paise, unit_price_paise, line_total_paise, price_source
    )
    VALUES (
      p_business_id, v_invoice_id, v_product.id, v_product.name, v_product.tamil_name, v_line_unit,
      v_qty_int, v_qty_milli, v_product.current_price_paise, v_unit_price, v_line_total, v_price_source
    );

    IF COALESCE((v_item->>'save_preferred_price')::BOOLEAN, FALSE) THEN
      INSERT INTO public.customer_product_prices (business_id, customer_id, product_id, preferred_price_paise, updated_by)
      VALUES (p_business_id, p_customer_id, v_product.id, v_unit_price, p_user_id)
      ON CONFLICT (business_id, customer_id, product_id)
      DO UPDATE SET preferred_price_paise = EXCLUDED.preferred_price_paise, updated_by = p_user_id, updated_at = NOW();
    END IF;

    -- Shared inventory source across both Onion and Function orders when unit matches
    IF v_product.track_inventory
       AND v_settings.stock_tracking_enabled
       AND LOWER(v_line_unit) = LOWER(v_product.unit) THEN
      v_stock_deduct := LEAST(v_product.current_stock, v_qty_int);
      IF v_stock_deduct > 0 THEN
        UPDATE public.products
        SET current_stock = current_stock - v_stock_deduct, updated_at = NOW()
        WHERE id = v_product.id;

        INSERT INTO public.inventory_movements (
          business_id, product_id, movement_type, quantity_delta,
          previous_stock, updated_stock, invoice_id, reason, created_by
        )
        VALUES (
          p_business_id, v_product.id, 'sale', -v_stock_deduct,
          v_product.current_stock, v_product.current_stock - v_stock_deduct, v_invoice_id,
          'Sale via ' || v_invoice_number || ' (' || v_bill_type || ')', p_user_id
        );
      END IF;
    END IF;
  END LOOP;

  -- Ledger entry 1: Invoice debit
  v_after_invoice_balance := v_prev_balance + v_invoice_total;
  IF v_invoice_total > 0 THEN
    INSERT INTO public.customer_ledger (
      business_id, customer_id, transaction_type, invoice_id,
      debit_paise, credit_paise, balance_after_paise,
      description, reference_info, created_by
    )
    VALUES (
      p_business_id, p_customer_id, 'invoice_debit', v_invoice_id,
      v_invoice_total, 0, v_after_invoice_balance,
      CASE WHEN v_bill_type = 'function' THEN 'Function Bill ' ELSE 'Onion Bill ' END || v_invoice_number,
      v_invoice_number, p_user_id
    );
  END IF;

  -- Ledger entry 2 & Payment record if amount_received > 0
  IF p_amount_received_paise > 0 THEN
    v_receipt_number := v_settings.receipt_prefix || '-' || v_year || '-' || LPAD(v_settings.next_receipt_seq::TEXT, 4, '0');

    INSERT INTO public.payments (
      business_id, customer_id, invoice_id, receipt_number,
      amount_paise, payment_method, previous_balance_paise, closing_balance_paise,
      notes, created_by
    )
    VALUES (
      p_business_id, p_customer_id, v_invoice_id, v_receipt_number,
      p_amount_received_paise, p_payment_method, v_after_invoice_balance, v_closing_balance,
      'Payment on ' || v_invoice_number, p_user_id
    )
    RETURNING id INTO v_payment_id;

    INSERT INTO public.customer_ledger (
      business_id, customer_id, transaction_type, invoice_id, payment_id,
      debit_paise, credit_paise, balance_after_paise,
      description, reference_info, created_by
    )
    VALUES (
      p_business_id, p_customer_id, 'payment_credit', v_invoice_id, v_payment_id,
      0, p_amount_received_paise, v_closing_balance,
      'Payment received (' || UPPER(p_payment_method) || ') for ' || v_invoice_number,
      v_receipt_number, p_user_id
    );
  END IF;

  UPDATE public.customers
  SET current_balance_paise = v_closing_balance, updated_at = NOW()
  WHERE id = p_customer_id;

  -- Increment only the sequence for the corresponding billing module
  UPDATE public.business_settings
  SET
    next_onion_seq = CASE WHEN v_bill_type = 'onion' THEN next_onion_seq + 1 ELSE next_onion_seq END,
    next_function_seq = CASE WHEN v_bill_type = 'function' THEN next_function_seq + 1 ELSE next_function_seq END,
    next_receipt_seq = CASE WHEN p_amount_received_paise > 0 THEN next_receipt_seq + 1 ELSE next_receipt_seq END,
    updated_at = NOW()
  WHERE business_id = p_business_id;

  INSERT INTO public.audit_logs (business_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_business_id, p_user_id, 'invoice.created', 'invoice', v_invoice_id,
    jsonb_build_object(
      'invoice_number', v_invoice_number,
      'bill_type', v_bill_type,
      'invoice_total_paise', v_invoice_total,
      'amount_received_paise', p_amount_received_paise,
      'closing_balance_paise', v_closing_balance
    )
  );

  v_existing := jsonb_build_object(
    'invoice_id', v_invoice_id,
    'invoice_number', v_invoice_number,
    'bill_type', v_bill_type,
    'payment_id', v_payment_id,
    'receipt_number', v_receipt_number,
    'previous_balance_paise', v_prev_balance,
    'invoice_total_paise', v_invoice_total,
    'total_payable_paise', v_total_payable,
    'amount_received_paise', p_amount_received_paise,
    'closing_balance_paise', v_closing_balance
  );

  UPDATE public.idempotency_keys
  SET resource_id = v_invoice_id, response_payload = v_existing
  WHERE business_id = p_business_id AND idempotency_key = p_idempotency_key;

  RETURN v_existing;
END;
$$;

-- Drop old 9-argument overload so PostgREST does not hit ambiguous RPC resolution
DROP FUNCTION IF EXISTS public.create_invoice_tx(
  UUID, UUID, UUID, TEXT, JSONB, BIGINT, TEXT, BIGINT, TEXT
);

-- Ensure Supabase roles can execute the upgraded RPC function
GRANT EXECUTE ON FUNCTION public.create_invoice_tx(
  UUID, UUID, UUID, TEXT, JSONB, BIGINT, TEXT, BIGINT, TEXT, TEXT, TEXT, TEXT, DATE, DATE, TEXT
) TO authenticated, service_role;
