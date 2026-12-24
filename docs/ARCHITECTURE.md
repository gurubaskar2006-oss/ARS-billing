# TradeFlow — System Architecture

**Developed by 6th Civilians Corporation**

---

## 1. Architectural Overview

TradeFlow is built as a modular, tenant-aware **Next.js 16 (App Router)** full-stack application backed by **Supabase (PostgreSQL + Auth + Private Storage)** with a client-side **IndexedDB / Dexie.js** offline draft foundation and **React PDF** document generation.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        Browser / Mobile PWA                             │
│  Next.js App Router (RSC + Client Components) · Liquid Glass UI         │
│  React Hook Form + Zod · TanStack Query · Zustand · Dexie.js (Drafts)   │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ HTTPS (Server Actions / Route Handlers)
┌───────────────────────────────▼─────────────────────────────────────────┐
│                    Next.js Server Layer (Node.js)                       │
│  Auth & Tenant Guard · Zod Validation · Rate Limiting · Error Boundary  │
│  @react-pdf/renderer (Invoice / Receipt / Statement PDFs)               │
│  WhatsApp Provider Interface (Phase A WebShare / Phase B Cloud API)     │
└───────────┬───────────────────────────────────────────┬─────────────────┘
            │ Supabase SSR / Service Role (Server-only) │
┌───────────▼───────────────────────────┐   ┌───────────▼─────────────────┐
│      PostgreSQL (Supabase)            │   │  Supabase Private Storage   │
│  RLS Policies · Atomic RPCs           │   │  invoices / receipts / logos│
│  Append-only Ledger · Outbox          │   │  Signed URLs (short TTL)    │
└───────────────────────────────────────┘   └─────────────────────────────┘
```

---

## 2. Directory Structure

```
src/
├── app/
│   ├── (auth)/              # Login, signup, forgot-password, reset-password
│   ├── (onboarding)/        # First-time business setup wizard
│   ├── (dashboard)/         # Protected app routes (Overview, New Bill, Invoices, Customers, Payments, Products, Inventory, Reports, Settings)
│   └── api/                 # Route handlers (PDF download/generate, WhatsApp webhook/send, health, demo reset)
├── components/
│   ├── glass/               # Reusable 6th Civilians Liquid Glass Design System
│   ├── layout/              # Desktop GlassSidebar, TopBar, Mobile FloatingNavigation
│   ├── billing/             # Core 30-second billing engine components
│   ├── dashboard/           # Real DB-driven KPIs, charts, quick actions
│   ├── pdf/                 # @react-pdf/renderer templates (Invoice, Receipt, Statement)
│   └── shared/              # Domain helpers (CurrencyDisplay, PaymentStatus, CustomerAvatar, etc.)
├── lib/
│   ├── supabase/            # Browser, Server, Middleware, and Admin (server-only) clients
│   ├── db/                  # Dexie.js offline draft database & sync queue types
│   ├── financial/           # Pure integer-paise arithmetic, formatting, Indian mobile normalization
│   ├── whatsapp/            # Modular WhatsApp provider (Phase A + Phase B Cloud API)
│   ├── validators/          # Shared Zod schemas
│   └── auth/                # Server-side session & business membership guards
└── types/                   # Strict TypeScript domain & database types
```

---

## 3. Security Boundaries

- **No Service Role in Browser:** `SUPABASE_SERVICE_ROLE_KEY` is only ever read in server-only modules (`src/lib/supabase/admin.ts`) and never prefixed with `NEXT_PUBLIC_`.
- **Server-Side Tenant Resolution:** Business ID is derived from `business_members` for `auth.uid()`, never trusted blindly from client payloads.
- **PostgreSQL RLS:** Every tenant-owned table enforces `business_id IN (SELECT business_id FROM business_members WHERE user_id = auth.uid())`.
- **Private Storage:** Generated PDFs are stored in a private `documents` bucket and served via authenticated API route or short-lived signed URLs.
- **Idempotency:** All financial mutations require a client-generated `idempotency_key` checked atomically in PostgreSQL.
