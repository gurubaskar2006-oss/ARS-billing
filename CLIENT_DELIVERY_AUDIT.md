# CLIENT_DELIVERY_AUDIT.md — Pre-Production Readiness Audit

**Product:** Customized Wholesale Onion & Function Billing Software (TradeFlow)  
**Client / Developer:** 6th Civilians Corporation  
**Audit Date:** 24 December 2026  
**Code Changes Made During Audit:** **None** (strictly read-only inspection + verification runs)

---

## Executive Summary

- **Realistic Production Readiness:** **~78% Ready for Pilot / ~72% Ready for Unattended Client Delivery**
- **Core Strength:** Financial arithmetic (pure integer paise + milli-unit quantities), atomic PostgreSQL RPC transactions (`create_invoice_tx`, `record_payment_tx`, `cancel_invoice_tx`), append-only ledger, RLS policies, preloaded 80-item bilingual sheet, and deterministic 2480 × 3508 A4 PNG bill rendering are solidly engineered and build cleanly.
- **Why Not 100% Delivery-Ready Yet:**
  1. **Physical Reference Bill Image Missing:** The client's SK Enterprises sample bill image was never attached to the workspace, so exact row-by-row product order/names in `src/lib/catalogue/function-catalogue.ts` (1–80) have **not** been visually verified against the actual printed sheet (11 items are explicitly flagged `tamilVerified: false`).
  2. **Backup / Restore Incomplete:** `/api/export` exports a partial JSON snapshot (missing `invoice_items`, `inventory_movements`, `product_price_history`, `customer_product_prices`) and there is **no restore/import endpoint or UI**.
  3. **2 ESLint Errors Blocking Clean CI:** `eslint src tests` fails with 2 `react-hooks/set-state-in-effect` errors in `LanguageProvider.tsx` and `ThemeProvider.tsx`.
  4. **Offline Drafts Are Storage-Only (No Auto-Sync Queue):** Drafts saved offline in IndexedDB (`Dexie.js`) are honestly labeled unsynchronized, **but** there is no one-click "Sync Now" replay when internet returns.
  5. **Demo/Dead Artifacts Still Present:** Unused `src/components/billing/NewBillClient.tsx`, unused `next-themes` dependency in `package.json`, and `is_demo` badge / demo branding defaults (`Lasalgaon...` in active DB row).
  6. **E2E / Live DB Browser Verification Not Executed:** Playwright E2E specs (`e2e/tradeflow.spec.ts`) were not executed against a live authenticated Supabase session during this audit.

---

## Verification Test Results (Executed Live)

| Check | Command | Result | Details |
| :--- | :--- | :--- | :--- |
| TypeScript | `.\node_modules\.bin\tsc.cmd --noEmit` | **PASS** | 0 errors |
| ESLint | `.\node_modules\.bin\eslint.cmd src tests` | **FAIL** | **2 errors, 0 warnings** (`react-hooks/set-state-in-effect` in `LanguageProvider.tsx:205` and `ThemeProvider.tsx:53`) |
| Unit / Scenario Tests | `.\node_modules\.bin\vitest.cmd run` | **PASS** | 3 test files, **20 / 20 tests passed** (`financial-scenarios.test.ts`: 11, `bilingual-and-function-orders.test.ts`: 6, `pdf-and-offline.test.ts`: 3) |
| Production Build | `.\node_modules\.bin\next.cmd build` | **PASS** | Compiled in 30.8s, TypeScript 23.2s, **32 / 32 routes generated** |
| Playwright E2E | `e2e/tradeflow.spec.ts` | **NOT RUN** | Requires live running app + authenticated Supabase test credentials |
| Live DB RPC / Migration Check | Supabase runtime | **NOT VERIFIED** | Requires live SQL execution check confirming `0005_bilingual_and_function_orders.sql` is applied and no 9-arg overload remains |

---

## Module-by-Module Audit (17 Required Areas)

