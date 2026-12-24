-- TradeFlow Atomic PostgreSQL Transactional Functions
-- All authoritative financial calculations, sequential numbering, locking,
-- idempotency checks, ledger appends, and inventory updates run inside a single transaction.

-- Helper: Verify user belongs to business and has write role
CREATE OR REPLACE FUNCTION public.assert_business_write_access(p_business_id UUID, p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.business_members
    WHERE business_id = p_business_id
      AND user_id = p_user_id
      AND is_active = TRUE
      AND role IN ('owner', 'manager', 'clerk')
  ) THEN
    RAISE EXCEPTION 'Unauthorized: user does not have write access to business %', p_business_id;
  END IF;
END;
$$;

-- 1. Create Customer with Optional Opening Balance Ledger Entry
CREATE OR REPLACE FUNCTION public.create_customer_with_opening_balance_tx(
  p_business_id UUID,
  p_user_id UUID,
  p_name TEXT,
  p_shop_name TEXT,
  p_mobile TEXT,
  p_whatsapp_number TEXT,
  p_address TEXT,
  p_notes TEXT,
  p_opening_balance_paise BIGINT DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_customer_id UUID;
  v_customer_code TEXT;
  v_count INTEGER;
BEGIN
  PERFORM public.assert_business_write_access(p_business_id, p_user_id);

  SELECT COUNT(*) + 1 INTO v_count FROM public.customers WHERE business_id = p_business_id;
  v_customer_code := 'CUST-' || LPAD(v_count::TEXT, 4, '0');

  INSERT INTO public.customers (
    business_id, customer_code, name, shop_name, mobile, whatsapp_number,
    address, notes, current_balance_paise, created_by
  )
  VALUES (
    p_business_id, v_customer_code, TRIM(p_name), NULLIF(TRIM(p_shop_name), ''),
    p_mobile, p_whatsapp_number, NULLIF(TRIM(p_address), ''), NULLIF(TRIM(p_notes), ''),
    p_opening_balance_paise, p_user_id
  )
  RETURNING id INTO v_customer_id;

  IF p_opening_balance_paise <> 0 THEN
    INSERT INTO public.customer_ledger (
      business_id, customer_id, transaction_type,
      debit_paise, credit_paise, balance_after_paise,
      description, reference_info, created_by
    )
    VALUES (
      p_business_id, v_customer_id, 'opening_balance',
      CASE WHEN p_opening_balance_paise > 0 THEN p_opening_balance_paise ELSE 0 END,
      CASE WHEN p_opening_balance_paise < 0 THEN ABS(p_opening_balance_paise) ELSE 0 END,
      p_opening_balance_paise,
      'Confirmed opening balance',
      v_customer_code,
      p_user_id
    );
  END IF;

  INSERT INTO public.audit_logs (business_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_business_id, p_user_id, 'customer.created', 'customer', v_customer_id,
    jsonb_build_object('customer_code', v_customer_code, 'opening_balance_paise', p_opening_balance_paise)
  );

  RETURN jsonb_build_object('id', v_customer_id, 'customer_code', v_customer_code);
END;
$$;

-- 2. Atomic Invoice Creation Transaction
CREATE OR REPLACE FUNCTION public.create_invoice_tx(
  p_business_id UUID,
  p_user_id UUID,
  p_customer_id UUID,
  p_idempotency_key TEXT,
  p_items JSONB, -- [{ product_id, quantity, unit_price_paise, save_preferred_price }]
  p_amount_received_paise BIGINT DEFAULT 0,
  p_payment_method TEXT DEFAULT NULL,
  p_discount_paise BIGINT DEFAULT 0,
  p_notes TEXT DEFAULT NULL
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
  v_qty INTEGER;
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

  -- Lock settings row for sequential invoice/receipt numbering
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

  -- Validate and sum line items
  IF jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Invoice must contain at least one item';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::INTEGER;
    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Item quantity must be greater than zero';
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item->>'product_id')::UUID AND business_id = p_business_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product not found';
    END IF;

    IF v_product.track_inventory AND v_settings.stock_tracking_enabled AND v_product.current_stock < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for % (available: %, requested: %)',
        v_product.name, v_product.current_stock, v_qty;
    END IF;

    v_unit_price := COALESCE((v_item->>'unit_price_paise')::BIGINT, v_product.current_price_paise);
    IF v_unit_price < 0 THEN
      RAISE EXCEPTION 'Unit price cannot be negative';
    END IF;

    v_subtotal := v_subtotal + (v_qty * v_unit_price);
  END LOOP;

  IF v_settings.tax_enabled AND v_settings.default_tax_rate_bps > 0 THEN
    v_tax_paise := ((v_subtotal - p_discount_paise) * v_settings.default_tax_rate_bps) / 10000;
    IF v_tax_paise < 0 THEN v_tax_paise := 0; END IF;
  END IF;

  v_invoice_total := GREATEST(0, v_subtotal + v_tax_paise - p_discount_paise);
  v_total_payable := v_prev_balance + v_invoice_total;
  v_closing_balance := v_total_payable - p_amount_received_paise;

  v_invoice_number := v_settings.invoice_prefix || '-' || v_year || '-' || LPAD(v_settings.next_invoice_seq::TEXT, 4, '0');

  INSERT INTO public.invoices (
    business_id, customer_id, invoice_number, status,
    subtotal_paise, tax_paise, discount_paise, invoice_total_paise,
    previous_balance_paise, total_payable_paise, amount_received_paise, closing_balance_paise,
    payment_method, notes, created_by
  )
  VALUES (
    p_business_id, p_customer_id, v_invoice_number, 'posted',
    v_subtotal, v_tax_paise, p_discount_paise, v_invoice_total,
    v_prev_balance, v_total_payable, p_amount_received_paise, v_closing_balance,
    CASE WHEN p_amount_received_paise > 0 THEN p_payment_method ELSE NULL END,
    NULLIF(TRIM(p_notes), ''), p_user_id
  )
  RETURNING id INTO v_invoice_id;

  -- Insert items, update inventory, optionally save preferred price
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::INTEGER;
    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item->>'product_id')::UUID AND business_id = p_business_id;

    v_unit_price := COALESCE((v_item->>'unit_price_paise')::BIGINT, v_product.current_price_paise);
    v_line_total := v_qty * v_unit_price;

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
      business_id, invoice_id, product_id, product_name, unit,
      quantity, standard_price_paise, unit_price_paise, line_total_paise, price_source
    )
    VALUES (
      p_business_id, v_invoice_id, v_product.id, v_product.name, v_product.unit,
      v_qty, v_product.current_price_paise, v_unit_price, v_line_total, v_price_source
    );

    IF COALESCE((v_item->>'save_preferred_price')::BOOLEAN, FALSE) THEN
      INSERT INTO public.customer_product_prices (business_id, customer_id, product_id, preferred_price_paise, updated_by)
      VALUES (p_business_id, p_customer_id, v_product.id, v_unit_price, p_user_id)
      ON CONFLICT (business_id, customer_id, product_id)
      DO UPDATE SET preferred_price_paise = EXCLUDED.preferred_price_paise, updated_by = p_user_id, updated_at = NOW();
    END IF;

    IF v_product.track_inventory AND v_settings.stock_tracking_enabled THEN
      UPDATE public.products
      SET current_stock = current_stock - v_qty, updated_at = NOW()
      WHERE id = v_product.id;

      INSERT INTO public.inventory_movements (
        business_id, product_id, movement_type, quantity_delta,
        previous_stock, updated_stock, invoice_id, reason, created_by
      )
      VALUES (
        p_business_id, v_product.id, 'sale', -v_qty,
        v_product.current_stock, v_product.current_stock - v_qty, v_invoice_id,
        'Sale via ' || v_invoice_number, p_user_id
      );
    END IF;
  END LOOP;

  -- Ledger entry 1: Invoice debit (current purchase only)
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
      'Invoice ' || v_invoice_number, v_invoice_number, p_user_id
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

  -- Update customer cached balance projection
  UPDATE public.customers
  SET current_balance_paise = v_closing_balance, updated_at = NOW()
  WHERE id = p_customer_id;

  -- Increment counters
  UPDATE public.business_settings
  SET
    next_invoice_seq = next_invoice_seq + 1,
    next_receipt_seq = CASE WHEN p_amount_received_paise > 0 THEN next_receipt_seq + 1 ELSE next_receipt_seq END,
    updated_at = NOW()
  WHERE business_id = p_business_id;

  INSERT INTO public.audit_logs (business_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_business_id, p_user_id, 'invoice.created', 'invoice', v_invoice_id,
    jsonb_build_object(
      'invoice_number', v_invoice_number,
      'invoice_total_paise', v_invoice_total,
      'amount_received_paise', p_amount_received_paise,
      'closing_balance_paise', v_closing_balance
    )
  );

  v_existing := jsonb_build_object(
    'invoice_id', v_invoice_id,
    'invoice_number', v_invoice_number,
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

-- 3. Atomic Separate Payment Collection
CREATE OR REPLACE FUNCTION public.record_payment_tx(
  p_business_id UUID,
  p_user_id UUID,
  p_customer_id UUID,
  p_idempotency_key TEXT,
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
  v_settings RECORD;
  v_customer RECORD;
  v_prev_balance BIGINT;
  v_closing_balance BIGINT;
  v_payment_id UUID;
  v_receipt_number TEXT;
  v_year TEXT := TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY');
BEGIN
  PERFORM public.assert_business_write_access(p_business_id, p_user_id);

  IF p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be positive';
  END IF;

  SELECT response_payload INTO v_existing
  FROM public.idempotency_keys
  WHERE business_id = p_business_id AND idempotency_key = p_idempotency_key;

  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  INSERT INTO public.idempotency_keys (business_id, idempotency_key, operation)
  VALUES (p_business_id, p_idempotency_key, 'record_payment');

  SELECT * INTO v_settings FROM public.business_settings WHERE business_id = p_business_id FOR UPDATE;
  SELECT * INTO v_customer FROM public.customers WHERE id = p_customer_id AND business_id = p_business_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  SELECT COALESCE(SUM(debit_paise - credit_paise), 0) INTO v_prev_balance
  FROM public.customer_ledger
  WHERE customer_id = p_customer_id AND business_id = p_business_id;

  v_closing_balance := v_prev_balance - p_amount_paise;
  v_receipt_number := v_settings.receipt_prefix || '-' || v_year || '-' || LPAD(v_settings.next_receipt_seq::TEXT, 4, '0');

  INSERT INTO public.payments (
    business_id, customer_id, receipt_number, amount_paise, payment_method,
    reference_number, notes, previous_balance_paise, closing_balance_paise, created_by
  )
  VALUES (
    p_business_id, p_customer_id, v_receipt_number, p_amount_paise, p_payment_method,
    NULLIF(TRIM(p_reference_number), ''), NULLIF(TRIM(p_notes), ''),
    v_prev_balance, v_closing_balance, p_user_id
  )
  RETURNING id INTO v_payment_id;

  INSERT INTO public.customer_ledger (
    business_id, customer_id, transaction_type, payment_id,
    debit_paise, credit_paise, balance_after_paise,
    description, reference_info, created_by
  )
  VALUES (
    p_business_id, p_customer_id, 'payment_credit', v_payment_id,
    0, p_amount_paise, v_closing_balance,
    'Separate payment (' || UPPER(p_payment_method) || ')',
    COALESCE(NULLIF(TRIM(p_reference_number), ''), v_receipt_number),
    p_user_id
  );

  UPDATE public.customers
  SET current_balance_paise = v_closing_balance, updated_at = NOW()
  WHERE id = p_customer_id;

  UPDATE public.business_settings
  SET next_receipt_seq = next_receipt_seq + 1, updated_at = NOW()
  WHERE business_id = p_business_id;

  INSERT INTO public.audit_logs (business_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_business_id, p_user_id, 'payment.recorded', 'payment', v_payment_id,
    jsonb_build_object('receipt_number', v_receipt_number, 'amount_paise', p_amount_paise, 'closing_balance_paise', v_closing_balance)
  );

  v_existing := jsonb_build_object(
    'payment_id', v_payment_id,
    'receipt_number', v_receipt_number,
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

-- 4. Atomic Invoice Cancellation (Financial + Inventory Reversal)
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
  v_item RECORD;
  v_product RECORD;
  v_settings RECORD;
  v_live_balance BIGINT;
  v_new_balance BIGINT;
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

  SELECT * INTO v_settings FROM public.business_settings WHERE business_id = p_business_id;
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

  -- Restore inventory for items that had stock deducted
  FOR v_item IN SELECT * FROM public.invoice_items WHERE invoice_id = v_invoice.id
  LOOP
    SELECT * INTO v_product FROM public.products WHERE id = v_item.product_id FOR UPDATE;
    IF v_product.track_inventory AND v_settings.stock_tracking_enabled THEN
      UPDATE public.products
      SET current_stock = current_stock + v_item.quantity, updated_at = NOW()
      WHERE id = v_product.id;

      INSERT INTO public.inventory_movements (
        business_id, product_id, movement_type, quantity_delta,
        previous_stock, updated_stock, invoice_id, reason, created_by
      )
      VALUES (
        p_business_id, v_product.id, 'sale_reversal', v_item.quantity,
        v_product.current_stock, v_product.current_stock + v_item.quantity,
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

-- 5. Atomic Product Price Update + History
CREATE OR REPLACE FUNCTION public.update_product_prices_tx(
  p_business_id UUID,
  p_user_id UUID,
  p_updates JSONB, -- [{ product_id, new_price_paise, reason }]
  p_default_reason TEXT DEFAULT 'Daily price update'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_upd JSONB;
  v_product RECORD;
  v_new_price BIGINT;
  v_updated_count INTEGER := 0;
BEGIN
  PERFORM public.assert_business_write_access(p_business_id, p_user_id);

  FOR v_upd IN SELECT * FROM jsonb_array_elements(p_updates)
  LOOP
    v_new_price := (v_upd->>'new_price_paise')::BIGINT;
    IF v_new_price < 0 THEN
      RAISE EXCEPTION 'Price cannot be negative';
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_upd->>'product_id')::UUID AND business_id = p_business_id
    FOR UPDATE;

    IF FOUND AND v_product.current_price_paise <> v_new_price THEN
      UPDATE public.products
      SET current_price_paise = v_new_price, updated_at = NOW()
      WHERE id = v_product.id;

      INSERT INTO public.product_price_history (
        business_id, product_id, previous_price_paise, new_price_paise, reason, changed_by
      )
      VALUES (
        p_business_id, v_product.id, v_product.current_price_paise, v_new_price,
        COALESCE(NULLIF(TRIM(v_upd->>'reason'), ''), p_default_reason), p_user_id
      );

      v_updated_count := v_updated_count + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('updated_count', v_updated_count);
END;
$$;

-- 6. Atomic Inventory Movement
CREATE OR REPLACE FUNCTION public.adjust_inventory_tx(
  p_business_id UUID,
  p_user_id UUID,
  p_product_id UUID,
  p_movement_type TEXT,
  p_quantity_delta INTEGER,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_product RECORD;
  v_new_stock INTEGER;
BEGIN
  PERFORM public.assert_business_write_access(p_business_id, p_user_id);

  SELECT * INTO v_product
  FROM public.products
  WHERE id = p_product_id AND business_id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  v_new_stock := v_product.current_stock + p_quantity_delta;
  IF v_new_stock < 0 THEN
    RAISE EXCEPTION 'Stock cannot become negative (current: %, delta: %)', v_product.current_stock, p_quantity_delta;
  END IF;

  UPDATE public.products
  SET current_stock = v_new_stock, updated_at = NOW()
  WHERE id = v_product.id;

  INSERT INTO public.inventory_movements (
    business_id, product_id, movement_type, quantity_delta,
    previous_stock, updated_stock, reason, created_by
  )
  VALUES (
    p_business_id, v_product.id, p_movement_type, p_quantity_delta,
    v_product.current_stock, v_new_stock, NULLIF(TRIM(p_reason), ''), p_user_id
  );

  RETURN jsonb_build_object('product_id', v_product.id, 'previous_stock', v_product.current_stock, 'updated_stock', v_new_stock);
END;
$$;
