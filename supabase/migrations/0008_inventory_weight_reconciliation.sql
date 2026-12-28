-- TradeFlow Migration 0008: Kilogram-Based Inventory Synchronization & Stock Reconciliation
-- Strictly additive & backward-compatible.
-- - Never deletes products, historical movements, or invoices.
-- - Never silently converts legacy sack counts into kilogram weights.
-- - Never creates RPC overloads on create_invoice_tx.

-- 1. Add milli-unit precision & reconciliation tracking to products
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS current_stock_milli BIGINT,
  ADD COLUMN IF NOT EXISTS low_stock_threshold_milli BIGINT,
  ADD COLUMN IF NOT EXISTS stock_unit TEXT NOT NULL DEFAULT 'unit',
  ADD COLUMN IF NOT EXISTS stock_reconciled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS stock_reconciled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS stock_reconciled_by UUID;

-- 2. Add milli-kg precision, optional bag count, and unit snapshot to inventory_movements
ALTER TABLE public.inventory_movements
  ADD COLUMN IF NOT EXISTS quantity_milli BIGINT,
  ADD COLUMN IF NOT EXISTS previous_stock_milli BIGINT,
  ADD COLUMN IF NOT EXISTS updated_stock_milli BIGINT,
  ADD COLUMN IF NOT EXISTS bag_count INTEGER,
  ADD COLUMN IF NOT EXISTS unit_snapshot TEXT;

-- Backfill unit_snapshot on legacy rows without altering numeric balances
UPDATE public.inventory_movements m
SET unit_snapshot = COALESCE(p.unit, 'unit')
FROM public.products p
WHERE m.product_id = p.id
  AND m.unit_snapshot IS NULL;

-- Expand movement_type CHECK constraint to allow 'reconciliation'
ALTER TABLE public.inventory_movements
  DROP CONSTRAINT IF EXISTS inventory_movements_movement_type_check;

ALTER TABLE public.inventory_movements
  ADD CONSTRAINT inventory_movements_movement_type_check
  CHECK (movement_type IN (
    'opening_stock',
    'stock_received',
    'sale',
    'sale_reversal',
    'damaged_stock',
    'spoiled_stock',
    'manual_adjustment',
    'reconciliation'
  ));

