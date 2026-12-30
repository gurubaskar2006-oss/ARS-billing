// Core domain & database types for TradeFlow (6th Civilians Corporation)
// All monetary values are integer paise (1 INR = 100 paise)

export type BusinessRole = 'owner' | 'manager' | 'clerk' | 'viewer';
export type InvoiceStatus = 'draft' | 'posted' | 'cancelled';
export type PaymentMethod = 'cash' | 'upi' | 'bank_transfer' | 'other';
export type PriceSource = 'standard' | 'preferred' | 'negotiated';
export type AppearancePreference = 'light' | 'dark' | 'system';
export type BillType = 'onion' | 'function';
export type BillLayout = 'compact' | 'full_catalogue';
export type ProductCategory =
  | 'onions'
  | 'vegetables'
  | 'leafy_vegetables'
  | 'chinese_exotic'
  | 'fruits'
  | 'other';
export type BillingModule = 'onion' | 'function' | 'both';
export type FunctionEventType =
  | 'marriage'
  | 'reception'
  | 'catering'
  | 'birthday'
  | 'religious'
  | 'corporate'
  | 'other';

export type LedgerTransactionType =
  | 'opening_balance'
  | 'invoice_debit'
  | 'payment_credit'
  | 'credit_note'
  | 'debit_adjustment'
  | 'refund'
  | 'invoice_reversal'
  | 'authorized_correction';

export type InventoryMovementType =
  | 'opening_stock'
  | 'stock_received'
  | 'sale'
  | 'sale_reversal'
  | 'damaged_stock'
  | 'spoiled_stock'
  | 'manual_adjustment'
  | 'reconciliation';

