# ARS Garden Billing — Production Go-Live Report

**Date:** 29 December 2026  
**Client:** ARS GARDEN VEGETABLES (Shop No. A-104, Periyar Vegetable Market, Koyambedu, Chennai – 600092)  
**Owner:** Abishek | **Primary:** 9840788756 | **Secondary:** 9884993328 | **G-Pay:** 9840788756  
**Prepared by:** 6TH CIVILIANS CORPORATION  
**Final Verdict:** **CONDITIONAL GO** *(code & automated checks ready; awaiting Supabase migration `0010`, private GitHub push, Vercel deployment, and live HTTPS acceptance smoke test tonight).*

---

## 1. Flat Weighing Charge Correction (Completed)

- Replaced `"Weighing Charge per Sack (₹)"` with **`"Weighing Charge (₹)"`** in [`OnionBillClient.tsx`](src/components/billing/OnionBillClient.tsx).
- Removed all per-sack multiplication from new invoices (`totalWeighingChargePaise = parsedWeighingChargePaise`). Changing sack count from `5` to `10` never modifies the entered charge.
- Created forward additive migration [`supabase/migrations/0010_flat_weighing_charges.sql`](supabase/migrations/0010_flat_weighing_charges.sql):
  - Drops previous 15-arg and 16-arg `create_invoice_tx` overloads before creating a **single** 16-arg `create_invoice_tx(..., p_weighing_charge_paise BIGINT DEFAULT 0)`.
  - Stores `total_weighing_charge_paise = p_weighing_charge_paise` and sets `weighing_charge_per_sack_paise = 0`, `template_version = 'v5-ars-garden-flat-weighing-en'`.
  - Preserves historical `v4` per-sack invoices untouched.
  - Never treats weighing charges as inventory or deducts stock.
- Updated bill outputs to display **`Weighing Charge: ₹10`** consistently across PNG ([`bill-image.ts`](src/lib/billing/bill-image.ts)), PDF ([`InvoicePdf.tsx`](src/components/pdf/InvoicePdf.tsx)), Invoice Detail ([`InvoiceDetailClient.tsx`](src/components/invoices/InvoiceDetailClient.tsx)), Offline Drafts ([`offline-drafts.ts`](src/lib/db/offline-drafts.ts)), and Backups ([`api/export/route.ts`](src/app/api/export/route.ts) → `v2.4`, `schemaVersion: 0010`).

---

## 2. Automated Verification Evidence

| Check | Command | Result |
|---|---|---|
| TypeScript strict check | `.\node_modules\.bin\tsc.cmd --noEmit` | **PASS** (0 errors) |
| ESLint | `.\node_modules\.bin\eslint.cmd src tests` | **PASS** (0 errors, **0 warnings**) |
| Vitest suite (11 files, 67 tests) | `.\node_modules\.bin\vitest.cmd run` | **PASS** (67/67 passed) |
| Next.js production build | `.\node_modules\.bin\next.cmd build` | **PASS** (33/33 routes compiled) |

---

## 3. Required Production Environment Variables (Vercel)

Copy these **exact** variable names from your `.env.local` into **Vercel → Project → Settings → Environment Variables** (Production):

### Required (Must Set)
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` *(server-only — NEVER prefix with `NEXT_PUBLIC_`)*
- `NEXT_PUBLIC_DEMO_MODE` → set to `false`

### Recommended ARS Garden Branding Defaults
- `NEXT_PUBLIC_SHOP_NAME` → `ARS GARDEN VEGETABLES`
- `NEXT_PUBLIC_SHOP_SUBTITLE` → `Onion & Potato Commission Agent`
- `NEXT_PUBLIC_SHOP_NUMBER` → `A-104`
- `NEXT_PUBLIC_SHOP_ADDRESS` → `Periyar Vegetable Market, Koyambedu, Chennai – 600092`
- `NEXT_PUBLIC_OWNER_NAME` → `Abishek`
- `NEXT_PUBLIC_CONTACT_NUMBER` → `9840788756`
- `NEXT_PUBLIC_SECONDARY_CONTACT` → `9884993328`
- `NEXT_PUBLIC_GPAY_NUMBER` → `9840788756`
- `NEXT_PUBLIC_BRAND_ACCENT` → `#7A1E24`

