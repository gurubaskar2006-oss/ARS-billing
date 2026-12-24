# RELEASE_CANDIDATE_VERIFICATION.md — TradeFlow RC Verification Report

**Date:** 24 December 2026  
**Product:** TradeFlow — Customized Wholesale Onion & Marriage/Function Billing Software (6th Civilians Corporation)  
**Feature Freeze:** Enforced (only release-candidate defect fixes applied; no UI redesign or new architecture)

---

## Final Verdict: **CONDITIONAL GO (Ready for Controlled Pilot / Pending Live DB + Client Inputs for Unattended Production)**

The codebase compiles cleanly, passes strict TypeScript, ESLint (0 errors, 0 warnings), all 24 Vitest tests, and the Next.js production build (33/33 routes). **Three concrete RC defects were discovered and fixed during this review.** Unattended production sign-off still requires running the live authenticated smoke test against Supabase after applying migration `0006` and receiving the client's actual reference bill photo + real shop details.

---

## 1. Release-Candidate Defects Found & Fixed

| Defect Found | Severity | Fix Applied |
| :--- | :--- | :--- |
| **`0006_historical_snapshots.sql` did not update `create_invoice_tx`** — it only backfilled existing rows, leaving `business_*_snapshot` columns `NULL` on newly created invoices. | **P0** | Updated `supabase/migrations/0006_historical_snapshots.sql` with the exact 15-arg `create_invoice_tx` function (no new overload created) reading `public.businesses` and writing `business_name_snapshot`, `business_address_snapshot`, `business_phone_snapshot`, `business_gstin_snapshot`, and `template_version` on every new invoice. |
| **`GET /api/export` lacked pagination** — Supabase PostgREST defaults to a 1,000-row cap, which would silently truncate large backups (`invoice_items`, `customer_ledger`, `invoices`). | **P0** | Updated `src/app/api/export/route.ts` to v2.1 using paginated `fetchAllRows()` (`.range(from, to)`, `PAGE_SIZE = 1000`) across all 10 array tables until exhausted. |
| **`POST /api/backup/restore` silently overwrote `business_id` on imported rows, did not report `inserted` vs. `skipped`, and did not recover sequence counters.** | **P0** | Updated `src/app/api/backup/restore/route.ts` to: (1) reject ANY individual row whose `business_id !== ctx.businessId` with `403`, (2) count before/after rows per table to report exact `inserted` and `skipped`, and (3) perform forward-only `business_settings` sequence recovery (`next_onion_seq`, `next_function_seq`, `next_invoice_seq`, `next_receipt_seq`) using `Math.max`. |

---

## 2. Automated Verification Evidence (Executed Live)

| Check | Command | Result | Details |
| :--- | :--- | :--- | :--- |
| TypeScript | `.\node_modules\.bin\tsc.cmd --noEmit` | **PASS** | Exit code 0, **0 errors** |
| ESLint | `.\node_modules\.bin\eslint.cmd src tests` | **PASS** | Exit code 0, **0 errors, 0 warnings** |
| Vitest | `.\node_modules\.bin\vitest.cmd run` | **PASS** | **4 / 4 files, 24 / 24 tests passed** (`financial-scenarios`: 11, `bilingual-and-function-orders`: 6, `pdf-and-offline`: 3, `delivery-sprint`: 4) |
| Production Build | `.\node_modules\.bin\next.cmd build` | **PASS** | Exit code 0, **33 / 33 routes compiled** in 30s |
| Storage Upload Audit | `Select-String "storage\.from\(" src/` | **PASS** | **0 occurrences** — zero bill PNGs uploaded to Supabase Storage |
| Client Secret Exposure Audit | `Select-String` across `src/components`, `src/lib/{billing,db,financial}` | **PASS** | **0 credential values or `SUPABASE_SERVICE_ROLE_KEY` references** in client modules (`SettingsClient.tsx:303` is plain explanatory text only) |
| `create_invoice_tx` Overload Audit | Static scan across `supabase/migrations/` | **PASS** | `0005` drops old 9-arg overload; `0006` replaces exact same 15-arg signature |
| Playwright E2E | `e2e/tradeflow.spec.ts` | **NOT RUN (Blocked)** | Requires live test user credentials against isolated Supabase test business |

---

## 3. Verification Area Status Matrix

### Database Migration Readiness
- **Status:** **READY FOR DEPLOY (Code Verified / Live Run Pending)**
- Apply `0006_historical_snapshots.sql` after `0005_bilingual_and_function_orders.sql`. Strictly additive; preserves all existing rows and populates shop snapshots on both old (backfill) and new (`create_invoice_tx`) invoices.

