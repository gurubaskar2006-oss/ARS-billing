# TEST_RESULTS.md — Production Verification Results

**Date:** 24 December 2026  
**Product:** TradeFlow Wholesale Onion & Function Billing Software (6th Civilians Corporation)

---

## Automated Verification Summary

| Check | Command | Status | Evidence |
| :--- | :--- | :--- | :--- |
| TypeScript Strict Check | `.\node_modules\.bin\tsc.cmd --noEmit` | **PASS** | Exit code 0, **0 errors** |
| ESLint Full Repo | `.\node_modules\.bin\eslint.cmd src tests` | **PASS** | Exit code 0, **0 errors, 0 warnings** (after fixing `LanguageProvider.tsx`, `ThemeProvider.tsx`, and `BillStorageCard.tsx`) |
| Vitest Unit & Scenario Suite | `.\node_modules\.bin\vitest.cmd run` | **PASS** | **4 / 4 test files passed, 24 / 24 tests passed** |
| Next.js Production Build | `.\node_modules\.bin\next.cmd build` | **PASS** | Exit code 0, **33 / 33 routes generated** (includes `/api/backup/restore`, `/api/export`, `/billing/onion`, `/billing/function`) |

### Vitest Breakdown
- `tests/financial-scenarios.test.ts` — **11 / 11 passed** (full payment, partial payment, carry-forward balance, advance credit, negotiated/historical price integrity, inventory deduction, duplicate idempotency, concurrent updates, cross-business security, invoice cancellation reversal, Indian phone/INR formatting).
- `tests/bilingual-and-function-orders.test.ts` — **6 / 6 passed** (exact 80-product 1–52 / 53–71 / 72–80 structure, 25-item large function order integer math, partial payment ₹15k/₹10k → ₹5k, unpaid bill, full/overpayment guard, milli-unit helpers).
- `tests/pdf-and-offline.test.ts` — **3 / 3 passed** (WhatsApp unconfigured Cloud API resilience, embedded NotoSans PDF buffer generation, offline draft unsynchronized honesty).
- `tests/delivery-sprint.test.ts` — **4 / 4 passed** (Zod schemas for settings/inventory/prices, `TradeFlow Records/Year/Month/Category` folder paths, previous pending balance + partial payment closing balance, SHA-256 backup checksum tamper detection).

---

## Required 16-Point Live E2E Checklist (Honest Status)

| # | Test Scenario | Status | Notes |
| :--- | :--- | :--- | :--- |
| 1 | Login and direct billing navigation (`/login` → `/billing/onion`) | **Implemented / Live E2E Blocked** | Redirect updated in `page.tsx`, `middleware.ts`, `LoginForm.tsx`; requires live browser + Supabase credentials to execute Playwright. |
| 2 | Onion billing with small, medium, large sack sizes | **Unit Passed / Live DB Pending** | Requires confirming all 3 varieties exist in live production `products` table. |
| 3 | Daily rate changes | **Unit Passed / Live E2E Blocked** | `update_product_prices_tx` + Zod validation verified; live click-through requires credentials. |
| 4 | Customer-specific rates | **Unit Passed / Live E2E Blocked** | `customer_product_prices` flow verified in unit tests. |
| 5 | Marriage billing with 20+ selected products | **Unit Passed (25 items)** | Exact 80-row sheet + memoized rows verified; live save requires credentials + synced 80 products. |
| 6 | Partial payment & previous outstanding balances | **Unit Passed** | Verified ₹3,000 prev + ₹12,000 bill - ₹10,000 paid = ₹5,000 outstanding. |
| 7 | Independent payment settlement | **Unit Passed / Live E2E Blocked** | `record_payment_tx` verified in financial engine tests. |
| 8 | Invoice cancellation & stock reversal | **Unit Passed / Live E2E Blocked** | `cancel_invoice_tx` verified in financial engine tests. |
| 9 | Local bill folder saving (`TradeFlow Records/YYYY/MM/...`) | **Path Logic Unit Passed / Browser FSA Test Pending** | File System Access API requires interactive user gesture in Chrome/Edge desktop. |
| 10 | Historical bill regeneration | **Code Verified / Live E2E Blocked** | Uses `business_*_snapshot` + `invoice_items` historical snapshots without deducting stock. |
| 11 | Missing folder permission recovery | **Code Verified / Browser Test Pending** | Shows amber warning + **Retry Local Save** button with permission renewal; never recreates bill. |
| 12 | WhatsApp image sharing | **Code Verified / Device Test Pending** | Web Share Level 2 on mobile; download + `wa.me` + manual attach notice on desktop. |
| 13 | Offline draft recovery (**Post Draft Now**) | **Code Verified / Live E2E Blocked** | Posts with saved `idempotencyKey` and deletes draft only after `201 Created`. |
| 14 | Backup creation & restoration | **Checksum Unit Passed / Live DB Pending** | `/api/export` (v2.0 SHA-256) + `/api/backup/restore` (dry-run + owner-only safe restore). |
| 15 | Restart and data persistence | **Live E2E Blocked** | Requires live Supabase runtime + running production server. |
| 16 | Duplicate invoice prevention | **Unit Passed** | Verified idempotency key deduplication in `financial-scenarios.test.ts` and `create_invoice_tx`. |

### Why Live E2E Scenarios Are Marked Blocked (Not Passed)
No automated Supabase test credentials or client-specific physical reference bill photo were available in the workspace during this sprint. All code paths compile, pass strict TypeScript, pass ESLint with 0 errors/0 warnings, and pass 24/24 Vitest tests.
