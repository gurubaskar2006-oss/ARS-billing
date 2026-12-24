# TradeFlow — Implementation Plan & Status

## Phase 1 — Foundation
- [ ] Initialize Next.js 16 + TypeScript + Tailwind CSS v4 + pnpm
- [ ] Install core dependencies (Supabase, Radix/shadcn, Framer Motion, Lucide, RHF, Zod, TanStack Query, Zustand, React PDF, Recharts, Dexie, Vitest, Playwright)
- [ ] Create documentation suite
- [ ] Create PostgreSQL schema migrations & RLS policies
- [ ] Implement Supabase Auth & Onboarding Wizard
- [ ] Build 6th Civilians Liquid Glass Design System & Responsive Navigation

## Phase 2 — Core Business Functionality
- [ ] Products & Dynamic Pricing + Price History
- [ ] Customer Management + Normalized Mobile + Append-only Ledger
- [ ] Core 30-second Billing Engine + Atomic RPC
- [ ] Separate Payment Collection

## Phase 3 — Documents & Inventory
- [ ] React PDF Invoice, Payment Receipt, Customer Statement
- [ ] Private Storage + Signed/Authenticated PDF delivery
- [ ] WhatsApp Phase A (Web Share + `wa.me` fallback) + Phase B Provider Boundary
- [ ] Inventory Management + Stock Movements + Low-Stock Alerts

## Phase 4 — Business Overview
- [ ] Real DB-driven Dashboard + Charts + Quick Actions
- [ ] Invoice History + Cancellation Reversals
- [ ] Reports (Sales, Payments, Outstanding, Inventory) + CSV/PDF Export
- [ ] Business Settings + Demo Mode & Reset

## Phase 5 — Quality & Refinement
- [ ] PWA Manifest + Service Worker + Offline Drafts (Dexie.js)
- [ ] Vitest unit & integration tests (all 15 mandatory scenarios)
- [ ] Playwright E2E tests & Browser-based visual verification (1440, 1280, 768, 390, light/dark)

## Phase 6 — Deployment Readiness
- [ ] `.env.example`, Deployment, Testing, Backup & Recovery docs
- [ ] `tsc --noEmit`, `eslint`, `vitest run`, `pnpm build`