### Optional (Do NOT set unless enabling paid/extra APIs)
- `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`
- `DEMO_RESET_SECRET` *(leave unset in production)*

---

## 4. Tonight's Exact Deployment Sequence (In Order)

1. **Take Supabase backup** (or export JSON from Settings → Export Backup).
2. **Apply pending Supabase migrations in SQL Editor in exact order:**
   - Verify `0001`–`0006` are already applied.
   - Run [`0007_ars_garden_weight_billing.sql`](supabase/migrations/0007_ars_garden_weight_billing.sql) (if not yet applied).
   - Run [`0008_inventory_weight_reconciliation.sql`](supabase/migrations/0008_inventory_weight_reconciliation.sql) (if not yet applied).
   - Run [`0009_single_onion_weighing_charges.sql`](supabase/migrations/0009_single_onion_weighing_charges.sql) (if not yet applied).
   - Run [`0010_flat_weighing_charges.sql`](supabase/migrations/0010_flat_weighing_charges.sql).
3. **Update live business row to ARS GARDEN VEGETABLES** (either in **Settings → Business Profile** or via SQL):
   ```sql
   UPDATE public.businesses
   SET name = 'ARS GARDEN VEGETABLES', owner_name = 'Abishek',
       contact_number = '+919840788756', whatsapp_number = '+919840788756',
       address = 'Periyar Vegetable Market, Koyambedu, Chennai – 600092',
       is_demo = FALSE, updated_at = NOW()
   WHERE is_demo = TRUE OR name ILIKE '%Lasalgaon%';

   UPDATE public.business_settings
   SET shop_number = 'A-104', business_description = 'Onion & Potato Commission Agent',
       secondary_contact = '9884993328', gpay_number = '9840788756', updated_at = NOW();
   ```
4. **Commit & push to your PRIVATE GitHub repository:**
   ```powershell
   git add -A
   git commit -m "release: ARS Garden flat weighing charges (migration 0010), production ready"
   git push origin master
   ```
5. **Deploy on Vercel:**
   - Import the **private** GitHub repository into Vercel (commercial-use eligible plan).
   - Set all required env vars from Section 3.
   - Click **Deploy**.
6. **Configure Supabase Auth Redirect URLs:**
   - Supabase → Authentication → URL Configuration:
     - **Site URL:** `https://<your-vercel-domain>.vercel.app`
     - **Redirect URLs:** add `https://<your-vercel-domain>.vercel.app/**`
7. **Live HTTPS Acceptance Test (19-point check):**
   - Sign in → opens `/billing/onion` directly.
   - Test A: `5 sacks, 250 kg × ₹45 + ₹10 flat = ₹11,260`.
   - Test C: change `5 → 10 sacks` → weighing charge stays `₹10`.
   - Verify PNG shows `ARS GARDEN VEGETABLES`, `Weighing Charge: ₹10`, English-only, no demo text.
   - Verify local folder save, **Share on WhatsApp (`F9`) → `Ctrl+V` → Send**, and **Install App** (Edge/Chrome desktop shortcut & taskbar pin).

---

## 5. Gitignore & Security Verification
- `.gitignore` excludes `.env*`, `node_modules`, `.next`, `.vercel`, `*backup*.json`, and `TradeFlow Records/`.
- `SUPABASE_SERVICE_ROLE_KEY` is never exposed to browser components (`NEXT_PUBLIC_` is never used on secrets).
- Zero bill images uploaded to Supabase Storage.

---

## 6. Rollback Instructions
1. **Vercel frontend rollback:** Vercel → **Deployments** → click the previous working deployment → **Promote to Production** (takes ~5 seconds).
2. **Database safety:** Migration `0010` is strictly additive (no columns or rows deleted). Previous invoices retain their original totals and snapshots.

---

## 7. Remaining Limitations (Honest Disclosure)
- **Live Vercel URL & HTTPS test:** Not yet deployed from this sandbox — requires your private GitHub push + Vercel import + SQL execution of `0010`.
- **WhatsApp image attachment:** Official `wa.me` links open the exact customer chat with prefilled message; the owner presses **`Ctrl+V`** to paste the copied PNG and clicks **Send**.
- **Offline mode:** Local IndexedDB drafts save work offline; posting an authoritative invoice requires internet connectivity to Supabase.
