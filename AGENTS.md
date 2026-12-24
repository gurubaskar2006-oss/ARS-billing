# AGENTS.md — TradeFlow Development Guidelines

**Product:** TradeFlow (6th Civilians Corporation)

## Core Engineering Rules
1. **Financial Precision:** Never use floating-point arithmetic for INR amounts. Use integer paise (`BIGINT` in PostgreSQL, `number` integer paise in TypeScript).
2. **Server Authority:** Client-side totals are previews only. Authoritative balances, invoice numbers, and ledger entries are computed inside atomic PostgreSQL RPC functions (`create_invoice_tx`, `record_payment_tx`, `cancel_invoice_tx`).
3. **Append-Only Ledger:** Never delete or mutate posted financial transactions. Use reversals or authorized adjustment entries.
4. **Security:** Never expose `SUPABASE_SERVICE_ROLE_KEY` to the browser. Always enforce RLS and server-side business membership checks.
5. **WhatsApp Honesty:** Never claim `wa.me` automatically attaches PDFs or mark messages as delivered when only a share sheet was opened.
6. **Offline Honesty:** Offline drafts in IndexedDB (Dexie.js) are unsynchronized drafts only; never assign an authoritative invoice number offline.
7. **Design System:** Use the 6th Civilians Liquid Glass components in `src/components/glass/` with CSS variables, `prefers-reduced-motion` support, and 44px minimum mobile touch targets.
8. **Verification:** Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` after changes.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
