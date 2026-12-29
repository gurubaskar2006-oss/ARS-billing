-- TradeFlow Migration 0010: Flat Invoice-Level Weighing Charge Correction
-- Strictly additive & backward-compatible forward migration.
-- - Preserves historical per-sack invoices and their stored total_weighing_charge_paise untouched.
-- - Drops previous create_invoice_tx signature before creating the single flat-charge 16-arg RPC
--   so PostgREST has ZERO overload ambiguity.
-- - Weighing charge is NEVER multiplied by sack quantity or onion weight.
-- - Weighing charge is NEVER treated as an inventory item or deducted from stock.

-- 1. Ensure columns exist (safe if running after 0009)
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS total_sacks INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS weighing_charge_per_sack_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_weighing_charge_paise BIGINT NOT NULL DEFAULT 0;

-- 2. Drop previous 15-arg and 16-arg overloads cleanly (idempotent)
DROP FUNCTION IF EXISTS public.create_invoice_tx(
  UUID, UUID, UUID, TEXT, JSONB, BIGINT, TEXT, BIGINT, TEXT, TEXT, TEXT, TEXT, DATE, DATE, TEXT
);
DROP FUNCTION IF EXISTS public.create_invoice_tx(
  UUID, UUID, UUID, TEXT, JSONB, BIGINT, TEXT, BIGINT, TEXT, TEXT, TEXT, TEXT, DATE, DATE, TEXT, BIGINT
);

-- 3. Single authoritative 16-argument create_invoice_tx with FLAT weighing charge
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
  p_delivery_location TEXT DEFAULT NULL,
  p_weighing_charge_paise BIGINT DEFAULT 0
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
  v_total_sacks INTEGER := 0;
  v_total_weighing BIGINT := 0;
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
  v_prev_stock_milli BIGINT;
  v_new_stock_milli BIGINT;
  v_new_stock_int INTEGER;