| # | Area | Status | Evidence (Files) | Key Findings |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Authentication & direct navigation to billing** | **Fully functional** | `src/lib/supabase/middleware.ts`, `src/lib/auth/context.ts`, `src/components/auth/LoginForm.tsx`, `src/app/page.tsx`, `src/app/(dashboard)/home/page.tsx` | `/` and authenticated `/login` redirect directly to `/home`. `requireBusinessContext()` is wrapped in React `cache()` and enforces active `business_members` row. Unauthenticated users redirect to `/login?redirectTo=...`. |
| 2 | **Onion billing with sack sizes** | **Fully functional** | `src/app/(dashboard)/billing/onion/page.tsx`, `src/components/billing/OnionBillClient.tsx`, `src/components/providers/LanguageProvider.tsx` | Supports `Sack`, `Kg`, `50 Kg Sack`, `25 Kg Sack`, `40 Kg Sack`, `Bag`, manual rate override without touching master price, Tamil reference text (`getOnionTamilReference`, `getUnitTamilReference`), and optional remember-rate checkbox. Note: small/medium/large varieties depend on DB `products` rows; confirm exact varieties exist in production DB. |
| 3 | **Daily price management & customer-specific pricing** | **Fully functional** | `src/components/products/ProductsClient.tsx`, `src/app/api/products/route.ts`, `src/app/api/products/prices/route.ts`, `supabase/migrations/0002_rpc_functions.sql` (`update_product_prices_tx`) | Bulk price update updates `products.current_price_paise` and logs `product_price_history` without mutating historical `invoice_items`. `customer_product_prices` persists customer-specific preferred rates and suggests them on bills without locking manual edits. |
| 4 | **Separate Marriage & Function billing** | **Fully functional** | `src/app/(dashboard)/billing/function/page.tsx`, `src/components/billing/FunctionBillClient.tsx`, `src/components/billing/FunctionSheetRow.tsx`, `supabase/migrations/0005_bilingual_and_function_orders.sql` | Independent `bill_type = 'function'`, independent sequence (`FN-000001`), isolated Dexie auto-draft (`auto-<biz>-function`), memoized 80-row sheet, collapsed optional event metadata, and secondary **Add Extra Product** dialog. |
| 5 | **Predefined vegetable & fruit catalogue (Tamil + English)** | **Partially functional** | `src/lib/catalogue/function-catalogue.ts`, `src/app/api/products/import-catalogue/route.ts` | Exactly 80 items structured **1–52** (regular veg), **53–71** (Chinese), **72–80** (fruits). **Gap:** Reference SK Enterprises bill image was never attached, so exact client list/ordering is **unverified**. 11 items are flagged `tamilVerified: false` for owner review. Also requires clicking **Sync 80 Products** once if DB isn't seeded. |
| 6 | **Mandatory payment received field (incl. zero)** | **Fully functional** | `src/components/billing/PaymentDetailsPanel.tsx`, `src/components/billing/OnionBillClient.tsx`, `src/components/billing/FunctionBillClient.tsx` | Permanently visible (non-collapsible, non-optional) in both billing modules. Supports `Full Payment`, `No Payment (Unpaid)`, partial custom amounts, auto status badge (`Paid` / `Partially Paid` / `Unpaid`), blocks negative values, and blocks saving when overpaid (`isOverpaid`). |
| 7 | **Previous pending balance & carry-forward** | **Fully functional** | `supabase/migrations/0005_bilingual_and_function_orders.sql` (`create_invoice_tx`), `src/lib/financial/money.ts` (`classifyBalance`), `tests/financial-scenarios.test.ts` | Server computes authoritative `previous_balance_paise` from `SUM(debit_paise - credit_paise)` on `customer_ledger` inside `FOR UPDATE` row locks. Distinguishes `Outstanding`, `Settled`, and `Advance Credit`. **Minor gap:** Function bill image footer displays `Total Amount`, `Amount Received`, and `Balance Amount` for *this bill*, not prior carry-forward balance unless shown inside Onion/detail view. |
| 8 | **Independent customer payment settlements** | **Fully functional** | `src/app/api/payments/route.ts`, `src/components/payments/PaymentsClient.tsx`, `supabase/migrations/0002_rpc_functions.sql` (`record_payment_tx`) | Separate receipt numbering (`PAY-YYYY-####`), idempotency protection, append-only `customer_ledger` credit entry, updates customer cached balance projection atomically, plus receipt PDF endpoint (`/api/pdf/receipt/[id]`). |
| 9 | **Bill image generation matching client reference** | **Partially functional** | `src/lib/billing/bill-image.ts`, `src/components/billing/BillImagePreviewDialog.tsx` | Deterministic HTML5 Canvas generator produces crisp **2480 × 3508 px** A4 portrait PNG (Function bills: Left 1–47, Right 48–52 + Chinese 53–71 + Fruits 72–80, blank unused cells, navy `#1B365D` headers, Tamil + English names, totals footer) and matching Onion bill PNG. **Gaps:** (a) Not visually compared pixel-by-pixel against client's physical reference photo (photo not in workspace); (b) Business **logo image** is not drawn onto the Canvas header yet (text-only header). |
| 10 | **Actual WhatsApp image-sharing functionality** | **Partially functional** | `src/lib/whatsapp/provider.ts`, `src/components/billing/BillImagePreviewDialog.tsx`, `src/app/api/whatsapp/webhook/route.ts` | Uses honest Web Share Level 2 (`navigator.share({ files })`) for PNGs on supported mobile browsers. On desktop, automatically downloads PNG and opens `wa.me` with an honest instruction toast to attach the image. Official Cloud API provider (`MetaWhatsAppCloudProvider`) is implemented server-side but inactive without `WHATSAPP_ACCESS_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID`. Never claims automatic attachment via `wa.me`. |
| 11 | **Inventory management & stock adjustments** | **Fully functional** | `src/app/api/inventory/route.ts`, `src/components/inventory/InventoryClient.tsx`, `supabase/migrations/0002_rpc_functions.sql` (`adjust_inventory_tx`) | Atomic `stock_received`, `damaged_stock`, `spoiled_stock`, `manual_adjustment`, `opening_stock` with audit rows in `inventory_movements`. Shared stock deduction across Onion & Function bills when unit matches `products.unit`. **Note:** Unit conversion (e.g., selling 25 kg against `Sack` stock) is intentionally skipped (`LOWER(v_line_unit) = LOWER(v_product.unit)`). |
| 12 | **Bill history, corrections, cancellation & resending** | **Fully functional** | `src/components/invoices/InvoicesClient.tsx`, `src/components/invoices/InvoiceDetailClient.tsx`, `src/app/api/invoices/[id]/cancel/route.ts` | Separate **Onion Bills** and **Function Bills** tabs, search + date + status filters, PNG regeneration without altering records/stock, WhatsApp re-share, **Duplicate Bill** (`?duplicate=<id>`), and atomic **Cancel Invoice** (`cancel_invoice_tx` appends reversal + restores stock). Note: Direct in-place editing of posted bills is intentionally disabled to preserve append-only ledger integrity. |
| 13 | **Database persistence & data integrity** | **Fully functional** | `supabase/migrations/0001_initial_schema.sql` through `0005_bilingual_and_function_orders.sql` | Integer paise (`BIGINT`), `UNIQUE (business_id, invoice_number)`, idempotency keys table, append-only `customer_ledger`, historical snapshots (`product_name`, `tamil_name`, `unit`, `unit_price_paise`), row-level locking (`FOR UPDATE`). **Caution:** Verify `0005_bilingual_and_function_orders.sql` ran cleanly in production Supabase. |
| 14 | **Offline functionality & internet dependencies** | **Partially functional** | `src/lib/db/offline-drafts.ts`, `public/sw.js`, `src/components/providers/AppProviders.tsx` | Dexie v2 auto-saves isolated `onion` and `function` drafts and allows offline PNG preview generation. **Gaps:** (a) No automated or one-click **"Sync Offline Drafts"** uploader when back online; (b) `Noto Sans Tamil` is loaded via `next/font/google` (depends on bundled build output or OS Tamil fonts `Nirmala UI` / `Latha` offline); (c) Authenticated pages require live Supabase connection on cold load. |
| 15 | **Backup and restoration** | **Partially functional** | `src/app/api/export/route.ts`, `src/components/settings/SettingsClient.tsx` | JSON export exists (**Settings → Export Backup (JSON)**). **Critical Gaps:** Missing `invoice_items`, `inventory_movements`, `product_price_history`, and `customer_product_prices` in export payload; **no restore/import endpoint or UI exists**. |
| 16 | **Security, error handling & input validation** | **Partially functional** | `src/lib/supabase/admin.ts`, `src/lib/validators/schemas.ts`, `supabase/migrations/0003_storage_and_rls.sql`, `src/app/api/whatsapp/webhook/route.ts` | `SUPABASE_SERVICE_ROLE_KEY` is strictly server-only (`admin.ts`). RLS enabled on all 19 tables. Zod validation + RBAC role checks (`owner`/`manager`/`clerk`/`viewer`) on APIs. Webhook verifies HMAC `X-Hub-Signature-256` with `timingSafeEqual`. **Minor Gaps:** (a) Some API routes (`api/settings`, `api/inventory`, `api/products/prices`) skip Zod schemas and rely on manual checks/casts; (b) `api/customers/[id]` `PATCH` still calls `normalizeIndianPhone(body.mobile)` unconditionally, which can throw if editing a phone-less one-time customer; (c) 2 ESLint errors in provider files. |
| 17 | **Production build, installation & deployment readiness** | **Partially functional** | `next.config.ts`, `package.json`, `pnpm-workspace.yaml`, `public/sw.js`, `public/manifest.webmanifest` | `next build` passes (32/32 routes). `sw.js` bumped to `v2` and skips `localhost`. **Gaps:** (a) ESLint fails (2 errors); (b) `next-themes` is still listed in `package.json` despite being replaced; (c) `src/components/billing/NewBillClient.tsx` (863 lines) is dead legacy code; (d) Client's real shop name/address/phone/logo must replace demo `Lasalgaon...` business row before handover. |

