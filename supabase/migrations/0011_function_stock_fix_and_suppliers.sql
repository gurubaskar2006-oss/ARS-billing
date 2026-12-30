-- TradeFlow Migration 0011: Function Billing Stock Validation Fix & Supplier Account Book
-- Strictly additive & backward-compatible.
-- - Keeps products_current_stock_check (current_stock >= 0) 100% intact.
-- - Fixes create_invoice_tx to pre-aggregate quantities per product_id and validate
--   sufficient stock ONLY when tracking is enabled (untracked items never fail or deduct).
-- - Adds Khatabook-inspired Supplier Management (suppliers, supplier_supplies,
--   supplier_payments, supplier_ledger) with RLS, business isolation, atomic RPCs,
--   idempotency, multi-lot support, and optional inventory integration.
-- - Adds controlled customer manual balance adjustment RPC (adjust_customer_balance_tx).

-- ============================================================================
-- PART 1: Fix create_invoice_tx (exact SAME 16-arg signature — NO overload!)
-- ============================================================================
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
  v_agg RECORD;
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
  v_available_milli BIGINT;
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

  -- Pre-validate prices & aggregate stock requirements per product_id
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

    v_line_total := (v_qty_milli * v_unit_price + 500) / 1000;
    v_subtotal := v_subtotal + v_line_total;
  END LOOP;

  -- Authoritative AGGREGATED stock validation for tracked products ONLY
  -- Prevents products_current_stock_check constraint violation and handles repeated product rows.
  IF v_settings.stock_tracking_enabled THEN
    FOR v_agg IN
      SELECT
        (elem->>'product_id')::UUID AS product_id,
        CASE WHEN (elem->>'pricing_basis') = 'per_kg' THEN 'per_kg' ELSE 'per_unit' END AS pricing_basis,
        COALESCE(NULLIF(TRIM(elem->>'unit'), ''), '') AS req_unit,
        SUM(COALESCE(NULLIF((elem->>'quantity_milli')::BIGINT, 0), ((elem->>'quantity')::INTEGER)::BIGINT * 1000)) AS total_milli,
        SUM(GREATEST(1, ROUND(COALESCE(NULLIF((elem->>'quantity_milli')::BIGINT, 0), ((elem->>'quantity')::INTEGER)::BIGINT * 1000)::NUMERIC / 1000.0)::INTEGER)) AS total_int
      FROM jsonb_array_elements(p_items) AS elem
      GROUP BY 1, 2, 3
    LOOP
      SELECT * INTO v_product
      FROM public.products
      WHERE id = v_agg.product_id AND business_id = p_business_id
      FOR UPDATE;

      IF NOT FOUND OR NOT v_product.track_inventory THEN
        CONTINUE;
      END IF;

      IF v_product.stock_reconciled AND v_agg.pricing_basis = 'per_kg' THEN
        v_available_milli := COALESCE(v_product.current_stock_milli, 0);
        IF v_available_milli < v_agg.total_milli THEN
          RAISE EXCEPTION 'INSUFFICIENT_STOCK|%|%|%|kg',
            v_product.name,
            TRIM(TO_CHAR(v_available_milli::NUMERIC / 1000.0, 'FM999999990.000')),
            TRIM(TO_CHAR(v_agg.total_milli::NUMERIC / 1000.0, 'FM999999990.000'));
        END IF;
      ELSIF v_agg.pricing_basis = 'per_unit'
            AND (v_agg.req_unit = '' OR LOWER(v_agg.req_unit) = LOWER(v_product.unit)) THEN
        IF v_product.current_stock < v_agg.total_int THEN
          RAISE EXCEPTION 'INSUFFICIENT_STOCK|%|%|%|%',
            v_product.name,
            v_product.current_stock,
            v_agg.total_int,
            v_product.unit;
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- Flat invoice-level weighing charge (ONLY for onion bills)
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

    -- Only deduct stock for tracked products when global tracking is enabled
    IF v_product.track_inventory AND v_settings.stock_tracking_enabled THEN
      IF v_product.stock_reconciled AND v_pricing_basis = 'per_kg' THEN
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
      ELSIF v_pricing_basis = 'per_unit' AND LOWER(v_line_unit) = LOWER(v_product.unit) THEN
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