BEGIN
  PERFORM public.assert_business_write_access(p_business_id, p_user_id);

  IF p_amount_received_paise < 0 OR p_discount_paise < 0 THEN
    RAISE EXCEPTION 'Amounts cannot be negative';
  END IF;

  IF COALESCE(p_weighing_charge_paise, 0) < 0 THEN
    RAISE EXCEPTION 'Weighing charge cannot be negative';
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

    v_bag_count := GREATEST(0, COALESCE((v_item->>'bag_count')::INTEGER, 0));
    IF v_bill_type = 'onion' THEN
      v_total_sacks := v_total_sacks + v_bag_count;
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item->>'product_id')::UUID AND business_id = p_business_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product not found';
    END IF;

    v_unit_price := COALESCE((v_item->>'unit_price_paise')::BIGINT, v_product.current_price_paise);
    IF v_unit_price <= 0 THEN
      RAISE EXCEPTION 'Selling rate for % must be greater than zero', v_product.name;
    END IF;

    -- Authoritative calculation: Total Actual Weight (milli-kg) × Rate per Kg (paise) / 1000
    v_line_total := (v_qty_milli * v_unit_price + 500) / 1000;
    v_subtotal := v_subtotal + v_line_total;
  END LOOP;

  -- Flat invoice-level weighing charge (ONLY for onion bills; NEVER multiplied by sacks or weight)
  IF v_bill_type = 'onion' THEN
    v_total_weighing := GREATEST(0, COALESCE(p_weighing_charge_paise, 0));
  ELSE
    v_total_sacks := 0;
    v_total_weighing := 0;
  END IF;

  IF v_settings.tax_enabled AND v_settings.default_tax_rate_bps > 0 THEN
    v_tax_paise := ((v_subtotal + v_total_weighing - p_discount_paise) * v_settings.default_tax_rate_bps) / 10000;
    IF v_tax_paise < 0 THEN v_tax_paise := 0; END IF;
  END IF;

  v_invoice_total := GREATEST(0, v_subtotal + v_total_weighing + v_tax_paise - p_discount_paise);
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
    subtotal_paise, total_sacks, weighing_charge_per_sack_paise, total_weighing_charge_paise,
    tax_paise, discount_paise, invoice_total_paise,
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
    v_subtotal, v_total_sacks, 0, v_total_weighing,
    v_tax_paise, p_discount_paise, v_invoice_total,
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
    CASE WHEN v_bill_type = 'onion' THEN 'v5-ars-garden-flat-weighing-en' ELSE 'v3-traditional-2col-en' END,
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
    WHERE id = (v_item->>'product_id')::UUID AND business_id = p_business_id
    FOR UPDATE;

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
      p_business_id, v_invoice_id, v_product.id,
      CASE WHEN v_bill_type = 'onion' THEN 'Onion' ELSE v_product.name END,
      CASE WHEN v_bill_type = 'onion' THEN NULL ELSE v_product.tamil_name END,
      v_line_unit,
      v_qty_int, v_qty_milli, v_bag_count, v_bag_weights, v_pricing_basis,
      v_product.current_price_paise, v_unit_price, v_line_total, v_price_source
    );

    -- Weighing charge is NEVER deducted from inventory!
    IF v_product.track_inventory
       AND v_settings.stock_tracking_enabled
       AND v_product.stock_reconciled
       AND v_pricing_basis = 'per_kg' THEN
      v_prev_stock_milli := COALESCE(v_product.current_stock_milli, 0);
      v_new_stock_milli := v_prev_stock_milli - v_qty_milli;
      v_new_stock_int := ROUND(v_new_stock_milli::NUMERIC / 1000.0)::INTEGER;

      UPDATE public.products
      SET
        current_stock_milli = v_new_stock_milli,
        current_stock = v_new_stock_int,
        updated_at = NOW()
      WHERE id = v_product.id;

      INSERT INTO public.inventory_movements (
        business_id, product_id, movement_type,
        quantity_delta, previous_stock, updated_stock,
        quantity_milli, previous_stock_milli, updated_stock_milli,
        bag_count, unit_snapshot, invoice_id, reason, created_by
      )
      VALUES (
        p_business_id, v_product.id, 'sale',
        v_new_stock_int - v_product.current_stock, v_product.current_stock, v_new_stock_int,
        -v_qty_milli, v_prev_stock_milli, v_new_stock_milli,
        v_bag_count, 'kg', v_invoice_id,
        'Sale via ' || v_invoice_number || ' (' || v_bill_type || ')', p_user_id
      );
    ELSIF v_product.track_inventory
          AND v_settings.stock_tracking_enabled
          AND LOWER(v_line_unit) = LOWER(v_product.unit)
          AND v_pricing_basis = 'per_unit' THEN
      UPDATE public.products
      SET current_stock = current_stock - v_qty_int, updated_at = NOW()
      WHERE id = v_product.id;

      INSERT INTO public.inventory_movements (
        business_id, product_id, movement_type,
        quantity_delta, previous_stock, updated_stock,
        unit_snapshot, invoice_id, reason, created_by
      )
      VALUES (
        p_business_id, v_product.id, 'sale',
        -v_qty_int, v_product.current_stock, v_product.current_stock - v_qty_int,
        v_product.unit, v_invoice_id,
        'Sale via ' || v_invoice_number || ' (' || v_bill_type || ')', p_user_id
      );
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
      'total_sacks', v_total_sacks,
      'total_weighing_charge_paise', v_total_weighing,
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
    'subtotal_paise', v_subtotal,
    'total_sacks', v_total_sacks,
    'weighing_charge_per_sack_paise', 0,
    'total_weighing_charge_paise', v_total_weighing,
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
  UUID, UUID, UUID, TEXT, JSONB, BIGINT, TEXT, BIGINT, TEXT, TEXT, TEXT, TEXT, DATE, DATE, TEXT, BIGINT
) TO authenticated, service_role;