---

## Mock Data, Placeholders, Dead Code & Hardcoded Values Found

| Item | Location | Details |
| :--- | :--- | :--- |
| Dead legacy billing component | `src/components/billing/NewBillClient.tsx` | 863 lines, no longer routed (`/billing/new` redirects to `/billing/onion`). Safe to delete after review. |
| Unused npm dependency | `package.json` (`next-themes`) | Replaced by custom `src/components/providers/ThemeProvider.tsx`. Can be uninstalled. |
| Demo reset endpoint | `src/app/api/demo/reset/route.ts` | Properly gated by `NEXT_PUBLIC_DEMO_MODE === 'true'` and `is_demo === true`; returns CLI instruction message instead of resetting. |
| Seed/Demo business data | Active Supabase DB (seen in screenshot as `Lasalgaon Fr...`, `DEMO` badge) | Client's actual business profile (name, owner, phone, WhatsApp, address, logo) must be updated in **Settings** and `is_demo` set to `false` before production handover. |
| Unverified starter Tamil names | `src/lib/catalogue/function-catalogue.ts` (11 rows with `tamilVerified: false`) | Items #47, #62, #63, #64, #65, #66, #67, #68, #70 (+ review all 80 against actual client physical bill). |
| Hardcoded `SK Enterprises` check | Entire `src/` | **Clean — 0 occurrences** in source code. |
| Hardcoded `console.log` / `TODO` / `FIXME` | Entire `src/` | **Clean — 0 occurrences** in source code. |
| `dangerouslySetInnerHTML` | Entire `src/` | **Clean — 0 occurrences** in source code. |
| Client-side `SUPABASE_SERVICE_ROLE_KEY` | Entire `src/` | **Clean — server-only** in `src/lib/supabase/admin.ts`. |
| Unfinished Tamil Mode coverage | `CustomersClient.tsx`, `PaymentsClient.tsx`, `InventoryClient.tsx`, `ProductsClient.tsx`, `ReportsClient.tsx`, `InvoiceDetailClient.tsx` | Core navigation, Home, Onion Billing, Function Billing, Payment Details Panel, and Old Bills headers are translated (`Tamil + English`), but secondary management pages still show English strings. |