-- ============================================================================
-- PART 2: Controlled Customer Manual Balance Adjustment RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.adjust_customer_balance_tx(
  p_business_id UUID,
  p_user_id UUID,
  p_customer_id UUID,
  p_idempotency_key TEXT,
  p_entry_type TEXT, -- 'debit_adjustment' (customer owes more) or 'credit_note' (reduces balance)
  p_amount_paise BIGINT,
  p_reason TEXT,
  p_occurred_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing JSONB;
  v_customer RECORD;
  v_prev_balance BIGINT;
  v_new_balance BIGINT;
  v_debit BIGINT := 0;
  v_credit BIGINT := 0;
  v_ledger_id UUID;
BEGIN
  PERFORM public.assert_business_write_access(p_business_id, p_user_id);

  IF p_entry_type NOT IN ('debit_adjustment', 'credit_note') THEN
    RAISE EXCEPTION 'Invalid manual entry type';
  END IF;
  IF p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Adjustment amount must be greater than zero';
  END IF;
  IF TRIM(COALESCE(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'Reason is required for manual balance adjustments';
  END IF;

  SELECT response_payload INTO v_existing
  FROM public.idempotency_keys
  WHERE business_id = p_business_id AND idempotency_key = p_idempotency_key;
  IF v_existing IS NOT NULL THEN RETURN v_existing; END IF;

  INSERT INTO public.idempotency_keys (business_id, idempotency_key, operation)
  VALUES (p_business_id, p_idempotency_key, 'adjust_customer_balance');

  SELECT * INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id AND business_id = p_business_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer not found'; END IF;

  SELECT COALESCE(SUM(debit_paise - credit_paise), 0) INTO v_prev_balance
  FROM public.customer_ledger
  WHERE customer_id = p_customer_id AND business_id = p_business_id;

  IF p_entry_type = 'debit_adjustment' THEN
    v_debit := p_amount_paise;
    v_new_balance := v_prev_balance + p_amount_paise;
  ELSE
    v_credit := p_amount_paise;
    v_new_balance := v_prev_balance - p_amount_paise;
  END IF;

  INSERT INTO public.customer_ledger (
    business_id, customer_id, transaction_type,
    debit_paise, credit_paise, balance_after_paise,
    description, reference_info, created_by, created_at
  )
  VALUES (
    p_business_id, p_customer_id, p_entry_type,
    v_debit, v_credit, v_new_balance,
    TRIM(p_reason), 'MANUAL', p_user_id, COALESCE(p_occurred_at, NOW())
  )
  RETURNING id INTO v_ledger_id;

  UPDATE public.customers
  SET current_balance_paise = v_new_balance, updated_at = NOW()
  WHERE id = p_customer_id;

  v_existing := jsonb_build_object(
    'ledger_id', v_ledger_id,
    'previous_balance_paise', v_prev_balance,
    'closing_balance_paise', v_new_balance
  );

  UPDATE public.idempotency_keys
  SET resource_id = v_ledger_id, response_payload = v_existing
  WHERE business_id = p_business_id AND idempotency_key = p_idempotency_key;

  RETURN v_existing;
END;
$$;

GRANT EXECUTE ON FUNCTION public.adjust_customer_balance_tx(
  UUID, UUID, UUID, TEXT, TEXT, BIGINT, TEXT, TIMESTAMPTZ
) TO authenticated, service_role;

-- ============================================================================
-- PART 3: Supplier Management Tables + RLS (Business Isolated)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  supplier_code TEXT NOT NULL,
  name TEXT NOT NULL,
  business_name TEXT,
  mobile TEXT NOT NULL DEFAULT '',
  whatsapp_number TEXT NOT NULL DEFAULT '',
  address TEXT,
  notes TEXT,
  current_balance_paise BIGINT NOT NULL DEFAULT 0, -- positive = we owe supplier; negative = advance paid
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, supplier_code)
);

CREATE TABLE IF NOT EXISTS public.supplier_supplies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  supply_number TEXT NOT NULL,
  supply_date DATE NOT NULL DEFAULT (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE,
  lot_number TEXT,
  purchase_amount_paise BIGINT NOT NULL CHECK (purchase_amount_paise >= 0),
  amount_paid_paise BIGINT NOT NULL DEFAULT 0 CHECK (amount_paid_paise >= 0),
  payment_method TEXT CHECK (payment_method IN ('cash', 'upi', 'bank_transfer', 'other')),
  sack_quantity INTEGER,
  weight_milli BIGINT,
  rate_per_kg_paise BIGINT,
  add_to_inventory BOOLEAN NOT NULL DEFAULT FALSE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  notes TEXT,
  is_reversed BOOLEAN NOT NULL DEFAULT FALSE,
  reversal_reason TEXT,
  reversed_at TIMESTAMPTZ,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, supply_number)
);