### Backup & Restoration Evidence
- **Status:** **CODE VERIFIED / LIVE ROUND-TRIP PENDING**
- `/api/export` (v2.1): Complete paginated snapshot, SHA-256 checksum, zero secrets, covers all 12 business record groups.
- `/api/backup/restore` (v2.1): Owner-only, strict per-row `business_id` verification, SHA-256 integrity validation, `dryRun` preview, non-destructive `ignoreDuplicates: true` restore, accurate `inserted`/`skipped` reporting, and forward-only sequence recovery.
- **Honest Limitation:** Does not run inside a single multi-table PostgreSQL transaction (PostgREST executes per-table); if restore pauses mid-way, it returns the exact failing table and preserves all already-existing rows. Full replacement-database disaster recovery should use Supabase Backups / `pg_dump` alongside the JSON backup.
- **Blocked:** Actual live Supabase export → delete/empty test business → restore → balance compare round-trip requires an isolated live test Supabase database.

### Local Bill Storage Evidence
- **Status:** **CODE VERIFIED / INTERACTIVE BROWSER FSA TEST PENDING**
- Confirmed zero `storage.from(` calls in `src/`.
- File System Access API implementation (`src/lib/billing/local-storage.ts`) handles IndexedDB handle persistence, `queryPermission`/`requestPermission`, `TradeFlow Records/YYYY/MM-Month/{Onion Bills, Function Bills, Payment Receipts, Database Backups}` structure, collision-safe `-v2`/`-v3` filenames, honest unsupported-browser fallback, and **Retry Local Save** without recreating transactions.
- **Blocked:** Interactive Chrome/Edge folder picker, browser restart handle test, permission revocation test, and Google Drive for desktop sync test require a human desktop browser session.

### Financial & Offline Verification
- **Status:** **UNIT PASSED (24/24) / LIVE DB E2E BLOCKED**
- Pure integer paise & milli-unit calculations, partial/full/zero payment, carry-forward previous balance, independent settlements, cancellation reversals, concurrent updates, duplicate idempotency, and inventory unit-compatibility guards are implemented and unit-tested.
- Offline **Post Draft Now** posts with saved `idempotencyKey` and deletes the local draft only after confirmed server `201 Created`.

### Bill Image & Tamil Font Verification
- **Status:** **CODE VERIFIED / VISUAL CLIENT SIGN-OFF BLOCKED**
- Supports optional shop logo rendering (`businessLogoUrl`), 2480 × 3508 A4 portrait output, previous pending balance footer on both Onion and Function bills, truncation guards against overlap, and `document.fonts.ready`.
- **Remaining Asset Gaps:**
  1. `public/fonts/` currently bundles `NotoSans.ttf` locally, **not** `NotoSansTamil-*.ttf` (currently loaded via `next/font/google` + OS Tamil fonts `Nirmala UI` / `Latha`).
  2. Client's physical SK Enterprises reference bill image was never attached; exact row-by-row confirmation of all 80 items (11 marked `tamilVerified: false`) is still awaiting client input.

### Documentation Correction
- Updated [CLIENT_SETUP_GUIDE.md](CLIENT_SETUP_GUIDE.md) Section 10 to accurately state actual Tamil translation coverage, Chrome/Edge File System Access API requirements, Google Drive sync limitations, desktop WhatsApp manual attachment, offline draft vs. completed invoice distinction, backup/restore scope, and Tamil font offline fallback behavior.

---

## 4. Exact Items Required to Move from CONDITIONAL GO → UNCONDITIONAL GO

1. **Supabase Credentials / Test Business:** Execute `0006_historical_snapshots.sql`, run the 1-row overload check SQL from `DATABASE_BACKUP_RESTORE_GUIDE.md`, and run one live end-to-end round-trip (Onion bill, 20+ item Function bill, partial payment, independent payment, cancellation, backup export & restore).
2. **Client Shop Assets:** Replace demo row (`Lasalgaon Fr...`, `is_demo = true`) with real business name, owner name, phone, WhatsApp, address, and logo URL.
3. **Physical Reference Bill Photo:** Visually verify all 80 rows in `src/lib/catalogue/function-catalogue.ts` (including the 11 `tamilVerified: false` items).
4. **Desktop Chrome/Edge Smoke Check:** Select local/Google Drive folder in **Settings → Bill Storage**, save one test PNG, close/reopen browser, verify permission renewal & standard Download fallback.
