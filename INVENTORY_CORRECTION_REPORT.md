# ARS Garden Billing — Inventory Synchronization & Stock Management Correction Report

**Date:** 28 December 2026  
**Client Business:** ARS GARDEN VEGETABLES (Shop No. A-104, Periyar Vegetable Market, Koyambedu, Chennai – 600092)  
**Migration Added:** [`supabase/migrations/0008_inventory_weight_reconciliation.sql`](supabase/migrations/0008_inventory_weight_reconciliation.sql) (additive; zero RPC overloads)  

---

## 1. Root Causes Found During Audit
1. **Obsolete flat product list in Inventory UI:** `InventoryClient.tsx` showed all products (legacy sack SKUs, Garlic, and all 80 function-order vegetables) in one screen using integer `Quantity (Sacks)`.
2. **Integer-only stock balances:** `products.current_stock` and `adjust_inventory_tx` accepted only integers (`INTEGER`), preventing exact decimal weights such as `52.5 kg` or `168.5 kg`.
3. **Mandatory insufficient-stock billing block in `create_invoice_tx`:** Migration `0007` still blocked billing when `current_stock < qty` and clamped deductions with `LEAST(...)`, risking silent discrepancies or blocking urgent wholesale sales.
4. **Unsafe cancellation restoration in `cancel_invoice_tx`:** Restored `v_item.quantity` unconditionally instead of reversing the exact linked `inventory_movements` `'sale'` row (risking rounded decimals, unit mismatch, or restoring stock that was never deducted).
5. **No reconciliation gate:** Legacy sack balances had no `stock_reconciled` flag to prevent mixing sacks with kilograms.

---

## 2. Changes Implemented

### Database Migration (`0008_inventory_weight_reconciliation.sql`)
- Added `current_stock_milli BIGINT`, `low_stock_threshold_milli BIGINT`, `stock_unit TEXT DEFAULT 'unit'`, `stock_reconciled BOOLEAN DEFAULT FALSE`, `stock_reconciled_at TIMESTAMPTZ`, and `stock_reconciled_by UUID` to `public.products`.
- Added `quantity_milli BIGINT`, `previous_stock_milli BIGINT`, `updated_stock_milli BIGINT`, `bag_count INTEGER`, and `unit_snapshot TEXT` to `public.inventory_movements`, and expanded its CHECK constraint to allow `'reconciliation'`.
- Added atomic RPC **`adjust_inventory_weight_tx`** supporting:
  - One-time opening kg **reconciliation** (blocks duplicate reconciliation; never adds legacy sack counts on top of kg).
  - Decimal kg **incoming arrivals** (`+`), **damaged/spoiled stock** (`−`), and **exact physical balance corrections** (`mode = 'set_balance'`).
  - Blocks normal kg adjustments on unreconciled products until reconciled.
  - Preserves negative balances cleanly instead of silently clamping to zero.
- Updated **`create_invoice_tx`** (exact same 15-arg signature — **NO overload created**):
  - Deducts exact `v_qty_milli` only when `track_inventory = TRUE`, `stock_tracking_enabled = TRUE`, `stock_reconciled = TRUE`, and `pricing_basis = 'per_kg'`.
  - Never blocks billing on insufficient stock and never clamps negative stock to zero.
  - Preserves legacy `per_unit` deduction for tracked Function items.
- Updated **`cancel_invoice_tx`**:
  - Reverses ONLY the exact linked `'sale'` movement(s) for that invoice and product (exact `quantity_milli` or legacy `quantity_delta`).
  - Guards against duplicate reversals (`sale_reversal` existence check).

