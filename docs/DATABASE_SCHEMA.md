# TradeFlow — Database Schema

PostgreSQL (Supabase) relational schema with strict foreign keys, check constraints, integer paise monetary columns, tenant-aware `business_id`, and Row Level Security (RLS).

---

## 1. Core Tables

| Table | Purpose |
|---|---|
| `businesses` | Tenant entity (name, contact, WhatsApp, address, logo path, demo flag) |
| `profiles` | User profile linked to `auth.users(id)` |
| `business_members` | Maps users to businesses with `role` (`owner`, future `manager`, `clerk`, `viewer`) |
| `business_settings` | Invoice/receipt prefix, counters, currency, timezone, GSTIN/tax toggle, stock tracking & thresholds |
| `customers` | Customer master data, normalized `+91` mobile/WhatsApp, cached `current_balance_paise` projection |
| `products` | Sack categories (`Small`, `Medium`, `Large Onion Sack`, extensible), `current_price_paise`, `current_stock`, `track_inventory`, `low_stock_threshold` |
| `product_price_history` | Immutable audit log of every price update (`previous_price_paise`, `new_price_paise`, `changed_by`, `reason`) |
| `customer_product_prices` | Optional saved customer-specific preferred unit price |
| `invoices` | Immutable posted/cancelled invoices with `previous_balance_paise` and `closing_balance_paise` snapshots |
| `invoice_items` | Line items storing `quantity`, `standard_price_paise`, `unit_price_paise`, `line_total_paise`, `price_source` |
| `payments` | Standalone and invoice-linked payment records (`cash`, `upi`, `bank_transfer`, `other`) |
| `customer_ledger` | Append-only financial subledger (`opening_balance`, `invoice_debit`, `payment_credit`, `invoice_reversal`, `credit_note`, `debit_adjustment`, `refund`, `authorized_correction`) |
| `inventory_movements` | Immutable stock movement log (`opening_stock`, `stock_received`, `sale`, `sale_reversal`, `damaged_stock`, `spoiled_stock`, `manual_adjustment`) |
| `invoice_documents` | Metadata, version, and private storage path for generated invoice PDFs |
| `payment_documents` | Metadata and private storage path for generated payment receipt PDFs |
| `whatsapp_messages` | Delivery tracking for manual & Cloud API WhatsApp messages |
| `notification_outbox` | Durable outbox queue for Phase B WhatsApp Cloud API retries |
| `audit_logs` | Security and business audit trail |
| `idempotency_keys` | Prevents duplicate financial submissions under retries/double-clicks |

---

## 2. Atomic PostgreSQL Functions (RPCs)

- `create_invoice_tx(...)`: Locks customer & product rows, validates idempotency key, generates sequential invoice number (`INV-YYYY-XXXX`), computes authoritative totals & carry-forward balances, inserts `invoices`, `invoice_items`, optional `payments`, `customer_ledger` entries, `inventory_movements`, updates projections.
- `record_payment_tx(...)`: Locks customer row, validates idempotency key, generates sequential receipt number (`PAY-YYYY-XXXX`), inserts `payments` & `customer_ledger` credit, updates customer balance projection.
- `cancel_invoice_tx(...)`: Locks invoice & customer, ensures invoice is `posted`, marks `cancelled` with reason, appends reversal ledger entries & restores stock via `sale_reversal` movements.
- `update_product_prices_tx(...)`: Updates product standard prices and records `product_price_history` atomically.