CREATE TABLE IF NOT EXISTS public.supplier_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  supply_id UUID REFERENCES public.supplier_supplies(id) ON DELETE SET NULL,
  payment_number TEXT NOT NULL,
  payment_date DATE NOT NULL DEFAULT (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'upi', 'bank_transfer', 'other')),
  reference_number TEXT,
  notes TEXT,
  previous_balance_paise BIGINT NOT NULL DEFAULT 0,
  closing_balance_paise BIGINT NOT NULL DEFAULT 0,
  is_reversed BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, payment_number)
);

CREATE TABLE IF NOT EXISTS public.supplier_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN (
    'opening_balance',
    'supply_purchase',
    'payment_made',
    'supply_reversal',
    'payment_reversal',
    'debit_adjustment',
    'credit_adjustment'
  )),
  supply_id UUID REFERENCES public.supplier_supplies(id) ON DELETE SET NULL,
  payment_id UUID REFERENCES public.supplier_payments(id) ON DELETE SET NULL,
  debit_paise BIGINT NOT NULL DEFAULT 0,   -- increases payable to supplier
  credit_paise BIGINT NOT NULL DEFAULT 0,  -- reduces payable to supplier
  balance_after_paise BIGINT NOT NULL DEFAULT 0,
  lot_number TEXT,
  description TEXT NOT NULL,
  reference_info TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_suppliers_biz ON public.suppliers(business_id);
CREATE INDEX IF NOT EXISTS idx_supplier_supplies_sup ON public.supplier_supplies(business_id, supplier_id, supply_date DESC);
CREATE INDEX IF NOT EXISTS idx_supplier_payments_sup ON public.supplier_payments(business_id, supplier_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_supplier_ledger_sup ON public.supplier_ledger(business_id, supplier_id, created_at DESC);

ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_supplies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS suppliers_biz_access ON public.suppliers;
CREATE POLICY suppliers_biz_access ON public.suppliers
  FOR ALL USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));

DROP POLICY IF EXISTS supplier_supplies_biz_access ON public.supplier_supplies;
CREATE POLICY supplier_supplies_biz_access ON public.supplier_supplies
  FOR ALL USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));

DROP POLICY IF EXISTS supplier_payments_biz_access ON public.supplier_payments;
CREATE POLICY supplier_payments_biz_access ON public.supplier_payments
  FOR ALL USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));

DROP POLICY IF EXISTS supplier_ledger_biz_access ON public.supplier_ledger;
CREATE POLICY supplier_ledger_biz_access ON public.supplier_ledger
  FOR ALL USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));

