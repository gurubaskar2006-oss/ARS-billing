# TradeFlow — Intelligent Wholesale Billing & Business Management System

**Developed by 6th Civilians Corporation**

TradeFlow is a modern, mobile-first wholesale billing, customer credit ledger, inventory, and PDF invoicing platform built initially for fresh onion wholesale merchants in India (`INR ₹`, `Asia/Kolkata`), with a modular architecture ready for other wholesale verticals.

## Tech Stack
- **Framework:** Next.js 16 (App Router) + TypeScript (Strict)
- **Styling & UI:** Tailwind CSS v4 + Radix UI / shadcn primitives + Framer Motion + Lucide Icons
- **Backend & Auth:** PostgreSQL + Supabase Auth + Private Supabase Storage + Row Level Security (RLS)
- **Forms & State:** React Hook Form + Zod + TanStack Query + Zustand
- **Documents & Charts:** `@react-pdf/renderer` + Recharts
- **Offline & PWA:** IndexedDB (Dexie.js) + Service Worker + Web App Manifest
- **Testing:** Vitest + Playwright

## Getting Started

1. Install dependencies:
   ```bash
   pnpm install
   ```
2. Copy `.env.example` to `.env.local` and configure your Supabase credentials.
3. Apply database migrations in `supabase/migrations/` (`0001_initial_schema.sql`, `0002_rpc_functions.sql`, `0003_storage_and_rls.sql`).
4. Seed demo data (optional):
   ```bash
   pnpm seed:demo
   ```
5. Start the development server:
   ```bash
   pnpm dev
   ```

## Documentation
- [Product Requirements](docs/PRODUCT_REQUIREMENTS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [Financial Logic](docs/FINANCIAL_LOGIC.md)
- [Design System](docs/DESIGN_SYSTEM.md)
- [WhatsApp Integration](docs/WHATSAPP_INTEGRATION.md)
- [Deployment & Recovery](docs/DEPLOYMENT.md)
- [Testing Strategy](docs/TESTING.md)
