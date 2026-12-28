-- TradeFlow Migration 0007: ARS Garden Weight-Based Onion Billing & Business Profile Fields
-- Strictly additive & backward-compatible. Never deletes products or modifies historical invoices.

-- 1. Add ARS Garden optional business profile fields to business_settings
ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS shop_number TEXT,
  ADD COLUMN IF NOT EXISTS business_description TEXT,
  ADD COLUMN IF NOT EXISTS secondary_contact TEXT,
  ADD COLUMN IF NOT EXISTS gpay_number TEXT;

-- 2. Add pricing_basis to products so legacy per-sack rates are never confused with per-kg rates
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS pricing_basis TEXT NOT NULL DEFAULT 'per_unit'
    CHECK (pricing_basis IN ('per_kg', 'per_unit'));

-- 3. Add bag count, optional individual bag weights, and pricing_basis snapshot to invoice_items
ALTER TABLE public.invoice_items
  ADD COLUMN IF NOT EXISTS bag_count INTEGER,
  ADD COLUMN IF NOT EXISTS bag_weights_kg JSONB,
  ADD COLUMN IF NOT EXISTS pricing_basis TEXT NOT NULL DEFAULT 'per_unit'
    CHECK (pricing_basis IN ('per_kg', 'per_unit'));

-- 4. Update create_invoice_tx (exact SAME 15-arg signature — NO new overload created)
--    Stores bag_count, bag_weights_kg, pricing_basis, and authoritative line_total_paise =
--    ROUND((quantity_milli * unit_price_paise) / 1000) where quantity_milli is total actual kg × 1000.
CREATE OR REPLACE FUNCTION public.create_invoice_tx(
  p_business_id UUID,
  p_user_id UUID,
  p_customer_id UUID,
  p_idempotency_key TEXT,
  p_items JSONB,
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
  v_business RECORD;
  v_settings RECORD;
  v_customer RECORD;
  v_product RECORD;
  v_item JSONB;
  v_qty_milli BIGINT;
  v_qty_int INTEGER;
  v_bag_count INTEGER;
  v_bag_weights JSONB;
  v_pricing_basis TEXT;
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

  SELECT response_payload INTO v_existing
  FROM public.idempotency_keys
  WHERE business_id = p_business_id AND idempotency_key = p_idempotency_key;

  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  INSERT INTO public.idempotency_keys (business_id, idempotency_key, operation)
  VALUES (p_business_id, p_idempotency_key, 'create_invoice');

  SELECT * INTO v_business
  FROM public.businesses
  WHERE id = p_business_id;

  SELECT * INTO v_settings
  FROM public.business_settings
  WHERE business_id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business settings not found';
  END IF;

  SELECT * INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id AND business_id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  SELECT COALESCE(SUM(debit_paise - credit_paise), 0) INTO v_prev_balance
  FROM public.customer_ledger
  WHERE customer_id = p_customer_id AND business_id = p_business_id;

  IF jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Bill must contain at least one item';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty_milli := COALESCE(
      NULLIF((v_item->>'quantity_milli')::BIGINT, 0),
      ((v_item->>'quantity')::INTEGER)::BIGINT * 1000
    );

    IF v_qty_milli IS NULL OR v_qty_milli <= 0 THEN
      RAISE EXCEPTION 'Item weight/quantity must be greater than zero';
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

    -- Authoritative calculation: Total Actual Weight (milli-kg) × Rate per Kg (paise) / 1000
    -- NEVER multiplied by bag_count!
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
    business_name_snapshot, business_address_snapshot, business_phone_snapshot, business_gstin_snapshot,
    template_version,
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
    v_business.name,
    v_business.address,
    v_business.contact_number,
    v_settings.gstin,
    CASE WHEN v_bill_type = 'onion' THEN 'v3-ars-garden-kg' ELSE 'v2-traditional-2col' END,
    p_user_id
  )
  RETURNING id INTO v_invoice_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty_milli := COALESCE(
      NULLIF((v_item->>'quantity_milli')::BIGINT, 0),
      ((v_item->>'quantity')::INTEGER)::BIGINT * 1000
    );
    v_qty_int := GREATEST(1, ROUND(v_qty_milli::NUMERIC / 1000.0)::INTEGER);
    v_bag_count := NULLIF((v_item->>'bag_count')::INTEGER, 0);
    v_bag_weights := v_item->'bag_weights_kg';
    v_pricing_basis := CASE WHEN (v_item->>'pricing_basis') = 'per_kg' THEN 'per_kg' ELSE 'per_unit' END;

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
      quantity, quantity_milli, bag_count, bag_weights_kg, pricing_basis,
      standard_price_paise, unit_price_paise, line_total_paise, price_source
    )
    VALUES (
      p_business_id, v_invoice_id, v_product.id, v_product.name, v_product.tamil_name, v_line_unit,
      v_qty_int, v_qty_milli, v_bag_count, v_bag_weights, v_pricing_basis,
      v_product.current_price_paise, v_unit_price, v_line_total, v_price_source
    );

    IF COALESCE((v_item->>'save_preferred_price')::BOOLEAN, FALSE) THEN
      INSERT INTO public.customer_product_prices (business_id, customer_id, product_id, preferred_price_paise, updated_by)
      VALUES (p_business_id, p_customer_id, v_product.id, v_unit_price, p_user_id)
      ON CONFLICT (business_id, customer_id, product_id)
      DO UPDATE SET preferred_price_paise = EXCLUDED.preferred_price_paise, updated_by = p_user_id, updated_at = NOW();
    END IF;

    -- Shared inventory deduction only when billing unit matches product stock unit (never mix bags & kg)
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

GRANT EXECUTE ON FUNCTION public.create_invoice_tx(
  UUID, UUID, UUID, TEXT, JSONB, BIGINT, TEXT, BIGINT, TEXT, TEXT, TEXT, TEXT, DATE, DATE, TEXT
) TO authenticated, service_role;
