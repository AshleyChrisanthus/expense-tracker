<div align="center">

<img src="public/icons/icon-192.png" alt="Glassmorphic Expense Tracker" width="88" height="88" />

# Glassmorphic Expense Tracker

**A local-first, single-file serverless & installable PWA personal finance tracker with Apple-inspired glassmorphism, living-sky Responsive UI, zero-knowledge E2EE cloud sync, and two-way Google Keep workflows.**

![React 18](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-~5.6-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)
![Vite 6](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![Dexie IndexedDB](https://img.shields.io/badge/Dexie.js-IndexedDB-orange)
![E2EE AES-256-GCM](https://img.shields.io/badge/E2EE-AES--256--GCM-10B981)
![PWA Ready](https://img.shields.io/badge/PWA-Offline_Ready-5A0FC8)
![Tests](https://img.shields.io/badge/Tests-146_passing-22C55E)
![License: MIT](https://img.shields.io/badge/License-MIT-blue)

[Features](#-features) · [Architecture](#-architecture) · [Tech Stack](#-tech-stack) · [Getting Started](#-getting-started) · [Cloud Sync & Deployment](#-self-hosting-cloud-sync--deployment) · [Testing](#-testing) · [Project Structure](#-project-structure)

</div>

---

## ✨ Features

### 🎨 Design, Themes & Living Responsive UI
- **7 Curated Glassmorphic Presets**: Switch effortlessly between *Modern Apple*, *Ocean Sapphire*, *Cyberpunk Neon*, *Emerald Forest*, *Sunset Amber*, *Rose Velvet*, and *Nordic Frost* with zero-flash **Dark / Light** mode persistence and granular custom accent and tag color pickers.
- **Native Responsive UI Mode**: A living-sky atmosphere (`dawn`, `day`, `goldenHour`, `dusk`, `night`) driven by solar polarity and real-time weather from Open-Meteo. Supports auto geolocation or manual city search, animated drifting clouds, night stars, rain/snow/storm particle effects, an optional weather pill, and an ambient header.
- **Adaptive Desktop & Mobile Stitch UI**: Full desktop layout with sideline track spacing alongside a mobile-first **Stitch UI** featuring a floating glass bottom navigation bar (`Feed`, `Recurring`, `+` FAB, `Analytics`, `Accounts`), a slide-up transaction sheet with quick-amount increments, banner filter chips, and a collapsible filter sheet.

### 💳 Personal Finance & Accounting
- **Expenses, Income & Transfers**: Track everyday spending, deposits/income, and account-to-account transfers with optional transfer fee accounting and transaction status tracking (`completed`, `pending`, `cancelled`).
- **Dynamic Payment Modes & Accounts**: Pre-configured with *Bank Account*, *Forex Card*, and *Cash*, with full CRUD customization (Lucide icons and custom color swatches) plus per-account balance and distribution views.
- **Custom Banners & Instant Search**: Create color-coded banners to organize trips, projects, or events across transactions, and filter or search instantaneously across descriptions, categories, amounts, and notes.
- **Recurring Bills & Smart Templates**: Supports `daily`, `weekly`, `biweekly`, `monthly`, `yearly`, and `as_needed` schedules, variable-amount `{amount}` description templates, upcoming/overdue reminders, one-click **Log on Due Date**, and a **Repeat Date** modal with recurrence reconciliation.
- **Localized Timezone & Live Ticker**: Configurable IANA timezone selector (22+ built-in regions or automatic browser detection) powering live countdowns and focus/visibility-aware date rollovers without DST drift.

### 📊 Interactive Analytics & Cash Flow Equilibrium
- **Zero-Dependency SVG Visualizations**: Interactive donut charts and visual breakdowns by category, payment mode, and banner.
- **Cash Flow Equilibrium & Sorting**: Filter by *this month*, *previous month*, or a *custom date range*; sort category breakdowns by amount, transaction count, or name; and inspect account distribution alongside recent internal transfers.

### 📝 Two-Way Google Keep Workflow
- **Live Google Keep Text Parser**: Paste raw Google Keep notes directly into the app to parse date headers, amounts, payment accounts, transfers, income entries, and descriptions automatically:
  ```text
  November 4,2026
  12.50$-from bank account- Coffee & pastry
  45.00$-from cash- Groceries(weekly essentials)
  ```
- **Select Mode & Export to Keep**: Use day-level select-all checkboxes and multi-select mode to format and export selected transactions cleanly back into Google Keep text (newest-first date groups, oldest-first within each day).

### 🔐 Zero-Knowledge E2EE Cloud Sync
- **Client-Side AES-256-GCM Encryption**: All vault payloads are encrypted in the browser using the Web Crypto API before leaving your device, with support for either a randomly generated 256-bit key or **PBKDF2-SHA256** (100,000 iterations) passphrase key derivation. The sync worker stores only opaque encrypted envelopes (`ciphertext` + `iv`) with a 180-day TTL.
- **Zero-Dependency QR Device Pairing**: Built-in ISO/IEC 18004 SVG QR code generator and camera scanner for instant multi-device vault linking without third-party QR libraries.
- **Conflict-Free Merging & Background Heartbeat**: Last-Write-Wins (LWW) reconciliation with 30-day deletion tombstones across transactions, payment modes, categories, and banners, backed by a 3-minute background heartbeat and auto-sync lifecycle.

### 💾 Local-First Persistence, Automated Backups & PWA
- **Dexie.js 4 (IndexedDB) + LocalStorage Cache**: Reliable client-side relational storage with `localStorage` cache synchronization.
- **Automated Local Backups**: Link a local folder once via the **File System Access API** (directory handle persisted in IndexedDB) for scheduled backups (`daily`, `weekly`, or custom hour/day intervals), transaction-count backup triggers, and retention auto-cleanup that tags automated files with `-auto` so manual backups are never touched.
- **Single-File Serverless Bundle**: Compiled via `vite-plugin-singlefile` and `scripts/make-standalone.js` into a self-contained `dist/index.html` and root `index.html` that run directly over `file://` with zero external CDN dependencies.
- **Installable Offline PWA**: Includes a web app manifest, offline Service Worker (`sw.js`) with automated cache busting, maskable icons, and Web **Share Target** integration for sharing expense notes directly from mobile apps.

---

## 🏗 Architecture

```mermaid
flowchart LR
  UI["React 18 + Tailwind CSS v4 UI (Desktop, Mobile Stitch UI, Living Sky)"] --> DB["Dexie.js 4 IndexedDB + LocalStorage Cache"]
  UI --> FS["File System Access API (Scheduled & Count-Based JSON Backups)"]
  DB --> Crypto["Web Crypto AES-256-GCM + LWW Merger (QR Pairing & 3-Min Heartbeat)"]
  Crypto --> Worker["Cloudflare Worker + KV Vault (Zero-Knowledge Encrypted Blobs)"]
```

---

## 🛠 Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | React 18 |
| **Language** | TypeScript (`~5.6`, strict mode) |
| **Styling** | Tailwind CSS v4 (`@tailwindcss/vite`) |
| **Icons** | Lucide React |
| **Local Database** | Dexie.js 4 (IndexedDB) + `localStorage` fallback cache |
| **Cryptography & Sync** | Web Crypto API (`AES-256-GCM`, `PBKDF2-SHA256`) + Cloudflare Workers & KV |
| **Atmosphere & Weather** | Open-Meteo Forecast & Geocoding APIs + BigDataCloud Reverse Geocoding |
| **Build & Packaging** | Vite 6 + `vite-plugin-singlefile` + `scripts/make-standalone.js` |
| **Testing** | Node.js built-in test runner (`node:test`) + `fake-indexeddb` |

---

## 🚀 Getting Started

### Prerequisites
- **Node.js 18+** (*Node.js 22+ recommended to run the TypeScript test suite via `--experimental-strip-types`*)
- **npm**

### Local Development & Build

```bash
# Clone the repository
git clone https://github.com/AshleyChrisanthus/expense-tracker.git
cd expense-tracker

# Install dependencies
npm install

# Start the development server
npm run dev

# Type-check and build the single-file standalone bundle (writes dist/index.html & index.html)
npm run build

# Preview the production build locally
npm run preview
```

### Standalone Offline Mode
After running `npm run build`, open `dist/index.html` or the root `index.html` directly in any modern browser over `file://`—no web server or internet connection required.

---

## ☁ Self-Hosting Cloud Sync & Deployment

### Cloudflare Sync Worker (`server/cloudflare-sync-worker.js`)
You can self-host the zero-knowledge sync backend on Cloudflare Workers free tier:

1. **Create a Cloudflare KV namespace**:
   ```bash
   npm run worker:kv
   ```
2. **Configure `wrangler.toml`**:
   Copy the generated KV namespace ID into `wrangler.toml`:
   ```toml
   [[kv_namespaces]]
   binding = "EXPENSE_VAULTS"
   id = "YOUR_KV_NAMESPACE_ID"
   ```
3. **Deploy the worker**:
   ```bash
   npm run deploy:worker
   ```
4. **Tail logs (optional)**:
   ```bash
   npm run worker:tail
   ```
5. **Connect the app**:
   Open the **Cloud Sync** modal in the app, paste your deployed worker URL into the endpoint field (health check is exposed at `/api/health`), and create or pair a vault.

### Static PWA Deployment
- Run `npm run build` and host `index.html`, `manifest.webmanifest`, `sw.js`, and `icons/` on any static hosting provider, or use `npm run deploy:site` (`scripts/deploy_herenow.js`) when configured.

---

## 🧪 Testing

Run the full 4-tier regression suite (**23 test suites / 146 tests**):

```bash
npm test
```

| Tier | Scope | Suites |
| :--- | :--- | :--- |
| **Tier 1 — Feature Coverage** | Storage CRUD, recurrence engine, Keep parser & export, backup service, theme presets, Responsive UI mode, analytics, banners, PWA manifest/SW, E2EE cloud sync, Stitch mobile views, live ticker & timezone | 16 suites |
| **Tier 2 — Boundary & Corner Cases** | Empty/edge items, recurrence boundaries, corrupt backup parsing, Keep parser edge cases | 4 suites |
| **Tier 3 — Cross-Feature Interactions** | End-to-end multi-feature workflows | 1 suite |
| **Tier 4 — Real-World Workloads** | 100+ transaction year-scale backup import & merge, standalone single-file HTML bundle verification | 2 suites |

---

## 📁 Project Structure

```text
.
├── public/                     # PWA manifest, service worker, and app icons
├── scripts/                    # Standalone bundler, cache-busting, icon & deploy scripts
├── server/
│   └── cloudflare-sync-worker.js  # Zero-knowledge E2EE Cloudflare Worker + KV backend
├── src/
│   ├── components/             # Modals, analytics, and desktop UI components
│   │   └── mobile/             # Stitch mobile UI (bottom nav, feed, recurring, analytics, accounts)
│   ├── db/                     # Dexie IndexedDB schema, initialization, and migrations
│   ├── hooks/                  # Live focus/visibility ticker hook
│   ├── responsive-ui/          # Living sky atmosphere, solar polarity, weather & location picker
│   ├── services/
│   │   ├── autoBackupService.ts   # Scheduled & transaction-count backup orchestrator
│   │   ├── exportService.ts       # File System Access API & JSON backup/restore service
│   │   └── sync/                  # AES-256-GCM crypto, LWW merger, QR generator/scanner, sync manager
│   ├── styles/                 # 7 glassmorphic theme presets & CSS custom property tokens
│   ├── types/                  # TypeScript interfaces for transactions, accounts, banners, and themes
│   └── utils/                  # Analytics, Keep export, recurrence, storage, timezone, and sheet helpers
├── tests/                      # Tiers 1–4 automated test suites (node:test + fake-indexeddb)
├── wrangler.toml               # Cloudflare Worker configuration
└── vite.config.ts              # Vite + Tailwind v4 + vite-plugin-singlefile setup
```

---

## 🔒 Privacy & Security

- **Local-First by Default**: All financial records stay inside your browser's IndexedDB and `localStorage` with zero analytics, tracking, or telemetry.
- **Zero-Knowledge Sync**: When Cloud Sync is enabled, encryption and decryption happen strictly client-side via Web Crypto (`AES-256-GCM`); the server never sees plaintext data or encryption keys.
- **Optional External Requests**: Network calls for weather and city geocoding (Open-Meteo and BigDataCloud) are only used when Responsive UI weather/location features are enabled.

---

## 📄 License

This project is licensed under the [MIT License](https://opensource.org/licenses/MIT).
