# ARS Garden Billing — Client Feedback Implementation Report

**Date:** 29 December 2026  
**Scope:** Single `Onion` product workflow, direct-typing numeric inputs (zero spinners / arrows), English-only software & new bill images, optional per-sack **Weighing Charges**, single canonical Onion inventory view, and additive database migration `0009`.

---

## 1. Completed Client Requirements

| # | Requirement | Status | Key Implementation |
|---|---|---|---|
| 1 | **Single Product: `Onion`** | Done | Replaced 3-variety cards, dropdowns, daily price confirmation banners, fixed sack weight presets (`45/50/55/65/68`), and automatic customer-specific rate lookup in `OnionBillClient.tsx` with direct `Sacks`, `Total Weight (kg)`, and `Rate (₹/kg)` rows defaulting to **`Onion`** (+ simple **Add Row (Onion)** button). |
| 2 | **Direct Typing for Numeric Inputs** | Done | Added global CSS rule hiding native number spinner arrows in `globals.css`. Converted `OnionBillClient.tsx`, `PaymentDetailsPanel.tsx`, `FunctionSheetRow.tsx`, and `InventoryClient.tsx` numeric inputs to `type="text" inputMode="decimal"` / `"numeric"` allowing empty fields mid-edit. |
| 3 | **English-Only Software & New Bill Images** | Done | Locked `LanguageProvider.tsx` to `'en'`, removed `LanguageSwitcher` from `AppShell.tsx`, removed Tamil Mode card from `SettingsClient.tsx`, removed Tamil columns/headers from `FunctionBillClient.tsx` / `FunctionSheetRow.tsx`, `InventoryClient.tsx`, and newly generated Onion & Function PNGs (`bill-image.ts`). Preserved Tamil data in DB and Tamil customer names verbatim. |
| 4 | **Optional Weighing Charges** | Done | Added **`Weighing Charge per Sack (₹)`** section before Payment Details in Onion Billing (defaults to `₹0` / blank; `Total Sacks × Weighing Charge per Sack`). Authoritatively calculated & persisted in PostgreSQL (`total_sacks`, `weighing_charge_per_sack_paise`, `total_weighing_charge_paise`). Never treated as inventory or deducted from stock. |
| 5 | **Updated Financial Calculation** | Done | `Onion Purchase` → `+ Weighing Charges` → `Current Bill Total` → `+ Previous Pending` → `Total Payable` → `− Payment Received` → `Remaining Pending`. Validated against client example: `5 sacks, 250 kg × ₹45 = ₹11,250 + ₹50 weighing = ₹11,300 + ₹2,000 prev − ₹10,000 received = ₹3,300`. |
| 6 | **Updated Compact Maroon Bill PNG** | Done | Columns: `Product | Sacks | Weight (kg) | Rate (₹/kg) | Amount (₹)` with product **`Onion`**, separate `Onion Purchase`, `Weighing Charges (5 sacks × ₹10)`, `Current Bill Total`, `Previous Pending`, `Total Payable`, `Payment Received`, `Remaining Pending`, and English-only `PAID` / `PARTIALLY PAID` / `UNPAID` status. |
| 7 | **Single Canonical `Onion` Inventory** | Done | `InventoryClient.tsx` Onion Stock tab displays one canonical **`Onion`** card in kilograms (English-only, direct-typing). Legacy products & movements remain preserved; one-time physical reconciliation required when unreconciled. Function Stock remains separate. |
| 8 | **Marriage & Function Orders** | Done | Preserved separate Function billing workflow and catalogue; updated to English-only and direct-typing numeric inputs; no per-sack weighing charges added. |
| 9 | **Database Safety (`0009`)** | Done | Additive [`supabase/migrations/0009_single_onion_weighing_charges.sql`](supabase/migrations/0009_single_onion_weighing_charges.sql) adds invoice columns and replaces `create_invoice_tx` with a single 16-arg version (drops 15-arg overload first — zero RPC ambiguity). |
| 10 | **Backup / Export Compatibility** | Done | Bumped `/api/export` to `backupVersion: '2.3'`, `schemaVersion: '0009'` (`select('*')` automatically includes new weighing charge columns). |
| 11 | **Preserved Features** | Done | Direct customer WhatsApp chat opening, PNG clipboard copy, local folder saving, immutable IST filenames, Google Drive desktop folder support, PWA install/updates, customer ledger, standalone payments, auth & RLS untouched. |