-- ============================================================================
-- PART 4: Supplier Atomic RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.create_supplier_with_opening_balance_tx(
  p_business_id UUID,
  p_user_id UUID,
  p_name TEXT,
  p_business_name TEXT DEFAULT '',
  p_mobile TEXT DEFAULT '',
  p_whatsapp_number TEXT DEFAULT '',
  p_address TEXT DEFAULT '',
  p_notes TEXT DEFAULT '',
  p_opening_balance_paise BIGINT DEFAULT 0,
  p_opening_date DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_seq INTEGER;
  v_code TEXT;
  v_supplier_id UUID;
BEGIN
  PERFORM public.assert_business_write_access(p_business_id, p_user_id);

  IF TRIM(COALESCE(p_name, '')) = '' THEN
    RAISE EXCEPTION 'Supplier name is required';
  END IF;

  SELECT COALESCE(COUNT(*), 0) + 1 INTO v_seq
  FROM public.suppliers WHERE business_id = p_business_id;
  v_code := 'SUP-' || LPAD(v_seq::TEXT, 4, '0');
  WHILE EXISTS (SELECT 1 FROM public.suppliers WHERE business_id = p_business_id AND supplier_code = v_code) LOOP
    v_seq := v_seq + 1;
    v_code := 'SUP-' || LPAD(v_seq::TEXT, 4, '0');
  END LOOP;

  INSERT INTO public.suppliers (
    business_id, supplier_code, name, business_name, mobile, whatsapp_number,
    address, notes, current_balance_paise, created_by
  )
  VALUES (
    p_business_id, v_code, TRIM(p_name), NULLIF(TRIM(p_business_name), ''),
    TRIM(COALESCE(p_mobile, '')), TRIM(COALESCE(NULLIF(p_whatsapp_number, ''), COALESCE(p_mobile, ''))),
    NULLIF(TRIM(p_address), ''), NULLIF(TRIM(p_notes), ''),
    COALESCE(p_opening_balance_paise, 0), p_user_id
  )
  RETURNING id INTO v_supplier_id;

  IF COALESCE(p_opening_balance_paise, 0) <> 0 THEN
    INSERT INTO public.supplier_ledger (
      business_id, supplier_id, transaction_type,
      debit_paise, credit_paise, balance_after_paise,
      description, reference_info, created_by, created_at
    )
    VALUES (
      p_business_id, v_supplier_id, 'opening_balance',
      CASE WHEN p_opening_balance_paise > 0 THEN p_opening_balance_paise ELSE 0 END,
      CASE WHEN p_opening_balance_paise < 0 THEN ABS(p_opening_balance_paise) ELSE 0 END,
      p_opening_balance_paise,
      'Opening balance', 'OPENING', p_user_id,
      COALESCE((p_opening_date::TEXT || 'T09:00:00+05:30')::TIMESTAMPTZ, NOW())
    );
  END IF;

  RETURN jsonb_build_object('id', v_supplier_id, 'supplier_code', v_code);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_supplier_supply_tx(
  p_business_id UUID,
  p_user_id UUID,
  p_supplier_id UUID,
  p_idempotency_key TEXT,
  p_supply_date DATE,
  p_lot_number TEXT,
  p_purchase_amount_paise BIGINT,
  p_amount_paid_paise BIGINT DEFAULT 0,
  p_payment_method TEXT DEFAULT NULL,
  p_sack_quantity INTEGER DEFAULT NULL,
  p_weight_milli BIGINT DEFAULT NULL,
  p_rate_per_kg_paise BIGINT DEFAULT NULL,
  p_add_to_inventory BOOLEAN DEFAULT FALSE,
  p_product_id UUID DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing JSONB;
  v_supplier RECORD;
  v_product RECORD;
  v_prev_balance BIGINT;
  v_after_purchase BIGINT;
  v_closing_balance BIGINT;
  v_supply_seq INTEGER;
  v_supply_number TEXT;
  v_supply_id UUID;
  v_pay_seq INTEGER;
  v_pay_number TEXT := NULL;
  v_payment_id UUID := NULL;
  v_prev_milli BIGINT;
  v_new_milli BIGINT;
  v_new_int INTEGER;
BEGIN
  PERFORM public.assert_business_write_access(p_business_id, p_user_id);

  IF p_purchase_amount_paise < 0 OR p_amount_paid_paise < 0 THEN
    RAISE EXCEPTION 'Amounts cannot be negative';
  END IF;
  IF p_amount_paid_paise > 0 AND p_payment_method IS NULL THEN
    RAISE EXCEPTION 'Payment method is required when amount paid > 0';
  END IF;

  SELECT response_payload INTO v_existing
  FROM public.idempotency_keys
  WHERE business_id = p_business_id AND idempotency_key = p_idempotency_key;
  IF v_existing IS NOT NULL THEN RETURN v_existing; END IF;

  INSERT INTO public.idempotency_keys (business_id, idempotency_key, operation)
  VALUES (p_business_id, p_idempotency_key, 'record_supplier_supply');

  SELECT * INTO v_supplier
  FROM public.suppliers
  WHERE id = p_supplier_id AND business_id = p_business_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Supplier not found'; END IF;

  SELECT COALESCE(SUM(debit_paise - credit_paise), 0) INTO v_prev_balance
  FROM public.supplier_ledger
  WHERE supplier_id = p_supplier_id AND business_id = p_business_id;

  SELECT COALESCE(COUNT(*), 0) + 1 INTO v_supply_seq
  FROM public.supplier_supplies WHERE business_id = p_business_id;
  v_supply_number := 'SP-' || LPAD(v_supply_seq::TEXT, 6, '0');
  WHILE EXISTS (SELECT 1 FROM public.supplier_supplies WHERE business_id = p_business_id AND supply_number = v_supply_number) LOOP
    v_supply_seq := v_supply_seq + 1;
    v_supply_number := 'SP-' || LPAD(v_supply_seq::TEXT, 6, '0');
  END LOOP;

  INSERT INTO public.supplier_supplies (
    business_id, supplier_id, supply_number, supply_date, lot_number,
    purchase_amount_paise, amount_paid_paise, payment_method,
    sack_quantity, weight_milli, rate_per_kg_paise,
    add_to_inventory, product_id, notes, created_by
  )
  VALUES (
    p_business_id, p_supplier_id, v_supply_number, COALESCE(p_supply_date, (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE),
    NULLIF(TRIM(p_lot_number), ''),
    p_purchase_amount_paise, p_amount_paid_paise,
    CASE WHEN p_amount_paid_paise > 0 THEN p_payment_method ELSE NULL END,
    NULLIF(p_sack_quantity, 0), NULLIF(p_weight_milli, 0), NULLIF(p_rate_per_kg_paise, 0),
    COALESCE(p_add_to_inventory, FALSE), p_product_id, NULLIF(TRIM(p_notes), ''), p_user_id
  )
  RETURNING id INTO v_supply_id;

  v_after_purchase := v_prev_balance + p_purchase_amount_paise;
  v_closing_balance := v_after_purchase - p_amount_paid_paise;

  IF p_purchase_amount_paise > 0 THEN
    INSERT INTO public.supplier_ledger (
      business_id, supplier_id, transaction_type, supply_id,
      debit_paise, credit_paise, balance_after_paise, lot_number,
      description, reference_info, created_by
    )
    VALUES (
      p_business_id, p_supplier_id, 'supply_purchase', v_supply_id,
      p_purchase_amount_paise, 0, v_after_purchase, NULLIF(TRIM(p_lot_number), ''),
      'Supply ' || v_supply_number || CASE WHEN NULLIF(TRIM(p_lot_number), '') IS NOT NULL THEN ' (Lot ' || TRIM(p_lot_number) || ')' ELSE '' END,
      v_supply_number, p_user_id
    );
  END IF;

  IF p_amount_paid_paise > 0 THEN
    SELECT COALESCE(COUNT(*), 0) + 1 INTO v_pay_seq
    FROM public.supplier_payments WHERE business_id = p_business_id;
    v_pay_number := 'SPAY-' || LPAD(v_pay_seq::TEXT, 6, '0');
    WHILE EXISTS (SELECT 1 FROM public.supplier_payments WHERE business_id = p_business_id AND payment_number = v_pay_number) LOOP
      v_pay_seq := v_pay_seq + 1;
      v_pay_number := 'SPAY-' || LPAD(v_pay_seq::TEXT, 6, '0');
    END LOOP;

    INSERT INTO public.supplier_payments (
      business_id, supplier_id, supply_id, payment_number, payment_date,
      amount_paise, payment_method, previous_balance_paise, closing_balance_paise,
      notes, created_by
    )
    VALUES (
      p_business_id, p_supplier_id, v_supply_id, v_pay_number,
      COALESCE(p_supply_date, (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE),
      p_amount_paid_paise, p_payment_method, v_after_purchase, v_closing_balance,
      'Payment on ' || v_supply_number, p_user_id
    )
    RETURNING id INTO v_payment_id;

    INSERT INTO public.supplier_ledger (
      business_id, supplier_id, transaction_type, supply_id, payment_id,
      debit_paise, credit_paise, balance_after_paise, lot_number,
      description, reference_info, created_by
    )
    VALUES (
      p_business_id, p_supplier_id, 'payment_made', v_supply_id, v_payment_id,
      0, p_amount_paid_paise, v_closing_balance, NULLIF(TRIM(p_lot_number), ''),
      'Payment made (' || UPPER(p_payment_method) || ') for ' || v_supply_number,
      v_pay_number, p_user_id
    );
  END IF;

  -- Optional inventory addition (OFF by default)
  IF COALESCE(p_add_to_inventory, FALSE) AND p_product_id IS NOT NULL AND COALESCE(p_weight_milli, 0) > 0 THEN
    SELECT * INTO v_product
    FROM public.products
    WHERE id = p_product_id AND business_id = p_business_id
    FOR UPDATE;
    IF FOUND THEN
      v_prev_milli := COALESCE(v_product.current_stock_milli, 0);
      v_new_milli := v_prev_milli + p_weight_milli;
      v_new_int := ROUND(v_new_milli::NUMERIC / 1000.0)::INTEGER;

      UPDATE public.products
      SET
        current_stock_milli = v_new_milli,
        current_stock = v_new_int,
        stock_unit = 'kg',
        stock_reconciled = TRUE,
        updated_at = NOW()
      WHERE id = v_product.id;

      INSERT INTO public.inventory_movements (
        business_id, product_id, movement_type,
        quantity_delta, previous_stock, updated_stock,
        quantity_milli, previous_stock_milli, updated_stock_milli,
        bag_count, unit_snapshot, reason, created_by
      )
      VALUES (
        p_business_id, v_product.id, 'stock_received',
        v_new_int - v_product.current_stock, v_product.current_stock, v_new_int,
        p_weight_milli, v_prev_milli, v_new_milli,
        NULLIF(p_sack_quantity, 0), 'kg',
        'Supplier supply ' || v_supply_number || CASE WHEN NULLIF(TRIM(p_lot_number), '') IS NOT NULL THEN ' (Lot ' || TRIM(p_lot_number) || ')' ELSE '' END,
        p_user_id
      );
    END IF;
  END IF;

  UPDATE public.suppliers
  SET current_balance_paise = v_closing_balance, updated_at = NOW()
  WHERE id = p_supplier_id;

  v_existing := jsonb_build_object(
    'supply_id', v_supply_id,
    'supply_number', v_supply_number,
    'payment_id', v_payment_id,
    'payment_number', v_pay_number,
    'previous_balance_paise', v_prev_balance,
    'purchase_amount_paise', p_purchase_amount_paise,
    'amount_paid_paise', p_amount_paid_paise,
    'closing_balance_paise', v_closing_balance
  );

  UPDATE public.idempotency_keys
  SET resource_id = v_supply_id, response_payload = v_existing
  WHERE business_id = p_business_id AND idempotency_key = p_idempotency_key;

  RETURN v_existing;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_supplier_payment_tx(
  p_business_id UUID,
  p_user_id UUID,
  p_supplier_id UUID,
  p_idempotency_key TEXT,
  p_payment_date DATE,
  p_amount_paise BIGINT,
  p_payment_method TEXT,
  p_reference_number TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing JSONB;
  v_supplier RECORD;
  v_prev_balance BIGINT;
  v_closing_balance BIGINT;
  v_pay_seq INTEGER;
  v_pay_number TEXT;
  v_payment_id UUID;
BEGIN
  PERFORM public.assert_business_write_access(p_business_id, p_user_id);

  IF p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  SELECT response_payload INTO v_existing
  FROM public.idempotency_keys
  WHERE business_id = p_business_id AND idempotency_key = p_idempotency_key;
  IF v_existing IS NOT NULL THEN RETURN v_existing; END IF;

  INSERT INTO public.idempotency_keys (business_id, idempotency_key, operation)
  VALUES (p_business_id, p_idempotency_key, 'record_supplier_payment');

  SELECT * INTO v_supplier
  FROM public.suppliers
  WHERE id = p_supplier_id AND business_id = p_business_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Supplier not found'; END IF;

  SELECT COALESCE(SUM(debit_paise - credit_paise), 0) INTO v_prev_balance
  FROM public.supplier_ledger
  WHERE supplier_id = p_supplier_id AND business_id = p_business_id;

  v_closing_balance := v_prev_balance - p_amount_paise;

  SELECT COALESCE(COUNT(*), 0) + 1 INTO v_pay_seq
  FROM public.supplier_payments WHERE business_id = p_business_id;
  v_pay_number := 'SPAY-' || LPAD(v_pay_seq::TEXT, 6, '0');
  WHILE EXISTS (SELECT 1 FROM public.supplier_payments WHERE business_id = p_business_id AND payment_number = v_pay_number) LOOP
    v_pay_seq := v_pay_seq + 1;
    v_pay_number := 'SPAY-' || LPAD(v_pay_seq::TEXT, 6, '0');
  END LOOP;

  INSERT INTO public.supplier_payments (
    business_id, supplier_id, payment_number, payment_date,
    amount_paise, payment_method, reference_number, notes,
    previous_balance_paise, closing_balance_paise, created_by
  )
  VALUES (
    p_business_id, p_supplier_id, v_pay_number,
    COALESCE(p_payment_date, (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE),
    p_amount_paise, p_payment_method, NULLIF(TRIM(p_reference_number), ''), NULLIF(TRIM(p_notes), ''),
    v_prev_balance, v_closing_balance, p_user_id
  )
  RETURNING id INTO v_payment_id;

  INSERT INTO public.supplier_ledger (
    business_id, supplier_id, transaction_type, payment_id,
    debit_paise, credit_paise, balance_after_paise,
    description, reference_info, created_by
  )
  VALUES (
    p_business_id, p_supplier_id, 'payment_made', v_payment_id,
    0, p_amount_paise, v_closing_balance,
    'Payment made (' || UPPER(p_payment_method) || ')' || COALESCE(' · ' || NULLIF(TRIM(p_notes), ''), ''),
    v_pay_number, p_user_id
  );

  UPDATE public.suppliers
  SET current_balance_paise = v_closing_balance, updated_at = NOW()
  WHERE id = p_supplier_id;

  v_existing := jsonb_build_object(
    'payment_id', v_payment_id,
    'payment_number', v_pay_number,
    'previous_balance_paise', v_prev_balance,
    'amount_paise', p_amount_paise,
    'closing_balance_paise', v_closing_balance
  );

  UPDATE public.idempotency_keys
  SET resource_id = v_payment_id, response_payload = v_existing
  WHERE business_id = p_business_id AND idempotency_key = p_idempotency_key;

  RETURN v_existing;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_supplier_with_opening_balance_tx(
  UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BIGINT, DATE
) TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.record_supplier_supply_tx(
  UUID, UUID, UUID, TEXT, DATE, TEXT, BIGINT, BIGINT, TEXT, INTEGER, BIGINT, BIGINT, BOOLEAN, UUID, TEXT
) TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.record_supplier_payment_tx(
  UUID, UUID, UUID, TEXT, DATE, BIGINT, TEXT, TEXT, TEXT
) TO authenticated, service_role;
