# ARS Garden Billing — Client Installation Guide (Windows Desktop PWA)

**Application:** ARS Garden Billing (`ARS Billing`)  
**Client Business:** ARS GARDEN VEGETABLES, Shop No. A-104, Periyar Vegetable Market, Koyambedu, Chennai – 600092  
**Developed by:** 6TH CIVILIANS  

This guide explains how to install **ARS Garden Billing** on a Windows computer so the shop owner can open it straight from the **Desktop** or **Taskbar** in its own clean window — no browser address bar or typing URLs.

---

## 1. Production Deployment Requirements
Before installing on the client's shop PC, the production app must be deployed to an **HTTPS** URL (for example, Vercel, Cloudflare, or your chosen hosting provider) with:
- All 7 Supabase migrations applied (`0001` through `0007_ars_garden_weight_billing.sql`).
- Environment variables configured (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).
- HTTPS enabled (required for **PWA Installation**, **Service Worker**, and the **File System Access API** local bill folder).

> **Note:** On `localhost`, Chrome/Edge allows local testing, but the shop PC must use the live HTTPS production URL.

---

## 2. Install on Windows (Google Chrome or Microsoft Edge)

### Option A — Microsoft Edge (Recommended for Windows)
1. Open the live HTTPS URL in **Microsoft Edge**.
2. Sign in with the owner's email and password.
3. Click **Install App** in the top bar of the software (or click the **App available** icon at the right edge of the address bar, or open `•••` → **Apps** → **Install ARS Garden Billing**).
4. Click **Install**.
5. The software will open immediately in its own **standalone window** with the maroon **ARS Billing** icon and no browser address bar.

### Option B — Google Chrome
1. Open the live HTTPS URL in **Google Chrome**.
2. Sign in with the owner's email and password.
3. Click **Install App** in the top bar (or click the **Install** icon at the right edge of the address bar, or `⋮` → **Cast, save, and share** → **Install page as app...**).
4. Click **Install**.
5. The app launches in its own standalone window.

---

## 3. Desktop Shortcut Creation
During installation, Chrome/Edge asks if you want to create a Desktop shortcut. If you skipped it:
1. Open **ARS Garden Billing**.
2. In Chrome/Edge, go to `chrome://apps` or `edge://apps`.
3. Right-click **ARS Garden Billing** → **Create shortcuts** → check **Desktop** → **Create**.

---

## 4. Pin to the Windows Taskbar
1. Open **ARS Garden Billing** from the Desktop shortcut.
2. When the maroon **ARS** icon appears on the Windows taskbar at the bottom:
   - Right-click the **ARS** icon on the taskbar.
   - Click **Pin to taskbar**.
3. From now on, one click on the taskbar opens the billing screen directly.

---

## 5. Optional: Open Automatically When Windows Starts
1. Press **`Win + R`** on the keyboard.
2. Type `shell:startup` and press **Enter** — the Windows Startup folder opens.
3. Copy your **ARS Garden Billing** Desktop shortcut and **paste** it into that Startup folder.
4. *(Alternative in Edge)* Open **ARS Garden Billing** → click `•••` (top right) → **App settings** → turn on **Start app when you sign in**.

---

## 6. Client Account Setup
1. Sign in with the owner's Supabase email and password.
2. After signing in, the software opens **Onion Billing** directly — no dashboard clutter.
3. Open **Settings** once to verify:
   - Business name: `ARS GARDEN VEGETABLES`
   - Shop number: `A-104`
   - Address: `Periyar Vegetable Market, Koyambedu, Chennai – 600092`
   - Primary contact: `9840788756` | Secondary contact: `9884993328`
   - G-Pay number: `9840788756`
4. Open **Onion Billing → Update Daily Prices** and enter today's `₹/kg` prices for:
   - **Small Onion** (சின்ன வெங்காயம்)
   - **Medium Onion** (நடுத்தர வெங்காயம்)
   - **Large Onion** (பெரிய வெங்காயம்)

---

## 7. Local Bill Folder Setup (Zero Cloud Image Cost)
Generated bill PNG images are saved **directly on the shop PC** — never uploaded to Supabase Storage.

1. Open **Settings → Bill Storage (Zero Cloud Image Cost)**.
2. Click **Choose Bill Folder**.
3. Select your preferred folder (for example, `Documents\ARS Bills`).
4. Click **Allow** when Windows/Chrome/Edge asks for permission to view and save files in that folder.
5. Check **Automatic Save Bill Image to selected local folder after saving a bill**.
6. Click **Test Folder Access** to confirm it shows **Connected**.

Bills are automatically organized as:
```text
<Selected Folder>/TradeFlow Records/
  2026/
    12-December/
      Onion Bills/
        Ramesh_26-12-2026_02-17-13-PM_ON-000002.png
      Function Bills/
      Payment Receipts/
      Database Backups/
```

> **Important:** After restarting the PC or browser, Chrome/Edge may ask you to click once to re-grant folder permission. If permission is not granted yet, the bill transaction is **still safely saved in the database** and you can click **Retry** or use **Download PNG** without creating a duplicate bill.

---

## 8. Google Drive for Desktop Setup (Optional Cloud Sync)
1. Install **Google Drive for desktop** on the Windows PC and sign in to the owner's Google account.
2. Wait until Google Drive appears as a folder/drive (for example, `G:\My Drive\`).
3. Create a folder named `ARS Garden Records` inside Google Drive.
4. In **ARS Garden Billing → Settings → Bill Storage**, click **Change Folder** and select `G:\My Drive\ARS Garden Records`.
5. Google Drive synchronizes saved PNGs and backups in the background independently. *(The billing app only confirms local saving; it does not verify Google Drive upload completion.)*

---

## 9. How Software Updates Work
- When a new version of ARS Garden Billing is deployed, the app downloads it quietly in the background.
- **It will NEVER reload the screen while you are typing a bill.**
- Once the update is ready, a small banner appears at the bottom: **"New version ready — Finish your current bill first, then tap Update Now."**
- Finish saving your current bill, then click **Update Now**.

---

## 10. Backup & Recovery Instructions
1. Open **Settings → Database Backup & Restore**.
2. Click **Download Backup** (or save it into `TradeFlow Records/YYYY/MM-Month/Database Backups/`).
3. Keep regular backups (weekly recommended) in Google Drive or an external USB drive.
4. To restore a backup on a new or recovered setup:
   - Select the `.json` backup file in **Restore Backup**.
   - Review the **dry-run validation summary** (record counts & business ownership check).
   - Confirm only after verifying the preview.

---

## 11. Troubleshooting

| Problem | Fix |
|---|---|
| **Install App button is missing** | Ensure you are using **Chrome or Edge** on an **HTTPS** URL and that the app is not already installed. Check the browser address bar install icon or `••• → Apps`. |
| **Folder shows "Permission Required" after restart** | Open **Settings → Bill Storage → Test Folder Access** and click **Allow** when prompted. Existing saved bills are unaffected. |
| **Offline banner appears** | Keep using the app to save a **local draft** (clearly marked as unsynchronized). Once internet returns, open **Old Bills** and click **Post Draft Now**. |
| **WhatsApp did not attach the image automatically** | On Windows desktop, `wa.me` links open the chat only. Click **Copy Bill Image** (then press `Ctrl+V` in WhatsApp) or attach the saved PNG from your bill folder. |
| **App shows old screen after update** | Click **Update Now** on the bottom banner, or close and reopen the app window twice. |
| **Forgot password** | Click **Forgot password?** on the Sign In screen to send a reset link to the owner's email. |