---

## 2. Modified & Added Files
- [`supabase/migrations/0009_single_onion_weighing_charges.sql`](supabase/migrations/0009_single_onion_weighing_charges.sql)
- [`src/types/database.ts`](src/types/database.ts)
- [`src/lib/validators/schemas.ts`](src/lib/validators/schemas.ts)
- [`src/lib/catalogue/onion-products.ts`](src/lib/catalogue/onion-products.ts)
- [`src/lib/db/offline-drafts.ts`](src/lib/db/offline-drafts.ts)
- [`src/app/api/invoices/route.ts`](src/app/api/invoices/route.ts)
- [`src/app/api/export/route.ts`](src/app/api/export/route.ts)
- [`src/app/(dashboard)/billing/onion/page.tsx`](src/app/(dashboard)/billing/onion/page.tsx)
- [`src/components/providers/LanguageProvider.tsx`](src/components/providers/LanguageProvider.tsx)
- [`src/components/layout/AppShell.tsx`](src/components/layout/AppShell.tsx)
- [`src/components/settings/SettingsClient.tsx`](src/components/settings/SettingsClient.tsx)
- [`src/components/billing/OnionBillClient.tsx`](src/components/billing/OnionBillClient.tsx)
- [`src/components/billing/PaymentDetailsPanel.tsx`](src/components/billing/PaymentDetailsPanel.tsx)
- [`src/components/billing/FunctionSheetRow.tsx`](src/components/billing/FunctionSheetRow.tsx)
- [`src/components/billing/FunctionBillClient.tsx`](src/components/billing/FunctionBillClient.tsx)
- [`src/components/inventory/InventoryClient.tsx`](src/components/inventory/InventoryClient.tsx)
- [`src/components/invoices/InvoiceDetailClient.tsx`](src/components/invoices/InvoiceDetailClient.tsx)
- [`src/components/invoices/InvoicesClient.tsx`](src/components/invoices/InvoicesClient.tsx)
- [`src/lib/billing/bill-image.ts`](src/lib/billing/bill-image.ts)
- [`tests/client-feedback-single-onion.test.ts`](tests/client-feedback-single-onion.test.ts)

---

## 3. Automated Verification Results

| Check | Command | Result |
|---|---|---|
| TypeScript strict check | `.\node_modules\.bin\tsc.cmd --noEmit` | **PASS** (0 errors) |
| ESLint | `.\node_modules\.bin\eslint.cmd src tests` | **PASS** (0 errors, 2 minor unused-var warnings) |
| Vitest suite (11 files, 65 tests) | `.\node_modules\.bin\vitest.cmd run` | **PASS** (65/65 passed) |
| Next.js production build | `.\node_modules\.bin\next.cmd build` | **PASS** (33/33 routes compiled) |

---

## 4. Remaining Manual Steps & Limitations
1. **Apply migration `0009` in Supabase SQL Editor** (after `0007` and `0008`).
2. **Optional single `Onion` product row:** If you want the DB row itself named `'Onion'` instead of falling back to `'Large Onion'`, add/rename one active row in **Products & Rates** (do NOT delete historical onion rows).
3. **Update live demo business profile** (if not yet done) to `ARS GARDEN VEGETABLES` via **Settings → Business Profile** or SQL.
4. **Interactive browser smoke test** (not executed automatically here): create one live bill for `5 sacks, 250 kg, ₹45/kg, ₹10/sack weighing = ₹11,300` and verify PNG preview, local save, WhatsApp sharing, and invoice cancellation reversal.
5. **Commit locally** (sandbox restricts `.git/index.lock`):
   ```powershell
   git add -A; git commit -m "feat: single Onion billing, weighing charges, direct-typing inputs & English-only UI"
   ```
