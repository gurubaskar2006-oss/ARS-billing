# DELIVERY_PROGRESS.md — Final Production Delivery Sprint Tracker

**Baseline Git Checkpoint:** `checkpoint: pre-delivery-sprint baseline`  
**Audit Baseline:** [CLIENT_DELIVERY_AUDIT.md](CLIENT_DELIVERY_AUDIT.md)

---

## Phase Status

| Phase | Description | Status | Verification |
| :--- | :--- | :--- | :--- |
| Checkpoint | Initialize Git and commit clean baseline | **DONE** | Committed cleanly |
| **Phase 1** | ESLint fixes, optional customer phone fix, Zod validation, dead code/dep cleanup, direct login to `/billing/onion` | **DONE** | `tsc` 0 errors, `eslint` 0 errors |
| **Phase 2** | Zero cloud bill image storage (`local-storage.ts`, `BillStorageCard.tsx`, auto-save + retry in `BillImagePreviewDialog.tsx`) | **DONE** | `eslint` 0 errors, path unit tests pass |
| **Phase 3** | Financial accuracy & inventory unit guard (`0006_historical_snapshots.sql`, incompatible unit check in `POST /api/invoices`, historical snapshot usage) | **DONE** | `vitest` 24/24 passed |
| **Phase 4** | Complete v2.0 backup (`GET /api/export` with SHA-256) & owner-only non-destructive restore (`POST /api/backup/restore`, `BackupRestoreCard.tsx`) | **DONE** | Build & checksum tests pass |
| **Phase 5** | Canvas logo rendering + previous pending balance footer on both Onion & Function PNG bills | **DONE** | `tsc` & `next build` pass *(visual comparison awaiting client reference photo)* |
| **Phase 6** | WhatsApp honest sharing + **Post Draft Now** offline recovery in `InvoicesClient.tsx` | **DONE** | `tsc` & `next build` pass |
| **Phase 7** | Full TypeScript, ESLint, Vitest, Production Build verification | **DONE** *(Live browser E2E marked BLOCKED — requires live test credentials)* | `tsc` PASS, `eslint` PASS, `vitest` 24/24 PASS, `next build` 33/33 routes PASS |
| **Phase 8** | Delivery docs (`FINAL_DELIVERY_REPORT.md`, `CLIENT_SETUP_GUIDE.md`, `TEST_RESULTS.md`, `DATABASE_BACKUP_RESTORE_GUIDE.md`) | **DONE** | All 4 generated |

---

## Modified & Created Files
- **Phase 1:** `src/components/providers/LanguageProvider.tsx`, `src/components/providers/ThemeProvider.tsx`, `src/app/api/customers/[id]/route.ts`, `src/lib/validators/schemas.ts`, `src/app/api/settings/route.ts`, `src/app/api/inventory/route.ts`, `src/app/api/products/prices/route.ts`, `package.json`, `src/app/page.tsx`, `src/lib/supabase/middleware.ts`, `src/components/auth/LoginForm.tsx`, *(deleted)* `src/components/billing/NewBillClient.tsx`
- **Phase 2:** `src/lib/billing/local-storage.ts`, `src/components/settings/BillStorageCard.tsx`, `src/components/settings/SettingsClient.tsx`, `src/components/billing/BillImagePreviewDialog.tsx`
- **Phase 3:** `supabase/migrations/0006_historical_snapshots.sql`, `src/types/database.ts`, `src/components/invoices/InvoiceDetailClient.tsx`, `src/app/api/invoices/route.ts`
- **Phase 4:** `src/app/api/export/route.ts`, `src/app/api/backup/restore/route.ts`, `src/components/settings/BackupRestoreCard.tsx`, `src/components/settings/SettingsClient.tsx`
- **Phase 5:** `src/lib/billing/bill-image.ts`
- **Phase 6:** `src/components/invoices/InvoicesClient.tsx`
- **Phase 7:** `tests/delivery-sprint.test.ts`
- **Phase 8:** `DELIVERY_PROGRESS.md`, `FINAL_DELIVERY_REPORT.md`, `CLIENT_SETUP_GUIDE.md`, `TEST_RESULTS.md`, `DATABASE_BACKUP_RESTORE_GUIDE.md`

---

## Unresolved Blockers / Awaiting Client Input
1. **Physical Reference Bill Photo:** Not yet attached in workspace — visual sign-off and exact row-by-row confirmation of the 80 vegetable/fruit items (especially 11 items marked `tamilVerified: false`) require the client's photo.
2. **Real Client Business Profile:** Replace demo row (`Lasalgaon Fr...`, `is_demo = true`) with actual shop name, owner name, phone, WhatsApp number, address, and logo.
3. **Production DB Migration Run:** Apply `0006_historical_snapshots.sql` in Supabase SQL Editor and confirm `0005` dropped the old 9-arg `create_invoice_tx` overload.
4. **Live Authenticated E2E Sign-Off:** Run the 16-point smoke test on the client's actual laptop + phone after entering real credentials.
5. **Local Tamil Font File (Optional Enhancement):** `Noto Sans Tamil` currently loads via `next/font/google` with OS fallbacks (`Nirmala UI`, `Latha`); bundling a local `.ttf` in `public/fonts/` is recommended if deploying to machines without internet or Windows Tamil fonts.