-- 3. New atomic RPC for kg-based stock arrivals, damaged/spoiled, corrections & one-time reconciliation
CREATE OR REPLACE FUNCTION public.adjust_inventory_weight_tx(
  p_business_id UUID,
  p_user_id UUID,
  p_product_id UUID,
  p_movement_type TEXT,
  p_weight_milli BIGINT,
  p_bag_count INTEGER DEFAULT NULL,
  p_reason TEXT DEFAULT NULL,
  p_mode TEXT DEFAULT 'delta', -- 'delta' or 'set_balance'
  p_occurred_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_product RECORD;
  v_prev_milli BIGINT;
  v_delta_milli BIGINT;
  v_new_milli BIGINT;
  v_prev_int INTEGER;
  v_new_int INTEGER;
  v_delta_int INTEGER;
  v_occurred TIMESTAMPTZ := COALESCE(p_occurred_at, NOW());
BEGIN
  PERFORM public.assert_business_write_access(p_business_id, p_user_id);

  IF p_movement_type NOT IN (
    'opening_stock',
    'stock_received',
    'damaged_stock',
    'spoiled_stock',
    'manual_adjustment',
    'reconciliation'
  ) THEN
    RAISE EXCEPTION 'Invalid stock movement type: %', p_movement_type;
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE id = p_product_id AND business_id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  -- One-time reconciliation guard: prevent accidental double reconciliation
  IF p_movement_type = 'reconciliation' THEN
    IF v_product.stock_reconciled THEN
      RAISE EXCEPTION 'Stock reconciliation already completed for %. Use Stock Correction for future adjustments.', v_product.name;
    END IF;

    IF p_weight_milli < 0 THEN
      RAISE EXCEPTION 'Reconciled stock weight cannot be negative';
    END IF;

    v_prev_milli := COALESCE(v_product.current_stock_milli, 0);
    v_new_milli := p_weight_milli;
    v_delta_milli := v_new_milli; -- Establishes authoritative opening kg balance (does NOT add legacy sacks)

    v_prev_int := v_product.current_stock;
    v_new_int := ROUND(v_new_milli::NUMERIC / 1000.0)::INTEGER;
    v_delta_int := v_new_int;

    UPDATE public.products
    SET
      current_stock_milli = v_new_milli,
      current_stock = v_new_int,
      stock_unit = 'kg',
      unit = 'Kg',
      pricing_basis = 'per_kg',
      stock_reconciled = TRUE,
      stock_reconciled_at = v_occurred,
      stock_reconciled_by = p_user_id,
      low_stock_threshold_milli = COALESCE(low_stock_threshold_milli, 100000), -- Default 100 kg threshold
      updated_at = NOW()
    WHERE id = v_product.id;

    INSERT INTO public.inventory_movements (
      business_id, product_id, movement_type,
      quantity_delta, previous_stock, updated_stock,
      quantity_milli, previous_stock_milli, updated_stock_milli,
      bag_count, unit_snapshot, reason, created_by, created_at
    )
    VALUES (
      p_business_id, v_product.id, 'reconciliation',
      v_delta_int, v_prev_int, v_new_int,
      v_delta_milli, v_prev_milli, v_new_milli,
      NULLIF(p_bag_count, 0), 'kg',
      COALESCE(NULLIF(TRIM(p_reason), ''), 'One-time opening kilogram stock reconciliation'),
      p_user_id, v_occurred
    );

    RETURN jsonb_build_object(
      'product_id', v_product.id,
      'previous_stock_milli', v_prev_milli,
      'updated_stock_milli', v_new_milli,
      'stock_reconciled', TRUE
    );
  END IF;

  -- Block normal kg adjustments on unreconciled products so legacy sacks & kg are never mixed
  IF NOT v_product.stock_reconciled AND p_movement_type <> 'opening_stock' THEN
    RAISE EXCEPTION 'Stock reconciliation is required for % before adding or adjusting kilogram stock.', v_product.name;
  END IF;

  v_prev_milli := COALESCE(v_product.current_stock_milli, 0);

  IF p_mode = 'set_balance' THEN
    IF p_weight_milli < 0 THEN
      RAISE EXCEPTION 'Corrected physical stock weight cannot be negative';
    END IF;
    v_new_milli := p_weight_milli;
    v_delta_milli := v_new_milli - v_prev_milli;
  ELSIF p_movement_type IN ('damaged_stock', 'spoiled_stock') THEN
    IF p_weight_milli <= 0 THEN
      RAISE EXCEPTION 'Damaged or spoiled weight must be greater than zero';
    END IF;
    v_delta_milli := -ABS(p_weight_milli);
    v_new_milli := v_prev_milli + v_delta_milli;
  ELSIF p_movement_type IN ('stock_received', 'opening_stock') THEN
    IF p_weight_milli <= 0 THEN
      RAISE EXCEPTION 'Incoming stock weight must be greater than zero';
    END IF;
    v_delta_milli := ABS(p_weight_milli);
    v_new_milli := v_prev_milli + v_delta_milli;
  ELSE
    IF p_weight_milli = 0 THEN
      RAISE EXCEPTION 'Adjustment weight cannot be zero';
    END IF;
    v_delta_milli := p_weight_milli;
    v_new_milli := v_prev_milli + v_delta_milli;
  END IF;

  -- NOTE: Do NOT silently clamp negative stock to zero; discrepancies remain visible for reconciliation.
  v_prev_int := v_product.current_stock;
  v_new_int := ROUND(v_new_milli::NUMERIC / 1000.0)::INTEGER;
  v_delta_int := v_new_int - v_prev_int;

  UPDATE public.products
  SET
    current_stock_milli = v_new_milli,
    current_stock = v_new_int,
    stock_unit = CASE WHEN p_movement_type = 'opening_stock' THEN 'kg' ELSE stock_unit END,
    stock_reconciled = CASE WHEN p_movement_type = 'opening_stock' THEN TRUE ELSE stock_reconciled END,
    stock_reconciled_at = CASE WHEN p_movement_type = 'opening_stock' THEN COALESCE(stock_reconciled_at, v_occurred) ELSE stock_reconciled_at END,
    updated_at = NOW()
  WHERE id = v_product.id;

  INSERT INTO public.inventory_movements (
    business_id, product_id, movement_type,
    quantity_delta, previous_stock, updated_stock,
    quantity_milli, previous_stock_milli, updated_stock_milli,
    bag_count, unit_snapshot, reason, created_by, created_at
  )
  VALUES (
    p_business_id, v_product.id, p_movement_type,
    v_delta_int, v_prev_int, v_new_int,
    v_delta_milli, v_prev_milli, v_new_milli,
    NULLIF(p_bag_count, 0), COALESCE(NULLIF(v_product.stock_unit, ''), 'kg'),
    NULLIF(TRIM(p_reason), ''), p_user_id, v_occurred
  );

  RETURN jsonb_build_object(
    'product_id', v_product.id,
    'previous_stock_milli', v_prev_milli,
    'updated_stock_milli', v_new_milli,
    'delta_milli', v_delta_milli,
    'is_negative', (v_new_milli < 0)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.adjust_inventory_weight_tx(
  UUID, UUID, UUID, TEXT, BIGINT, INTEGER, TEXT, TEXT, TIMESTAMPTZ
) TO authenticated, service_role;

-- 4. Update create_invoice_tx (EXACT SAME 15-arg signature — NO overload!)
--    - Optional tracking: NEVER blocks billing on insufficient stock.
--    - Exact decimal milli-kg deduction for reconciled kg-based products.
--    - Allows negative stock flag instead of silent clamping to zero.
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
  v_prev_stock_milli BIGINT;
  v_new_stock_milli BIGINT;
  v_new_stock_int INTEGER;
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

    -- Exact kilogram deduction ONLY when tracking is enabled AND stock is reconciled as kg
    -- Never mixes legacy sacks with kg, never blocks billing, and never silently clamps to 0.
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
      -- Preserve legacy unit-based tracking for non-reconciled Function items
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

-- 5. Update cancel_invoice_tx to reverse the EXACT inventory movement deducted on sale
--    (supports decimal milli-kg, prevents restoring items that were never deducted, avoids mixing units)
CREATE OR REPLACE FUNCTION public.cancel_invoice_tx(
  p_business_id UUID,
  p_user_id UUID,
  p_invoice_id UUID,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_invoice RECORD;
  v_customer RECORD;
  v_sale_mov RECORD;
  v_product RECORD;
  v_live_balance BIGINT;
  v_new_balance BIGINT;
  v_restore_milli BIGINT;
  v_prev_milli BIGINT;
  v_new_milli BIGINT;
  v_restore_int INTEGER;
  v_new_int INTEGER;
BEGIN
  PERFORM public.assert_business_write_access(p_business_id, p_user_id);

  IF TRIM(COALESCE(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'Cancellation reason is required';
  END IF;

  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id AND business_id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  IF v_invoice.status <> 'posted' THEN
    RAISE EXCEPTION 'Only posted invoices can be cancelled (current status: %)', v_invoice.status;
  END IF;

  SELECT * INTO v_customer FROM public.customers WHERE id = v_invoice.customer_id FOR UPDATE;

  SELECT COALESCE(SUM(debit_paise - credit_paise), 0) INTO v_live_balance
  FROM public.customer_ledger
  WHERE customer_id = v_invoice.customer_id AND business_id = p_business_id;

  -- Reverse invoice debit
  v_new_balance := v_live_balance - v_invoice.invoice_total_paise;
  IF v_invoice.invoice_total_paise > 0 THEN
    INSERT INTO public.customer_ledger (
      business_id, customer_id, transaction_type, invoice_id,
      debit_paise, credit_paise, balance_after_paise,
      description, reference_info, created_by
    )
    VALUES (
      p_business_id, v_invoice.customer_id, 'invoice_reversal', v_invoice.id,
      0, v_invoice.invoice_total_paise, v_new_balance,
      'Reversal of cancelled invoice ' || v_invoice.invoice_number || ': ' || TRIM(p_reason),
      v_invoice.invoice_number, p_user_id
    );
  END IF;

  -- Reverse associated payment if one was recorded on this invoice
  IF v_invoice.amount_received_paise > 0 THEN
    v_new_balance := v_new_balance + v_invoice.amount_received_paise;
    UPDATE public.payments
    SET is_reversed = TRUE
    WHERE invoice_id = v_invoice.id AND business_id = p_business_id;

    INSERT INTO public.customer_ledger (
      business_id, customer_id, transaction_type, invoice_id,
      debit_paise, credit_paise, balance_after_paise,
      description, reference_info, created_by
    )
    VALUES (
      p_business_id, v_invoice.customer_id, 'refund', v_invoice.id,
      v_invoice.amount_received_paise, 0, v_new_balance,
      'Payment reversal for cancelled invoice ' || v_invoice.invoice_number,
      v_invoice.invoice_number, p_user_id
    );
  END IF;

  -- Restore ONLY the exact stock movements actually deducted for this invoice (prevents double-restore or unit mismatch)
  FOR v_sale_mov IN
    SELECT * FROM public.inventory_movements
    WHERE invoice_id = v_invoice.id
      AND business_id = p_business_id
      AND movement_type = 'sale'
  LOOP
    -- Guard against duplicate reversal
    IF EXISTS (
      SELECT 1 FROM public.inventory_movements
      WHERE invoice_id = v_invoice.id
        AND product_id = v_sale_mov.product_id
        AND movement_type = 'sale_reversal'
    ) THEN
      CONTINUE;
    END IF;

    SELECT * INTO v_product FROM public.products WHERE id = v_sale_mov.product_id FOR UPDATE;
    IF NOT FOUND THEN CONTINUE; END IF;

    IF v_sale_mov.quantity_milli IS NOT NULL THEN
      v_restore_milli := ABS(v_sale_mov.quantity_milli);
      v_prev_milli := COALESCE(v_product.current_stock_milli, 0);
      v_new_milli := v_prev_milli + v_restore_milli;
      v_new_int := ROUND(v_new_milli::NUMERIC / 1000.0)::INTEGER;

      UPDATE public.products
      SET
        current_stock_milli = v_new_milli,
        current_stock = v_new_int,
        updated_at = NOW()
      WHERE id = v_product.id;

      INSERT INTO public.inventory_movements (
        business_id, product_id, movement_type,
        quantity_delta, previous_stock, updated_stock,
        quantity_milli, previous_stock_milli, updated_stock_milli,
        bag_count, unit_snapshot, invoice_id, reason, created_by
      )
      VALUES (
        p_business_id, v_product.id, 'sale_reversal',
        v_new_int - v_product.current_stock, v_product.current_stock, v_new_int,
        v_restore_milli, v_prev_milli, v_new_milli,
        v_sale_mov.bag_count, COALESCE(v_sale_mov.unit_snapshot, 'kg'),
        v_invoice.id, 'Cancelled ' || v_invoice.invoice_number || ': ' || TRIM(p_reason), p_user_id
      );
    ELSE
      -- Historical unit-based reversal preserved intact
      v_restore_int := ABS(v_sale_mov.quantity_delta);
      UPDATE public.products
      SET current_stock = current_stock + v_restore_int, updated_at = NOW()
      WHERE id = v_product.id;

      INSERT INTO public.inventory_movements (
        business_id, product_id, movement_type,
        quantity_delta, previous_stock, updated_stock,
        unit_snapshot, invoice_id, reason, created_by
      )
      VALUES (
        p_business_id, v_product.id, 'sale_reversal',
        v_restore_int, v_product.current_stock, v_product.current_stock + v_restore_int,
        COALESCE(v_sale_mov.unit_snapshot, v_product.unit),
        v_invoice.id, 'Cancelled ' || v_invoice.invoice_number || ': ' || TRIM(p_reason), p_user_id
      );
    END IF;
  END LOOP;

  UPDATE public.invoices
  SET status = 'cancelled', cancellation_reason = TRIM(p_reason), cancelled_at = NOW(), cancelled_by = p_user_id
  WHERE id = v_invoice.id;

  UPDATE public.customers
  SET current_balance_paise = v_new_balance, updated_at = NOW()
  WHERE id = v_invoice.customer_id;

  INSERT INTO public.audit_logs (business_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_business_id, p_user_id, 'invoice.cancelled', 'invoice', v_invoice.id,
    jsonb_build_object('invoice_number', v_invoice.invoice_number, 'reason', TRIM(p_reason), 'new_balance_paise', v_new_balance)
  );

  RETURN jsonb_build_object('invoice_id', v_invoice.id, 'status', 'cancelled', 'new_balance_paise', v_new_balance);
END;
$$;