export interface Business {
  id: string;
  name: string;
  owner_name: string;
  contact_number: string;
  whatsapp_number: string;
  email: string | null;
  address: string;
  logo_path: string | null;
  is_demo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface BusinessSettings {
  business_id: string;
  invoice_prefix: string;
  receipt_prefix: string;
  next_invoice_seq: number;
  next_receipt_seq: number;
  onion_invoice_prefix?: string;
  function_invoice_prefix?: string;
  next_onion_seq?: number;
  next_function_seq?: number;
  default_bill_layout?: BillLayout;
  shop_number?: string | null;
  business_description?: string | null;
  secondary_contact?: string | null;
  gpay_number?: string | null;
  currency_code: string;
  currency_symbol: string;
  timezone: string;
  gstin: string | null;
  tax_enabled: boolean;
  default_tax_rate_bps: number;
  invoice_footer: string | null;
  show_powered_by: boolean;
  stock_tracking_enabled: boolean;
  default_low_stock_threshold: number;
  appearance_preference: AppearancePreference;
  whatsapp_cloud_enabled: boolean;
  updated_at: string;
}

export interface Customer {
  id: string;
  business_id: string;
  customer_code: string;
  name: string;
  shop_name: string | null;
  mobile: string;
  whatsapp_number: string;
  address: string | null;
  notes: string | null;
  current_balance_paise: number;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  business_id: string;
  product_code: string;
  name: string;
  tamil_name?: string | null;
  category?: ProductCategory;
  aliases?: string[];
  tamil_verified?: boolean;
  billing_module?: BillingModule;
  description: string | null;
  unit: string;
  pricing_basis?: 'per_kg' | 'per_unit';
  current_price_paise: number;
  current_stock: number;
  current_stock_milli?: number | null;
  low_stock_threshold_milli?: number | null;
  stock_unit?: string;
  stock_reconciled?: boolean;
  stock_reconciled_at?: string | null;
  stock_reconciled_by?: string | null;
  track_inventory: boolean;
  low_stock_threshold: number;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProductPriceHistory {
  id: string;
  business_id: string;
  product_id: string;
  previous_price_paise: number;
  new_price_paise: number;
  reason: string | null;
  changed_by: string | null;
  changed_at: string;
}

export interface CustomerProductPrice {
  id: string;
  business_id: string;
  customer_id: string;
  product_id: string;
  preferred_price_paise: number;
  updated_at: string;
}

export interface Invoice {
  id: string;
  business_id: string;
  customer_id: string;
  invoice_number: string;
  bill_type?: BillType;
  status: InvoiceStatus;
  subtotal_paise: number;
  total_sacks?: number;
  weighing_charge_per_sack_paise?: number;
  total_weighing_charge_paise?: number;
  tax_paise: number;
  discount_paise: number;
  invoice_total_paise: number;
  previous_balance_paise: number;
  total_payable_paise: number;
  amount_received_paise: number;
  closing_balance_paise: number;
  payment_method: PaymentMethod | null;
  notes: string | null;
  event_type?: FunctionEventType | null;
  function_name?: string | null;
  function_date?: string | null;
  delivery_date?: string | null;
  delivery_location?: string | null;
  customer_name_snapshot?: string | null;
  customer_phone_snapshot?: string | null;
  business_name_snapshot?: string | null;
  business_address_snapshot?: string | null;
  business_phone_snapshot?: string | null;
  business_gstin_snapshot?: string | null;
  template_version?: string | null;
  cancellation_reason: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  issued_at: string;
  created_by: string | null;
  created_at: string;
}

export interface InvoiceItem {
  id: string;
  business_id: string;
  invoice_id: string;
  product_id: string;
  product_name: string;
  tamil_name?: string | null;
  unit: string;
  quantity: number;
  quantity_milli?: number | null;
  bag_count?: number | null;
  bag_weights_kg?: number[] | null;
  pricing_basis?: 'per_kg' | 'per_unit';
  standard_price_paise: number;
  unit_price_paise: number;
  line_total_paise: number;
  price_source: PriceSource;
  created_at: string;
}

export interface Payment {
  id: string;
  business_id: string;
  customer_id: string;
  invoice_id: string | null;
  receipt_number: string;
  amount_paise: number;
  payment_method: PaymentMethod;
  reference_number: string | null;
  notes: string | null;
  previous_balance_paise: number;
  closing_balance_paise: number;
  is_reversed: boolean;
  received_at: string;
  created_by: string | null;
  created_at: string;
}

export interface CustomerLedgerEntry {
  id: string;
  business_id: string;
  customer_id: string;
  transaction_type: LedgerTransactionType;
  invoice_id: string | null;
  payment_id: string | null;
  debit_paise: number;
  credit_paise: number;
  balance_after_paise: number;
  description: string;
  reference_info: string | null;
  created_by: string | null;
  created_at: string;
}

export interface InventoryMovement {
  id: string;
  business_id: string;
  product_id: string;
  movement_type: InventoryMovementType;
  quantity_delta: number;
  previous_stock: number;
  updated_stock: number;
  quantity_milli?: number | null;
  previous_stock_milli?: number | null;
  updated_stock_milli?: number | null;
  bag_count?: number | null;
  unit_snapshot?: string | null;
  invoice_id: string | null;
  reason: string | null;
  created_by: string | null;
  created_at: string;
}

export type SupplierLedgerTransactionType =
  | 'opening_balance'
  | 'supply_purchase'
  | 'payment_made'
  | 'supply_reversal'
  | 'payment_reversal'
  | 'debit_adjustment'
  | 'credit_adjustment';

export interface Supplier {
  id: string;
  business_id: string;
  supplier_code: string;
  name: string;
  business_name: string | null;
  mobile: string;
  whatsapp_number: string;
  address: string | null;
  notes: string | null;
  current_balance_paise: number;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupplierSupply {
  id: string;
  business_id: string;
  supplier_id: string;
  supply_number: string;
  supply_date: string;
  lot_number: string | null;
  purchase_amount_paise: number;
  amount_paid_paise: number;
  payment_method: PaymentMethod | null;
  sack_quantity: number | null;
  weight_milli: number | null;
  rate_per_kg_paise: number | null;
  add_to_inventory: boolean;
  product_id: string | null;
  notes: string | null;
  is_reversed: boolean;
  reversal_reason: string | null;
  reversed_at: string | null;
  created_by: string | null;
  created_at: string;
}

export interface SupplierPayment {
  id: string;
  business_id: string;
  supplier_id: string;
  supply_id: string | null;
  payment_number: string;
  payment_date: string;
  amount_paise: number;
  payment_method: PaymentMethod;
  reference_number: string | null;
  notes: string | null;
  previous_balance_paise: number;
  closing_balance_paise: number;
  is_reversed: boolean;
  created_by: string | null;
  created_at: string;
}

export interface SupplierLedgerEntry {
  id: string;
  business_id: string;
  supplier_id: string;
  transaction_type: SupplierLedgerTransactionType;
  supply_id: string | null;
  payment_id: string | null;
  debit_paise: number;
  credit_paise: number;
  balance_after_paise: number;
  lot_number: string | null;
  description: string;
  reference_info: string | null;
  created_by: string | null;
  created_at: string;
}
