# ARS Garden Billing — PWA Delivery Verification

**Date:** 28 December 2026  
**Application:** ARS Garden Billing (`ARS Billing`)  
**Theme Color:** `#7A1E24` (ARS Garden Maroon)  
**Start URL:** `/billing/onion`  
**Scope:** `/`  
**Display Mode:** `standalone`  
**Developer:** 6TH CIVILIANS  

---

## 1. Changes Implemented

| Area | Files Modified / Added | Summary |
|---|---|---|
| **Web App Manifest** | [`public/manifest.webmanifest`](public/manifest.webmanifest) | Updated name (`ARS Garden Billing`), short name (`ARS Billing`), description, `start_url: /billing/onion`, `scope: /`, `display: standalone`, `theme_color: #7A1E24`, `background_color: #FBF6F6`, PNG `192×192` + `512×512` (`any` & `maskable`), plus SVG icons. |
| **App Icons** | [`public/icons/icon-192.png`](public/icons/icon-192.png), [`icon-512.png`](public/icons/icon-512.png), [`icon-maskable-192.png`](public/icons/icon-maskable-192.png), [`icon-maskable-512.png`](public/icons/icon-maskable-512.png), [`icon-192.svg`](public/icons/icon-192.svg), [`icon-512.svg`](public/icons/icon-512.svg) | Crisp ARS Garden maroon oval emblem icons generated cleanly for Windows Desktop, Taskbar, and Start Menu installation. |
| **Service Worker (Safe Updates)** | [`public/sw.js`](public/sw.js) | Upgraded to `ars-garden-billing-shell-v3`. Static assets only (`/_next/static/`, `/icons/`, `/fonts/`, manifest). Bypasses `/api/`, `supabase.co`, `RSC`, and `navigate` requests. Does **NOT** call `skipWaiting()` automatically during install; supports explicit `SKIP_WAITING` and `CLEAR_CACHES` messages. |
| **Cache Headers** | [`next.config.ts`](next.config.ts) | Serves `/sw.js` with `Cache-Control: no-cache, no-store, must-revalidate` and `/manifest.webmanifest` with `no-cache, must-revalidate`. |
| **Direct Billing Startup** | [`src/app/(auth)/login/page.tsx`](src/app/(auth)/login/page.tsx) | Fixed default `redirectTo` from `/overview` to **`/billing/onion`** (matching `/` redirect and manifest `start_url`). |
| **Metadata & Apple Tags** | [`src/app/layout.tsx`](src/app/layout.tsx) | Set `title: ARS Garden Billing`, updated description, PNG icons, and `appleWebApp` title `ARS Billing`. |
| **Install App Prompt** | [`src/components/pwa/PwaInstallButton.tsx`](src/components/pwa/PwaInstallButton.tsx) | Captures `beforeinstallprompt` on Chrome/Edge, hides automatically in `standalone` mode, and displays a compact **Install App** button in the top bar. |
| **Non-Disruptive Update Banner** | [`src/components/pwa/PwaUpdateBanner.tsx`](src/components/pwa/PwaUpdateBanner.tsx) | Registers `/sw.js` in production only (clears stale dev workers in dev). Shows **"New version ready — Finish your current bill first, then tap Update Now."** Never forces a reload during billing. |
| **Logout Cache Cleanup** | [`src/lib/pwa/clear-session-caches.ts`](src/lib/pwa/clear-session-caches.ts), [`src/components/layout/AppShell.tsx`](src/components/layout/AppShell.tsx) | Clears React Query cache and Cache Storage on Sign Out (while preserving IndexedDB unsynchronized offline drafts). |
| **Automated PWA Tests** | [`tests/pwa-manifest.test.ts`](tests/pwa-manifest.test.ts) | Verifies manifest identity, icon existence/sizes, SW non-disruptive update & bypass rules, and `/billing/onion` login/root redirects. |
| **Client Guide** | [`CLIENT_INSTALLATION_GUIDE.md`](CLIENT_INSTALLATION_GUIDE.md) | Step-by-step Windows Chrome/Edge install, desktop shortcut, taskbar pinning, optional startup, local folder & Google Drive setup, updates, backups, and troubleshooting. |

---

## 2. Automated Verification Evidence

| Check | Command | Result |
|---|---|---|
| TypeScript strict check | `.\node_modules\.bin\tsc.cmd --noEmit` | **PASS** (0 errors) |
| ESLint | `.\node_modules\.bin\eslint.cmd src tests` | **PASS** (0 errors, 0 warnings) |
| Vitest suite (8 files, 45 tests) | `.\node_modules\.bin\vitest.cmd run` | **PASS** (45/45 passed) |
| Next.js production build | `.\node_modules\.bin\next.cmd build` | **PASS** (33/33 routes compiled) |

---

## 3. Manual / Unexecuted Checks (Honestly Marked)
The following checks require an **HTTPS production deployment + interactive Windows Chrome/Edge session** and were **not** executed automatically inside the local environment:
- [ ] Installing from live HTTPS URL in **Microsoft Edge** and **Google Chrome** on the client's Windows PC.
- [ ] Verifying **Desktop shortcut**, **Taskbar pin**, and optional **Windows Startup** launch.
- [ ] Verifying **standalone window launch** after full Windows reboot.
- [ ] Verifying **File System Access API** folder handle persistence & permission prompt recovery inside the installed standalone PWA window.
- [ ] Verifying **Google Drive for desktop** folder selection & independent cloud sync.
- [ ] Triggering a **live v3 → v4 production deployment** to observe the `PwaUpdateBanner` in-window update flow.
- [ ] Live offline draft save + reconnect `Post Draft Now` test against production Supabase after migration `0007`.

---

## 4. Remaining Limitations
1. **Desktop HTTPS Requirement:** PWA installation and direct local folder access require Chrome or Edge over HTTPS (or `localhost` for testing).
2. **Folder Permission After Restart:** Browser security requires a one-click permission renewal prompt after a full browser/PC restart. The transaction is always preserved and manual PNG download fallback remains available.
3. **No Fully Offline Posting:** Offline mode saves local IndexedDB drafts only; final invoice numbering and ledger posting require an active internet connection to Supabase.
4. **Google Drive Sync Verification:** The app confirms local saving into the chosen folder; Google Drive manages cloud upload independently.
5. **No Native Desktop Wrapper:** Per scope, no Electron/Tauri wrapper or SQLite migration was added.
