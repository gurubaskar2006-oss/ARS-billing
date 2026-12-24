# DATABASE_BACKUP_RESTORE_GUIDE.md

**Product:** TradeFlow Wholesale Billing Software (6th Civilians Corporation)

---

## 1. What Is Included in a Complete Backup (v2.0)

Endpoint: **`GET /api/export`** (Owner / Manager only)

Includes every business-owned record required for full financial recovery:
- `business` (profile, name, address, phone, WhatsApp)
- `settings` (prefixes `ON`, `FN`, `INV`, `PAY`, sequences, tax & stock flags)
- `customers`
- `products`
- `invoices` (including historical bilingual + shop identity snapshots)
- `invoice_items`
- `payments`
- `customer_ledger` (append-only financial ledger)
- `inventory_movements`
- `product_price_history`
- `customer_product_prices`
- `idempotency_keys`

### Security Guarantee
- Exported JSON **never** contains `SUPABASE_SERVICE_ROLE_KEY`, database passwords, session cookies, or WhatsApp access tokens.
- Every v2.0 backup includes:
  - `backupVersion`: `"2.0"`
  - `schemaVersion`: `"0006"`
  - `exportedAt`: ISO-8601 timestamp
  - `businessId`: UUID ownership tag
  - `counts`: Exact per-table row counts
  - `integrity`: `{ algorithm: "sha256", checksum: "<hex>" }`

---

## 2. How to Create a Backup

### Option A — In the App (Recommended)
1. Go to **Settings → Complete Backup & Safe Recovery**.
2. Click **Download Full Backup (JSON)**.
3. A copy downloads immediately **and** (if **Bill Storage** folder is configured) saves under `TradeFlow Records/YYYY/MM-Month/Database Backups/`.

### Option B — Full PostgreSQL Dump (Admin / Disaster Recovery)
Use Supabase Dashboard → **Database → Backups** (or `pg_dump` with your database connection string) before running major schema migrations.

---

## 3. Safe Non-Destructive Restoration Workflow

Endpoint: **`POST /api/backup/restore`** (**Owner role only**)

1. Open **Settings → Complete Backup & Safe Recovery**.
2. Click **Select Backup to Validate / Restore** and choose the `.json` backup file.
3. The server automatically runs a **Dry-Run (`dryRun: true`)** that checks:
   - Zod schema validity
   - `businessId` ownership match (rejects backups from other businesses with `403`)
   - SHA-256 checksum integrity (rejects tampered or corrupted files with `400`)
   - Exact row counts per table
4. Review the preview counts and green **Checksum Valid** badge.
5. Tick the confirmation checkbox and click **Restore Missing Records**.
6. Restoration runs in foreign-key dependency order using `upsert(..., { ignoreDuplicates: true })`:
   - `customers` → `products` → `customer_product_prices` → `product_price_history` → `invoices` → `invoice_items` → `payments` → `customer_ledger` → `inventory_movements` → `idempotency_keys`
   - **No existing financial rows are ever silently deleted or overwritten.**

---

## 4. Database Migrations Inventory

Apply in strict numerical order inside Supabase SQL Editor (all additive & backward-compatible):
1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_rpc_functions.sql`
3. `supabase/migrations/0003_storage_and_rls.sql`
4. `supabase/migrations/0004_grants.sql`
5. `supabase/migrations/0005_bilingual_and_function_orders.sql` *(adds `ON-`/`FN-` numbering, bilingual columns, drops obsolete 9-arg `create_invoice_tx` overload)*
6. `supabase/migrations/0006_historical_snapshots.sql` *(adds shop identity & template version snapshots to `invoices`)*

### Quick Overload Verification Query
Run in Supabase SQL Editor to verify there is only **one** `create_invoice_tx` function:
```sql
SELECT proname, pg_get_function_identity_arguments(oid) AS args
FROM pg_proc
WHERE proname = 'create_invoice_tx' AND pronamespace = 'public'::regnamespace;
```
Expected: **1 row** with 15 parameters ending in `p_delivery_location date/text`.
