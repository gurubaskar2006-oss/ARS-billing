# ARS Garden Billing — WhatsApp Delivery & Bill Identity Correction Report

**Date:** 28 December 2026  
**Scope:** Replace generic Windows Share menu with direct customer WhatsApp chat + automatic PNG clipboard copy, fix Tamil customer label overlap on ARS Garden bill PNG, add ARS Garden profile fields to Settings, and assess official WhatsApp Business Cloud API.

---

## 1. Root Causes Fixed

| Issue | Root Cause | Fix Applied |
|---|---|---|
| **Windows native Share menu popped up** | `BillImagePreviewDialog.tsx` called `shareImagesViaWebShare()` (`navigator.share()`) FIRST inside `handleShareWhatsApp()` | Removed `navigator.share()` completely from the primary **Share on WhatsApp** button and **`F9`** shortcut. Moved it under a secondary **More Sharing Options** button. |
| **Customer had to be searched manually in WhatsApp** | `navigator.share()` cannot target a specific phone number | Primary **Share on WhatsApp** (and `F9`) now normalizes the stored customer phone number (`+91` for 10-digit Indian numbers, preserving valid international numbers), copies the actual `image/png` Blob via `ClipboardItem`, and opens the exact `https://wa.me/<digits>?text=...` chat directly. |
| **Missing customer phone** | No quick inline edit flow inside completion modal | Added inline **Add Customer WhatsApp Number** dialog that persists via `PATCH /api/customers/[id]` (when `customerId` is passed) and opens the direct chat immediately. |
| **Customer name overlapped Tamil label** | `drawArsGardenHeader` used hardcoded `padX + 240` while `'To / வாடிக்கையாளர்:'` rendered wider in Tamil | Replaced with dynamic `ctx.measureText(custLabel).width + 18`, right-aligned Bill No/Date width measurement, and clean 2-line wrapping for long customer names. |
| **Bill showed `Lasalgaon Fresh Onion Co. (Demo)` / Nashik** | Live Supabase `businesses` & `business_settings` rows still contain the initial demo seed record; Settings UI also lacked inputs for `shop_number`, `business_description`, `secondary_contact`, `gpay_number` | Added all 4 ARS Garden fields to [`schemas.ts`](src/lib/validators/schemas.ts), [`/api/settings/route.ts`](src/app/api/settings/route.ts), and [`SettingsClient.tsx`](src/components/settings/SettingsClient.tsx). Historical invoice snapshots remain untouched. |

---

## 2. How to Update Live Database from Demo to ARS GARDEN VEGETABLES

Run **either** via **Settings → Business Profile** in the app, **or** once in your Supabase **SQL Editor** (after applying migrations `0007` and `0008`):

```sql
-- Update your authenticated business row (replace WHERE clause if you have multiple businesses)
UPDATE public.businesses
SET
  name = 'ARS GARDEN VEGETABLES',
  owner_name = 'Abishek',
  contact_number = '+919840788756',
  whatsapp_number = '+919840788756',
  address = 'Periyar Vegetable Market, Koyambedu, Chennai – 600092',
  is_demo = FALSE,
  updated_at = NOW()
WHERE is_demo = TRUE OR name ILIKE '%Lasalgaon%';

UPDATE public.business_settings
SET
  shop_number = 'A-104',
  business_description = 'Onion & Potato Commission Agent',
  secondary_contact = '9884993328',
  gpay_number = '9840788756',
  updated_at = NOW();
```

> **Historical integrity:** Existing posted invoices preserve their original `business_*_snapshot` values and are **not** silently rewritten. Every **new** invoice created after this update will display `ARS GARDEN VEGETABLES`, the `ARS` maroon emblem, `A-104`, both contact numbers, and `G-Pay: 98407 88756`.

---

## 3. Official WhatsApp Business Cloud API Assessment (Future Option)

> **Status:** Assessment only — **not implemented** (requires client approval and recurring Meta API costs). No unofficial libraries, DOM injection, or browser automation used.

| Requirement | Details |
|---|---|
| **Business Account** | Requires a verified **Meta Business Manager** account linked to a **WhatsApp Business Account (WABA)**. |
| **Sender Phone Number** | Needs a dedicated phone number able to receive an OTP (SMS/voice). |
| **Existing WhatsApp Business Number** | A number currently active on the regular WhatsApp / WhatsApp Business mobile app **cannot** simultaneously stay on the app after migrating to Cloud API (unless using Meta's eligible Coexistence onboarding where supported). |
| **Customer Consent** | Businesses must collect opt-in permission from customers to send invoices/receipts via WhatsApp. |
| **Message Templates** | Business-initiated invoice messages outside the 24-hour customer service window require a pre-approved **Utility Template** (e.g., header = `IMAGE`, body = customer name, bill no, total, received, balance). |
| **Image Media Upload** | Server uploads PNG via `POST /{phone_number_id}/media`, receives a `media_id`, then sends `POST /{phone_number_id}/messages` with the template referencing `media_id`. |
| **Messaging Charges** | Meta charges per delivered template conversation/message by recipient country (India Utility messages incur per-message Meta fees, though free-tier service windows may apply). |
| **Delivery Status Tracking** | Supported via Meta **webhooks** (`sent`, `delivered`, `read`, `failed`) routed to `/api/whatsapp/webhook`. |

---

## 4. Verification Results

| Check | Command | Result |
|---|---|---|
| TypeScript strict check | `.\node_modules\.bin\tsc.cmd --noEmit` | **PASS** (0 errors) |
| ESLint | `.\node_modules\.bin\eslint.cmd src tests` | **PASS** (0 errors, 0 warnings) |
| Vitest suite (10 files, 57 tests) | `.\node_modules\.bin\vitest.cmd run` | **PASS** (57/57 passed) |
| Next.js production build | `.\node_modules\.bin\next.cmd build` | **PASS** (33/33 routes compiled) |
| Interactive Windows Chrome/Edge & PWA test | Manual | **Not executed here** — verify live `wa.me` chat + `Ctrl+V` paste after updating Settings / DB |

---

## 5. Remaining Limitations
1. **`wa.me` cannot auto-attach images:** Official click-to-chat URLs only open the customer chat and prefill text. The owner presses **`Ctrl+V`** to paste the copied PNG and clicks **Send**.
2. **Clipboard API permission:** Requires HTTPS (or `localhost`) and browser clipboard support; if denied, the app transparently falls back to PNG download + manual attach instructions.
3. **Live database demo row:** Updating `businesses` and `business_settings` in Supabase is required so newly created bills stop displaying `Lasalgaon Fresh Onion Co. (Demo)`.
