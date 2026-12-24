# TradeFlow — Product Requirements Document

**Product:** TradeFlow (Intelligent Wholesale Billing & Business Management System)  
**Vendor:** 6th Civilians Corporation  
**Initial Vertical:** Fresh Onion Wholesale Merchant (India)  
**Locale / Currency / Timezone:** English · INR (`₹`) · `Asia/Kolkata`

---

## 1. Executive Summary

TradeFlow is a mobile-first, responsive, production-oriented wholesale billing and business management web application. It replaces manual paper/WhatsApp-note bookkeeping for fresh onion wholesalers who sell by the **sack** (Small, Medium, Large Onion Sacks), experience **intraday price fluctuations**, negotiate **customer-specific rates**, and operate on **running customer credit** (carry-forward balances).

---

## 2. Core User Persona

- **Wholesale Business Owner (Primary MVP Role):** Limited experience with complex ERP software. Needs to create an invoice in ~30 seconds, often one-handed on a mobile phone in a busy mandi/market, update daily sack prices multiple times a day, track who owes money, record standalone payments, and share PDF invoices via WhatsApp.
- **Future Roles (Architecture Ready):** Manager, Billing Clerk, Viewer.

---

## 3. Functional Scope

1. **Authentication & Onboarding:** Supabase Auth (login, logout, password reset, protected routes) + First-time business setup wizard (business info, logo, invoice/receipt prefix, optional GSTIN/tax config).
2. **Dashboard:** Real-time metrics derived from posted transactions — Today's sales, Today's cash collections, Total receivables, Today's invoice count, Sacks sold today, Available inventory, Customers with outstanding balances, Current onion prices, Sales & Collection charts, Low-stock alerts, Quick actions.
3. **Products & Dynamic Pricing:** 3 initial sack categories (Small, Medium, Large Onion Sack), instant single or bulk price updates, full `product_price_history` audit trail, historical invoice price immutability, optional customer-specific preferred prices.
4. **Customer Management & Ledger:** Normalized Indian mobile numbers (`+91...`), duplicate detection warnings, append-only `customer_ledger` (no silent balance overwrites), opening balance import with audit trail, customer profile with lifetime stats, purchase/payment history, statement PDF.
5. **Core Billing Engine:** 1-hand mobile-friendly workflow, customer autocomplete + inline quick-create, automatic retrieval of previous outstanding/advance, sack selection, quantity & negotiated price override, exact integer-paise/decimal arithmetic on server, atomic PostgreSQL transaction (`create_invoice_tx`), idempotency key protection, PDF generation, WhatsApp sharing.
6. **Separate Payment Collection:** Receive Cash / UPI / Bank Transfer / Other payments independent of invoicing, partial & advance payments, atomic `record_payment_tx`, PDF Payment Receipt + WhatsApp sharing.
7. **Inventory Management:** Per-product sack tracking, opening stock, stock received, automatic sale deduction, sale reversal on cancellation, damaged/spoiled/manual adjustments, configurable low-stock thresholds, optional per-product tracking toggle.
8. **Invoice Management:** Search & filter, Draft / Posted / Cancelled states, account-level vs invoice-level settlement clarity, immutable posted invoices, authorized cancellation with reason + financial & stock reversal.
9. **Reports & Analytics:** Sales, Payments, Outstanding Receivables/Advances, Inventory Movements, CSV & PDF exports.
10. **WhatsApp Integration:** Phase A (Web Share API PDF file sharing + `wa.me` prefilled summary fallback + desktop manual attachment guide); Phase B (modular Cloud API provider interface, outbox queue, webhook verification, safe retries).
11. **PWA & Offline Foundation:** Installable PWA, service worker for static shell, online/offline indicator, IndexedDB (Dexie.js) local unsynchronized invoice drafts.
