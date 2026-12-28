# TradeFlow — Client Billing Correction Report (ARS GARDEN VEGETABLES)

**Date:** 26 December 2026  
**Client Business:** ARS GARDEN VEGETABLES (Shop No. A-104, Periyar Vegetable Market, Koyambedu, Chennai – 600092)  
**Owner:** Abishek  
**Primary Contact:** 9840788756 | **Secondary Contact:** 9884993328 | **G-Pay:** 9840788756  
**Description:** Onion & Potato Commission Agent  
**Scope:** Confirmed weight-based wholesale onion billing correction, 3-variety catalogue, daily `₹/kg` pricing, ARS Garden maroon bill redesign, additive DB migration `0007`, and verification.

---

## 1. Previous vs. Corrected Calculation Logic

| Aspect | Previous (Incorrect) | Corrected (Client-Confirmed) |
|---|---|---|
| Regular onion varieties | 5 items (`Small/Medium/Large Onion Sack`, `Big Onion`, `Small Onion`) | **Exactly 3 varieties:** `Small Onion` (சின்ன வெங்காயம்), `Medium Onion` (நடுத்தர வெங்காயம்), `Large Onion` (பெரிய வெங்காயம்) |
| Pricing basis | Fixed price per sack (`₹/sack`) | **Weight-based (`₹/kg`)** |
| Line amount formula | `Quantity (sacks) × Rate per sack` | **`Total Actual Weight (kg) × Selling Rate per kg`** (integer milli-kg × integer paise; **never** multiplied by bag count) |
| Multiple bags | Forced fixed sack sizes | **Combined weight (default)** e.g. `3 bags, 168 kg`, plus **optional expandable Individual Bag Weights** e.g. `45 + 55 + 68 = 168 kg` |
| Quick weight buttons | Not present | Optional convenience shortcuts: `45, 50, 55, 65, 68 kg` (single-bag only, unrestricted) |
| Legacy rate safety | Old `₹2,400/sack` could be shown directly | `isSuspiciousLegacySackRate()` flags rates `> ₹500/kg` and requires explicit `₹/kg` entry |
| Server validation | `unitPricePaise` allowed `0` | `unitPricePaise` now requires strictly `> 0` paise in `createInvoiceSchema` |
| Onion bill PNG | Fixed-height / navy layout | **Compact dynamic-height ARS Garden Maroon (`#7A1E24`)** design with oval `ARS` emblem, `A-104`, both phones, `G-Pay`, `Bags | Kg | Rate (₹/kg) | Amount (₹)` (**no `Lot` column**), Total Bags & Total Weight row, and payment summary directly below |

---

## 2. Modified & Added Files

### Database Migration (Additive — Safe for Existing Data)
- [`supabase/migrations/0007_ars_garden_weight_billing.sql`](supabase/migrations/0007_ars_garden_weight_billing.sql)
  - Adds `shop_number`, `business_description`, `secondary_contact`, `gpay_number` to `business_settings`.
  - Adds `pricing_basis` to `products`.
  - Adds `bag_count`, `bag_weights_kg`, `pricing_basis` to `invoice_items`.
  - Updates `create_invoice_tx` in-place (exact same 15-argument signature — **no overload created**) with `template_version = 'v3-ars-garden-kg'` for onion bills and authoritative integer formula `(v_qty_milli * v_unit_price + 500) / 1000`.

### Application Code
- [`src/config/branding.ts`](src/config/branding.ts) — Confirmed `ARS GARDEN VEGETABLES` defaults, no invented GSTIN or Tamil business name.
- [`src/lib/catalogue/onion-products.ts`](src/lib/catalogue/onion-products.ts) — Exact 3-variety catalogue filter (`Small`, `Medium`, `Large Onion`), Garlic exclusion, `QUICK_BAG_WEIGHTS_KG`, `isSuspiciousLegacySackRate()`, and `sumBagWeightsMilli()`.
- [`src/types/database.ts`](src/types/database.ts) — Type definitions for new ARS Garden settings & weight-based invoice item columns.
- [`src/lib/validators/schemas.ts`](src/lib/validators/schemas.ts) — Added `bagCount`, `bagWeightsKg`, `pricingBasis`, and tightened `unitPricePaise` to `.positive()` (rejects ₹0 bills).
- [`src/app/api/invoices/route.ts`](src/app/api/invoices/route.ts) — Passes `bag_count`, `bag_weights_kg`, `pricing_basis` to `create_invoice_tx`; allows `per_kg` billing on legacy `Sack` products without unit-mismatch error.
- [`src/lib/db/offline-drafts.ts`](src/lib/db/offline-drafts.ts) — Preserves `bagCount`, `bagWeightsKg`, `pricingBasis` in local IndexedDB drafts.
- [`src/components/billing/DailyPricesDialog.tsx`](src/components/billing/DailyPricesDialog.tsx) — Updated to 3 varieties labelled `₹/kg`, flags legacy per-sack rates instead of prefilling them.
- [`src/components/billing/OnionBillClient.tsx`](src/components/billing/OnionBillClient.tsx) — 3 quick-select cards (`₹/kg`), combined + expandable individual bag weight entry, quick-weight shortcuts (`45, 50, 55, 65, 68 kg`), duplicate variety rows allowed, legacy rate guard, `F2/F4/F6/F8` shortcuts.
- [`src/lib/billing/bill-image.ts`](src/lib/billing/bill-image.ts) — Redesigned compact maroon ARS Garden Onion Bill PNG (`drawArsGardenHeader`, `drawArsGardenFooter`, `Bags | Kg | Rate (₹/kg) | Amount (₹)` with Total Bags/Kg bar, no `Lot` column). Preserves historical `per_unit` sack bills and the 2480×3508 two-column Marriage/Function bill PNG.
- [`src/app/(dashboard)/billing/onion/page.tsx`](src/app/(dashboard)/billing/onion/page.tsx) — Passes ARS Garden settings and duplicate-bill weight metadata.
- [`src/app/(dashboard)/invoices/[id]/page.tsx`](src/app/(dashboard)/invoices/[id]/page.tsx) — Passes ARS Garden settings for historical regeneration.
- [`src/components/invoices/InvoiceDetailClient.tsx`](src/components/invoices/InvoiceDetailClient.tsx) — Displays bag counts & individual bag weights for `per_kg` items and regenerates the matching template (`per_kg` vs historical `per_unit`).
- [`src/components/invoices/InvoicesClient.tsx`](src/components/invoices/InvoicesClient.tsx) — Preserves `bagCount`, `bagWeightsKg`, and `pricingBasis` when posting offline drafts.

