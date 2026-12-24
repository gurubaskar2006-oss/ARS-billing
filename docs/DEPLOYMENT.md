# TradeFlow — Deployment, Backup & Recovery Guide

## 1. Environment Variables

Copy `.env.example` to `.env.local` for local development or configure in Vercel Project Settings:

- `NEXT_PUBLIC_SUPABASE_URL`: Your Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Supabase anon/public key
- `SUPABASE_SERVICE_ROLE_KEY`: **Server-only** service role key (never expose to client)
- `NEXT_PUBLIC_APP_URL`: Canonical app URL (e.g. `https://tradeflow.example.com`)
- `NEXT_PUBLIC_DEMO_MODE`: `"true"` for demo deployments, `"false"` for production
- `DEMO_RESET_SECRET`: Secret token protecting `/api/demo/reset`
- `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`: Optional Phase B Cloud API credentials

---

## 2. Authentication Provider Hardening (Private Single-Business)

Because this is a bespoke single-client deployment:
1. In **Supabase Dashboard → Authentication → Providers → Email**, disable **"Allow new users to sign up"** (`Enable Signups = OFF`) so public account registration is blocked at the provider level.
2. Provision the owner account via Supabase Dashboard or an admin script using `SUPABASE_SERVICE_ROLE_KEY`.
3. Optionally set `NEXT_PUBLIC_BUSINESS_ID` in `.env.local` / Vercel to lock the deployment to the client's authorized business UUID.

---

## 3. Database Setup & Migrations

Run migrations in order against your Supabase PostgreSQL instance (`supabase/migrations/0001_initial_schema.sql`, `0002_rpc_functions.sql`, `0003_storage_and_rls.sql`) via Supabase SQL Editor or `npx supabase db push`.

Create private storage bucket `documents` (configured in `0003_storage_and_rls.sql`).

---

## 3. Demo Seed & Reset

```bash
pnpm seed:demo
```

To reset demo data in a demo environment, use the UI **Reset Demo Data** button (only active when `NEXT_PUBLIC_DEMO_MODE=true` and `businesses.is_demo = true`). Production businesses are never affected.

---

## 4. Vercel Deployment

1. Connect repository to Vercel.
2. Set Install Command: `pnpm install`, Build Command: `pnpm build`.
3. Add environment variables.
4. Deploy.

---

## 5. Backup & Recovery

- **Supabase Point-in-Time Recovery (PITR) / Daily Backups:** Enable automated daily PostgreSQL backups in Supabase Dashboard.
- **Logical Export:** Use the in-app **Reports → Export CSV** and **Settings → Export Business Data (JSON)** for portable backups of customers, ledger, invoices, and products.
- **Private Storage:** Periodically sync the `documents` bucket using `supabase storage` CLI or S3-compatible backup.
