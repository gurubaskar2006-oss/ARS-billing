# POS_USABILITY_VERIFICATION.md — Fast POS Billing & Digital Delivery Report

**Date:** 26 December 2026  
**Product:** TradeFlow — Onion Wholesale & Marriage/Function Billing Software (6th Civilians Corporation)

---

## 1. Automated Verification Evidence (Executed Live)

| Check | Command | Result | Evidence |
| :--- | :--- | :--- | :--- |
| TypeScript Strict Check | `.\node_modules\.bin\tsc.cmd --noEmit` | **PASS** | Exit code 0, **0 errors** |
| ESLint Full Repo | `.\node_modules\.bin\eslint.cmd src tests` | **PASS** | Exit code 0, **0 errors, 0 warnings** |
| Vitest Test Suite | `.\node_modules\.bin\vitest.cmd run` | **PASS** | **5 / 5 files passed, 29 / 29 tests passed** (`financial-scenarios`: 11, `bilingual-and-function-orders`: 6, `pos-usability`: 5, `delivery-sprint`: 4, `pdf-and-offline`: 3) |
| Production Build | `.\node_modules\.bin\next.cmd build` | **PASS** | Exit code 0, **33 / 33 routes generated** (compiled in 2.0s) |

---

## 2. Modified & Created Files
- **`src/lib/billing/filename.ts`** *(new)* — Exact `CustomerName_DD-MM-YYYY_hh-mm-ss-AM-PM_InvoiceNumber.png` formatter in `Asia/Kolkata`, Windows-safe sanitization preserving Tamil Unicode, `maskPhoneNumber()`, and `formatUnitLabel()`.
- **`src/lib/billing/bill-image.ts`** — Dynamic compact height calculation (`computeOnionBillCanvasHeight`) eliminating dead blank gap on Onion bills, `buildBillFilename()` integration, consistent unit capitalization (`5 Sack`, `2.5 Kg`), and truncation guards. Traditional 2480 × 3508 A4 two-column Function Bill layout preserved.
- **`src/components/billing/BillImagePreviewDialog.tsx`** — Compact Bill Completion dialog fitting on screen without scrolling; shows invoice #, masked customer phone, Total/Received/Pending summary, honest local save states (`Saving bill image...`, `Saved to local folder`, `Folder permission required`, `Local save failed — Retry`), 3 prominent buttons (`Share on WhatsApp [F9]`, `New Bill`, `View Bill` with zoom), Clipboard **Copy Image** (`Ctrl+V` into WhatsApp Desktop/Web), secondary **Save PNG / Print / Optional PDF**, and `F9` / `Ctrl+Enter` / `Escape` shortcuts.
- **`src/components/billing/OnionBillClient.tsx`** — 3 prominent quick-select onion sack cards (**Small / Medium / Large**) mapped dynamically to actual DB products with Tamil name & live rate (shows `Custom` badge when customer-specific price applies), `-` / `+` quantity buttons + direct typing, recent customer chips, masked phone + inline **Add Phone** modal, and optional keyboard shortcuts (`F2`, `F4`, `F6`, `F8`).
- **`src/components/billing/PaymentDetailsPanel.tsx`** — Added `id="payment-received-input"` and `[F6]` shortcut hint on Payment Received.
- **`src/components/billing/FunctionSheetRow.tsx` & `src/app/globals.css`** — Fixed Tailwind v4 `@custom-variant dark` contrast bug, removed number-input spinners, switched Qty/Rate to decimal-sanitized text inputs, and made Units typeable with `<datalist>`.
- **`tests/pos-usability.test.ts`** *(new)* — 5 unit tests covering exact IST filename example (`Ramesh_26-12-2026_02-17-13-PM_ON-000002.png`), Tamil Unicode filename preservation, phone masking, unit capitalization, and compact dynamic canvas height.

---

## 3. Billing Workflow & Time Analysis (3-Product Onion Bill)

| Step | Before POS Upgrade | After POS Upgrade |
| :--- | :--- | :--- |
| Select customer | Search box → click dropdown result (~6–8s) | Recent chip or `F2` → click (~2s) |
| Add 3 onion sacks | Add row → open `<select>` dropdown × 3 → click quantity (~14–18s) | Tap 3 quick-select cards (`F4`), type qty / `+` / `-` (~5–7s) |
| Record payment | Scroll → type amount (~5s) | `F6` → tap **Full Payment** / **No Payment** or type (~2s) |
| Save & save PNG | Click Save → scroll modal → click Save Image → Share (~10s) | `F8` → auto-saves PNG locally → `F9` opens WhatsApp with copied image (~2–3s) |
| **Estimated Operator Time** | **~35–41 seconds** | **~11–14 seconds** *(excluding network latency & manual WhatsApp paste/send)* |

---

## 4. Honest Status of Interactive / Live Checks

| Scenario | Status | Notes |
| :--- | :--- | :--- |
| IST filename formatting (`Ramesh_26-12-2026_02-17-13-PM_ON-000002.png`) | **PASS (Unit Tested)** | Verified in `tests/pos-usability.test.ts` |
| Tamil Unicode filename preservation | **PASS (Unit Tested)** | Verified with `ரமேஷ் கடை` → `ரமேஷ்_கடை_...` |
| Phone masking & unit capitalization | **PASS (Unit Tested)** | Verified in `tests/pos-usability.test.ts` |
| Compact dynamic Onion bill PNG height | **PASS (Unit Tested)** | 1-item < 900px, 3-item < 1150px (down from fixed 1800px) |
| Financial / ledger / cancellation / idempotency | **PASS (Unit Tested)** | 11/11 in `financial-scenarios.test.ts` |
| Marriage 80-row sheet regression | **PASS (Unit Tested)** | 6/6 in `bilingual-and-function-orders.test.ts` |
| Browser File System Access API folder persistence & restart | **Pending Human Browser Check** | Requires interactive Chrome/Edge desktop session |
| Clipboard `image/png` paste into WhatsApp Web/Desktop | **Pending Human Browser Check** | Implemented via `ClipboardItem`; falls back cleanly to download |
| Actual live 3-product operator timing measurement | **Pending Human Walkthrough** | Estimates above are step-by-step projections, not stopwatch logs |
| Visual sign-off on 80-item Function PNG vs. paper bill | **Awaiting Client Photo** | Reference image has not been attached to the workspace |

---

## 5. Remaining Limitations
1. **Desktop WhatsApp Attachment:** Browser security forbids `wa.me` links from auto-attaching local PNG files. On desktop, the app copies the PNG to the clipboard (when supported) and/or downloads it, then opens the exact customer chat with clear paste/attach instructions.
2. **File System Access API:** Automatic saving to a chosen local or Google Drive for desktop folder requires **Google Chrome** or **Microsoft Edge** on desktop (HTTPS or `localhost`). Other browsers fall back to standard manual PNG download.
3. **No Silent Printing:** Printing uses the standard browser print dialog via **Print** inside secondary actions.
