# ARS Garden Billing — Function Billing Fix & Customer/Supplier Account Implementation Report

**Date:** 30 December 2026  
**Client:** ARS GARDEN VEGETABLES (Abishek — Shop No. A-104, Koyambedu, Chennai)  
**Migration Added:** [`supabase/migrations/0011_function_stock_fix_and_suppliers.sql`](supabase/migrations/0011_function_stock_fix_and_suppliers.sql)  

---

## 1. Root Cause of the Function Billing Error
**Actual Error:**
```text
new row for relation "products" violates check constraint "products_current_stock_check"
```
**Root Cause:**
1. `public.products.current_stock` enforces `CHECK (current_stock >= 0)`.
2. When `create_invoice_tx` was updated in migrations `0008`–`0010`, the pre-update stock sufficiency check was removed.
3. Any Function Order item with `track_inventory = TRUE` and insufficient stock (`current_stock < qty`) triggered `UPDATE public.products SET current_stock = current_stock - v_qty_int` and crashed with the raw PostgreSQL constraint error.

**Exact Fix Applied (keeps `products_current_stock_check` 100% intact):**
- Updated `create_invoice_tx` inside [`0011_function_stock_fix_and_suppliers.sql`](supabase/migrations/0011_function_stock_fix_and_suppliers.sql) (same 16-arg signature — **zero overload**):
  - **Pre-aggregates** requested quantities per `product_id` across all lines in `p_items`.
  - **Untracked products** (`track_inventory = FALSE` or `stock_tracking_enabled = FALSE`): never validated, never deducted, no inventory movement created.
  - **Tracked products:** validates `available >= requested` atomically under `FOR UPDATE`; raises structured `INSUFFICIENT_STOCK|<name>|<available>|<requested>|<unit>` which rolls back cleanly (zero invoice, payment, ledger, stock change, or skipped bill number).
- Updated [`src/app/api/invoices/route.ts`](src/app/api/invoices/route.ts) to translate both `INSUFFICIENT_STOCK|...` and legacy `products_current_stock_check` errors into a clear, human-readable message naming the product, available stock, and required quantity (never exposing raw SQL errors).

---

## 2. Khatabook-Inspired Customers & Suppliers Architecture
- **Navigation:** Renamed `Customers` → **`Customers & Suppliers`**.
- **Unified Account Hub ([`CustomersClient.tsx`](src/components/customers/CustomersClient.tsx), [`customers/page.tsx`](src/app/(dashboard)/customers/page.tsx)):**
  - Two summary cards: **`Money to Receive`** (green — positive customer receivables + advances line) and **`Money to Pay`** (red — positive supplier payables + advances line).
  - Prominent **Customers** and **Suppliers** tabs, search, **All / Outstanding / Settled** filter, **Highest Outstanding / Latest Activity / Alphabetical** sort.
- **Upgraded Customer Account Book ([`CustomerProfileClient.tsx`](src/components/customers/CustomerProfileClient.tsx)):**
  - Direct actions: **Receive Payment**, **Add Manual Entry** (controlled debit/credit with mandatory reason via `adjust_customer_balance_tx`), **Onion Bill**, **Function Bill**, **WhatsApp Reminder** (direct `wa.me`), **Statement PDF**, **CSV**, **Edit**.
  - Date range selector (**All Time / This Month / Last Month**) computing opening balance, charged, received, and closing balance.
  - Clicking an invoice ledger row opens `/invoices/[id]`.
- **New Supplier Account Book ([`SupplierProfileClient.tsx`](src/components/suppliers/SupplierProfileClient.tsx), [`suppliers/[id]/page.tsx`](src/app/(dashboard)/suppliers/[id]/page.tsx)):**
  - Additive tables with RLS & business isolation: `suppliers`, `supplier_supplies`, `supplier_payments`, `supplier_ledger`.
  - Atomic RPCs: `create_supplier_with_opening_balance_tx`, `record_supplier_supply_tx`, `record_supplier_payment_tx`.
  - Supports **multiple lots per supplier**, financial-only supply entries (sacks/weight/rate optional), **optional `Add this purchase to Onion inventory (kg)`** (OFF by default), advance payments, direct WhatsApp statement link, and CSV export.
- **Backup Export:** Updated [`src/app/api/export/route.ts`](src/app/api/export/route.ts) to **`backupVersion: '2.5'` / `schemaVersion: '0011'`** including all 4 supplier tables (gracefully returning `[]` if `0011` is not yet applied).

---

## 3. Automated Verification Evidence

| Check | Command | Result |
|---|---|---|
| TypeScript strict check | `.\node_modules\.bin\tsc.cmd --noEmit` | **PASS** (0 errors) |
| ESLint | `.\node_modules\.bin\eslint.cmd src tests` | **PASS** (0 errors, **0 warnings**) |
| Vitest suite (12 files, 72 tests) | `.\node_modules\.bin\vitest.cmd run` | **PASS** (72/72 passed) |
| Next.js production build | `.\node_modules\.bin\next.cmd build` | **PASS** (34/34 routes compiled) |

---

## 4. Safe Deployment Steps (Manual Actions Remaining)
1. **Take a Supabase backup** (or click Settings → Export Backup JSON).
2. **Run [`supabase/migrations/0011_function_stock_fix_and_suppliers.sql`](supabase/migrations/0011_function_stock_fix_and_suppliers.sql)** in your Supabase **SQL Editor**.
3. **Commit & push to `origin/master`** (Vercel auto-deploys from `gurubaskar2006-oss/ARS-billing`!).
4. **Live smoke test:**
   - Test saving the reported `₹1,128` Function Bill (both untracked & tracked items).
   - Add one test customer & one test supplier, verify `Money to Receive` / `Money to Pay`, multi-lot supply, standalone payment, and direct WhatsApp reminders.
   - Verify the installed Windows PWA picks up the update via the non-disruptive bottom banner without needing reinstallation.