### Automated Tests
- [`tests/onion-products-and-pricing.test.ts`](tests/onion-products-and-pricing.test.ts) — Updated for exact 3-variety catalogue & Garlic exclusion.
- [`tests/ars-garden-weight-billing.test.ts`](tests/ars-garden-weight-billing.test.ts) — Covers **Scenarios A–I** (`55×45=2475`, `45+55+68=168×45=7560`, `52.5×42.50=2231.25`, manual override, `7560+1000-5000=3560`, legacy rate guard, Zod zero/negative rejection, dynamic compact canvas height).

---

## 3. Historical Invoice Compatibility
- Existing sack-based (`per_unit`) products and invoices are **not deleted or altered**.
- In `InvoiceDetailClient.tsx` and `src/lib/billing/bill-image.ts`, any item without `pricing_basis = 'per_kg'` continues rendering using the historical `Qty / Unit` layout and original stored amounts.
- Garlic remains preserved in the Marriage & Function Order catalogue (`1–80` sheet) and is strictly excluded from regular Onion Billing.
- Marriage & Function Order 2480×3508 two-column A4 PNG rendering is completely untouched.

---

## 4. Verification Evidence

| Check | Command | Result |
|---|---|---|
| TypeScript strict check | `.\node_modules\.bin\tsc.cmd --noEmit` | **PASS** (0 errors) |
| ESLint | `.\node_modules\.bin\eslint.cmd src tests` | **PASS** (0 errors, 0 warnings) |
| Vitest suite (7 files, 42 tests) | `.\node_modules\.bin\vitest.cmd run` | **PASS** (42/42 passed) |
| Production build | `.\node_modules\.bin\next.cmd build` | **PASS** (33/33 routes compiled) |
| Live Supabase migration `0007` | Not executed automatically | **MANUAL STEP REQUIRED** (run in Supabase SQL Editor) |
| Interactive browser check & screenshots | Not executed in this turn | **PENDING** (requires running server + live login after migration `0007`) |

---

## 5. Remaining Limitations & Unconfirmed Items
1. **`Lot` column on physical ARS Garden bill:** Intentionally omitted from the digital bill until the client confirms its exact business meaning.
2. **Tamil shop name & GSTIN:** Not invented — left blank/unconfigured per client instruction.
3. **Physical Marriage/Function reference bill photo:** Still not provided in the workspace; existing 80-item reference layout remains in place.
4. **Live DB migration & browser verification:** Migration `0007_ars_garden_weight_billing.sql` has been written but **not yet applied** to the live Supabase database.
5. **WhatsApp sharing:** Continues using honest click-to-chat (`wa.me`) + clipboard image copy / local download (no false auto-attach claims).

---

## 6. Exact Manual Steps Before Production Deployment
1. **Apply migration `0007` in Supabase SQL Editor:**
   - Open your production Supabase project → **SQL Editor**.
   - Paste and run [`supabase/migrations/0007_ars_garden_weight_billing.sql`](supabase/migrations/0007_ars_garden_weight_billing.sql).
2. **Confirm ARS Garden Business Settings:**
   - Open **Settings** in TradeFlow and verify/save: `ARS GARDEN VEGETABLES`, `A-104`, `Periyar Vegetable Market, Koyambedu, Chennai – 600092`, `9840788756`, `9884993328`, G-Pay `9840788756`.
3. **Set Initial `₹/kg` Daily Rates:**
   - Open **Onion Billing → Update Daily Prices** and explicitly enter today's `₹/kg` rates for **Small Onion**, **Medium Onion**, and **Large Onion** (replacing any legacy per-sack amounts).
4. **Run Live Smoke Test:**
   - Create one test bill for `3 bags (45 + 55 + 68 = 168 kg) × ₹45/kg = ₹7,560`, verify the maroon PNG preview, local folder saving, WhatsApp chat link, and historical regeneration.
5. **Commit to Git (if sandbox locked `.git/index.lock`):**
   ```powershell
   git add -A
   git commit -m "feat: ARS Garden weight-based onion billing, maroon compact bill & migration 0007"
   ```