### Application Code
- [`src/lib/inventory/stock-math.ts`](src/lib/inventory/stock-math.ts) — Pure integer milli-kg helpers (`formatKgFromMilli`, `getOnionStockState`, `computeAvailableStockMilliFromMovements`, `computeTodaySoldMilli`, `getMovementTypeLabel`).
- [`src/types/database.ts`](src/types/database.ts) — Added `'reconciliation'` movement type and milli-kg / reconciliation fields.
- [`src/lib/validators/schemas.ts`](src/lib/validators/schemas.ts) — Extended `adjustInventorySchema` with `weightMilli`, `mode`, `bagCount`, `occurredAt`, and `'reconciliation'`.
- [`src/app/api/inventory/route.ts`](src/app/api/inventory/route.ts) — Uses `adjust_inventory_weight_tx`, joins `invoices(invoice_number)` and bilingual product metadata, and adds `PATCH` for per-variety kg low-stock threshold and tracking toggle.
- [`src/app/(dashboard)/inventory/page.tsx`](src/app/(dashboard)/inventory/page.tsx) — Queries up to 200 movements with linked invoice numbers and Tamil product names.
- [`src/components/inventory/InventoryClient.tsx`](src/components/inventory/InventoryClient.tsx) — Separated **Onion Stock (default — exact 3 canonical varieties)** and **Function Stock** (with search, category filter, and **Show Untracked Products** toggle). Includes KPI strip (Total Available Stock kg, Today's Sold Weight IST, Daily Rates Sync link), `Stock Reconciliation Required` banner, negative & low-stock alerts, decimal kg adjustment/reconciliation dialog, threshold editor, and filterable movement history (Product, Movement Type, Date).
- [`src/app/api/export/route.ts`](src/app/api/export/route.ts) — Bumped backup `backupVersion` to `'2.2'` and `schemaVersion` to `'0008'` (already exports full `*` columns from `products` and `inventory_movements`).
- [`tests/inventory-weight-sync.test.ts`](tests/inventory-weight-sync.test.ts) — Unit tests covering canonical filtering, decimal kg arithmetic, IST sold-weight netting, stock states, legacy rate flagging, and Zod validation.

---

## 3. Automated Verification Results

| Check | Command | Result |
|---|---|---|
| TypeScript strict check | `.\node_modules\.bin\tsc.cmd --noEmit` | **PASS** (0 errors) |
| ESLint | `.\node_modules\.bin\eslint.cmd src tests` | **PASS** (0 errors, 0 warnings) |
| Vitest suite (9 files, 50 tests) | `.\node_modules\.bin\vitest.cmd run` | **PASS** (50/50 passed; `delivery-sprint` re-run green after `.superRefine()`) |
| Next.js production build | `.\node_modules\.bin\next.cmd build` | **PASS** (33/33 routes compiled) |

---

## 4. One-Time Owner Stock Reconciliation Instructions
1. Apply [`supabase/migrations/0008_inventory_weight_reconciliation.sql`](supabase/migrations/0008_inventory_weight_reconciliation.sql) in Supabase **SQL Editor** (after `0007`).
2. Open **Inventory → Onion Stock**.
3. Each of the 3 varieties (**Small Onion**, **Medium Onion**, **Large Onion**) will display **`Stock Reconciliation Required`**.
4. Click **Reconcile Stock** on each variety and enter:
   - True physical weight currently inside the shop (in **kg**).
   - Optional bag count.
   - Reason (e.g. `Opening physical count verified`).
5. Click **Confirm Opening Stock**. Legacy sack counts will **NOT** be added on top of this balance, and duplicate reconciliation is blocked automatically.

---

## 5. Remaining Limitations & Unexecuted Live Checks
- **Live DB execution pending:** Migrations `0007` and `0008` have not yet been applied to the live Supabase project in this environment.
- **Interactive live-DB end-to-end checks pending:** Concurrent duplicate invoice idempotency test, live invoice sale → cancel stock restore round trip, and backup export/restore round trip against the live DB require applying `0008` first.
- **Negative stock policy:** Per requirements, billing is intentionally **not blocked** when stock is insufficient; negative balances are visibly flagged as discrepancies.
