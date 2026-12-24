# CLIENT_SETUP_GUIDE.md — Simple Owner Guide

**Software:** Wholesale Onion & Marriage/Function Billing Software  
**Developed by:** 6th Civilians Corporation

---

## 1. Opening the Software & Logging In
1. Open the app URL in **Google Chrome** or **Microsoft Edge** (recommended on Windows laptop/desktop).
2. Sign in with your authorized owner email and password.
3. After signing in, you open **Onion Billing** directly so you can start billing right away.
4. Use the left sidebar to switch anytime between:
   - **Onion Billing (வெங்காயம் பில்)** — Regular wholesale onion sack sales
   - **Function Orders (விசேஷ ஆர்டர்கள்)** — Preloaded 80-item vegetable & fruit sheet
   - **Billing Home (பில் முகப்பு)** — Two big cards view
   - **Old Bills (பழைய பில்கள்)** — Past Onion & Function bills
   - **Customers (வாடிக்கையாளர்கள்)** — Customer accounts & balances
   - **Payments (பண வரவு)** — Collect pending payments
   - **Settings (அமைப்புகள்)** — Shop info, Tamil Mode, Bill Folder & Backups

### Switching Between English & Tamil Mode
- Click the **`தமிழ்` / `EN`** button in the top bar (next to the Light/Dark theme icon) to switch the entire app between **English** and **Tamil + familiar English** instantly.
- You can also switch inside **Settings → App Language / மொழி**.

---

## 2. How to Create an Onion Bill
1. Open **Onion Billing**.
2. Search and select a customer (or tap **Quick Add Customer** — phone number is optional for one-time bills).
3. Select the **Onion Variety** (e.g., Small/Medium/Large Onion Sack), **Unit / Size**, **Qty**, and **Rate (₹)**.
   - You can change the rate right on the bill for any customer — it does **not** change your master price.
   - Tick **Remember this rate for customer** if you want the app to suggest that rate next time.
4. In **Payment Details** (always visible):
   - Tap **Full Payment** if paid completely,
   - Tap **No Payment (Unpaid)** if sold on credit, or
   - Enter any partial **Amount Received** and choose Cash / UPI / Bank Transfer.
5. Click **Save & Share Bill**. A crisp PNG bill image opens immediately.

---

## 3. How to Create a Marriage & Function Order
1. Open **Function Orders** in the sidebar.
2. All **80 predefined products** are already loaded — you do **not** need to search or add items one by one!
3. Select or add a customer. (Function name, date, and hall location are optional under **Function Details**.)
4. Simply type **Qty** (and adjust **Rate** if needed) on the items ordered.
   - Blank rows are automatically skipped and never saved.
   - Green-highlighted rows are included in the bill.
   - Use tabs (**All 80**, **Vegetables 1–52**, **Chinese 53–71**, **Fruits 72–80**, **Selected Only**) — switching tabs never clears entered values.
   - For items not in the 80-item list, click **Add Extra Product**.
5. Record **Payment Details** and click **Save & Share Bill**.
6. A traditional **2480 × 3508 A4 two-column PNG bill** is generated with all 80 rows (blank for unpurchased items) and your payment totals at the bottom.

---

## 4. Changing Daily Prices
1. Open **Management → Products & Rates**.
2. Update the rate beside any onion sack or vegetable/fruit.
3. Click **Save Shown Rates**.
4. Old bills are **never** altered — they always keep the original price charged on that day.

---

## 5. Recording Separate Customer Payments & Pending Balances
1. Open **Payments**.
2. Choose the customer (you'll see their live pending balance).
3. Enter the amount received and payment method (Cash, UPI, Bank Transfer).
4. Click **Record Payment**. A receipt number (`PAY-YYYY-####`) is created and the customer's balance updates automatically.

---

## 6. Saving Bill Images Locally & Google Drive for Desktop
No bill images are stored in paid cloud database storage — they are created on your computer for free!

1. Go to **Settings → Bill Storage**.
2. Click **Choose Bill Folder**.
3. Pick any folder on your PC (or select your **Google Drive for desktop** folder, e.g. `G:\My Drive\`).
4. Turn on **Automatic Save Bill Image**.
5. Click **Test Folder Access** to confirm green **Connected** status.
6. Bills are organized automatically as:
   ```
   TradeFlow Records/
     2026/
       12-December/
         Onion Bills/
         Function Bills/
         Payment Receipts/
         Database Backups/
   ```
7. If Google Drive for desktop is installed, Google Drive backs up that folder to your Google account automatically in the background.
   *(If you use a browser that doesn't support folder access, the standard **Save Image (PNG)** download button always works.)*

---

## 7. Sharing Bills on WhatsApp
- **On Mobile:** Tap **Share on WhatsApp** — the native share sheet opens with the PNG bill attached.
- **On Desktop/Laptop:** Tap **Share on WhatsApp** — the PNG downloads to your computer and WhatsApp Web/App opens the customer's chat. **Attach the downloaded PNG manually** before hitting send (browser security does not allow web links to auto-attach local files).

---

## 8. Posting Offline Drafts Later
If internet drops while making a bill, your work is saved locally as a **Local Draft** (no bill number is assigned yet).
Once internet is back:
1. Open **Old Bills**.
2. Look at the yellow **Saved Local Drafts** box at the top.
3. Click **Post Draft Now** to submit the bill safely and get its official bill number.
4. Drafts are only removed after the server confirms the bill was saved.

---

## 10. Current Limitations & Important Notes
- **Tamil Mode Coverage:** Navigation, Billing Home, Onion Billing, Function Orders, Payment Details, Old Bills headers, and Language Settings switch between English and Tamil + familiar English. Secondary management screens (Customers, Payments, Inventory, Reports, Product editing modals) still show English labels.
- **Supported Browsers for Local Bill Folder:** Direct automatic saving to a local folder (or Google Drive for desktop folder) uses the File System Access API, supported in **Google Chrome** and **Microsoft Edge** on desktop (HTTPS or `localhost`). On Firefox, Safari, or mobile browsers, use the **Save Image (PNG)** download button.
- **Google Drive Sync:** Selecting a Google Drive for desktop folder saves the PNG locally into that folder. Google Drive handles uploading independently; the app does **not** verify or claim cloud sync completion.
- **Desktop WhatsApp Sharing:** On desktop, WhatsApp Web links cannot automatically attach local PNG files. Always attach the downloaded PNG manually inside the chat.
- **Offline Drafts vs. Completed Bills:** Offline drafts saved in browser storage do **not** have an official bill number and do **not** update customer balances or stock until you reconnect and click **Post Draft Now** in **Old Bills**. Live authentication and posting require internet connectivity.
- **Backup & Restore Scope:** Backups export all 12 business tables with a SHA-256 checksum (no 1,000-row truncation) and restore missing records safely without deleting existing entries. They do **not** overwrite existing conflicting records or replace a full PostgreSQL disaster-recovery dump (`pg_dump` / Supabase Backups).
- **Tamil Font Offline Availability:** `Noto Sans Tamil` is loaded via Google Fonts with OS fallbacks (`Nirmala UI` on Windows, `Latha`). On Windows 10/11 computers, Tamil renders crisply offline via `Nirmala UI`.