---

## Prioritized Remaining Work

### P0 — Delivery Blockers (Must Fix Before Handover)
1. **Sync the 80-product catalogue against the actual physical reference bill image** (`src/lib/catalogue/function-catalogue.ts`) and verify all 11 `tamilVerified: false` rows with the client.
2. **Fix the 2 ESLint errors** in `src/components/providers/LanguageProvider.tsx:205` and `src/components/providers/ThemeProvider.tsx:53` so `eslint` passes cleanly.
3. **Complete `/api/export` backup payload** (`src/app/api/export/route.ts`) to include `invoice_items`, `inventory_movements`, `product_price_history`, and `customer_product_prices` so backups are actually restorable.
4. **Replace demo business data with real client shop identity** (Business Name, Owner, Address, Contact, WhatsApp, `is_demo = false`, and confirm `ON-` / `FN-` prefixes) in Supabase + **Settings**.
5. **Fix `PATCH /api/customers/[id]`** (`src/app/api/customers/[id]/route.ts`) so editing a one-time customer without a mobile number doesn't throw in `normalizeIndianPhone`.
6. **Verify live Supabase migration state + run end-to-end smoke test** (login → create Onion bill with partial payment → create Function bill with 5+ items → verify `ON-` / `FN-` numbering → cancel a test bill → verify ledger & stock reversal → download/share PNG on mobile & desktop).

