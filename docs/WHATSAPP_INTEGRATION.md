# TradeFlow — WhatsApp Integration Architecture

## Phase A — Functional Manual Sharing (MVP Default)

Works with zero WhatsApp Business API credentials:
1. Generate and persist the PDF invoice/receipt in private Supabase Storage.
2. Download the PDF or fetch it as a `File` object (`application/pdf`).
3. Check `navigator.canShare({ files: [pdfFile] })`:
   - **Supported (Android/iOS mobile browsers):** Invoke `navigator.share({ files: [pdfFile], title, text })` so the owner picks WhatsApp directly from the native share sheet with the PDF attached.
   - **Unsupported (Desktop browsers):** Trigger PDF download + open `https://wa.me/<normalizedPhone>?text=<encodedSummary>` in a new tab, and display clear 2-step attachment instructions.
4. **Honesty Rule:** Never mark a message as `delivered` or claim `wa.me` attaches a PDF automatically.

---

## Phase B — Official WhatsApp Cloud API (Modular Boundary)

Implemented behind `WhatsAppProvider` (`src/lib/whatsapp/provider.ts`):
- `uploadMedia(pdfBuffer, filename)` → Meta Media ID
- `sendTemplateDocumentMessage({ to, templateName, mediaId, filename, variables })`
- `verifyWebhookSignature(rawBody, signatureHeader)` (HMAC-SHA256 using `WHATSAPP_APP_SECRET`)
- `processOutbox()` for durable retries without rolling back saved invoices.
- Automatically disabled when `WHATSAPP_ACCESS_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID` are unconfigured.