### P1 — Important Improvements (Recommended Right After / Alongside Delivery)
1. **Add optional business logo rendering** inside the Canvas bill header in `src/lib/billing/bill-image.ts`.
2. **Add one-click "Post Draft Now" sync action** for saved offline drafts inside `InvoicesClient.tsx` once internet reconnects.
3. **Add Zod validation schemas** to `api/settings`, `api/inventory`, and `api/products/prices`.
4. **Extend Tamil Mode dictionary** to `CustomersClient`, `PaymentsClient`, `InventoryClient`, `ProductsClient`, and `InvoiceDetailClient`.
5. **Bundle `NotoSansTamil-Regular.ttf` locally** in `public/fonts/` so Canvas PNG Tamil rendering works 100% offline even on devices without `Nirmala UI` / `Latha`.
6. **Show previous carry-forward balance option** on the Function bill PNG footer when a customer has an existing unpaid account balance.

### P2 — Optional Future Enhancements
1. Remove dead `src/components/billing/NewBillClient.tsx` and unused `next-themes` package from `package.json`.
2. Add admin-only **Backup Restore / Import** UI & endpoint with validation and dry-run preview.
3. Add **unit conversion** (e.g., selling loose `Kg` from a `50 Kg Sack` stock pool).
4. Configure official **Meta WhatsApp Cloud API** credentials (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`) if automated server-side sending is approved by the client.
5. Expand Playwright E2E coverage to run full automated UI flows in CI.

---

## Technical Risks

| Risk | Likelihood | Impact | Mitigation |
| :--- | :--- | :--- | :--- |
| Physical bill item mismatch (wrong Tamil/English name or row # on printed A4 PNG) | High | Medium | Obtain client's reference bill image and verify all 80 rows in `function-catalogue.ts` before go-live |
| Incomplete JSON backup cannot restore historical line items | Medium | High | Add `invoice_items`, `inventory_movements`, `product_price_history`, `customer_product_prices` to `/api/export` before handover |
| Offline drafts forgotten / manually re-entered | Medium | Medium | Add a clear one-click "Post Draft" button in Old Bills + test offline workflow with the owner |
| Tamil glyph rendering difference on older PCs without `Nirmala UI` | Low | High | Bundle `NotoSansTamil-Regular.ttf` in `public/fonts/` and register via `@font-face` |
| Live DB running old 9-arg `create_invoice_tx` overload | Low | High | Confirm `0005_bilingual_and_function_orders.sql` completed with `Success` in production Supabase |

---

## Fastest Implementation Sequence to Production Delivery

1. **Step 1 (15 min):** Fix the 2 ESLint errors in `LanguageProvider.tsx` & `ThemeProvider.tsx`, fix optional phone handling in `api/customers/[id]/route.ts`, and expand `/api/export/route.ts` to include all remaining tables.
2. **Step 2 (30 min):** Obtain client's reference bill image + real shop details; update `function-catalogue.ts` (all 80 rows verbatim) and **Settings** (real shop name, address, phone, WhatsApp, `is_demo = false`).
3. **Step 3 (20 min):** Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, and deploy (`next start` / Vercel / target host).
4. **Step 4 (20 min):** Live end-to-end verification on client's laptop + phone (Onion bill, Function 80-row bill, Partial/Unpaid payment, PNG zoom readability in WhatsApp, cancellation reversal, JSON backup download).
5. **Step 5 (Follow-up):** Ship P1 items (logo on PNG, local Tamil font file, offline draft sync button, full Tamil Mode coverage on secondary pages).
