# হালখাতা (Haalkhata) — Smart Grocery Retail Management Platform (Frontend Prototype)

**Haalkhata (হালখাতা)** is a bilingual (**Bangla & English**) grocery retail management platform crafted for small and medium grocery businesses in Bangladesh. This interactive frontend-only prototype simulates complete day-to-day store workflows locally in the browser using realistic mock data, React Context state, and `localStorage` persistence.

---

## Tech Stack

- **Core**: React 18, TypeScript (strict), Vite 6
- **Styling & Design System**: Tailwind CSS v3 + CSS custom properties (`light` / `dark` / `system`) + `Hind Siliguri` (Bangla) & `Plus Jakarta Sans` (English)
- **Motion & UI**: Framer Motion (`prefers-reduced-motion` aware), Lucide React icons, native `<dialog>` modals
- **Forms & Validation**: React Hook Form + Zod
- **Charts & Maps**: Recharts (Donut, Stacked Area, Bar) + Leaflet (OpenStreetMap interactive pin placement)
- **Routing**: React Router v6 with `React.lazy` route-level code splitting

---

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

### Scripts

- `npm run dev` — Start Vite development server
- `npm run typecheck` — Run strict TypeScript check (`tsc --noEmit`)
- `npm run build` — Typecheck (`tsc -b`) and build optimized production chunks into `dist/`
- `npm run preview` — Preview the production build locally

---

## Complete Feature Set

### 1. 80/20 Split-Screen Authentication Portal
- **Desktop Split Experience**: Initial 80% brand/feature showcase (`#FFFFFF` in light mode) paired with a 20% warm-sand (`#F5EDE3`) Login / Sign Up action panel. Clicking Login or Sign Up smoothly expands the form workspace (`650ms` spring transition) while collapsing the left brand sidebar with a single-line **হোমে ফিরে যান / Back to Home** reversal control.
- **Mobile Stacked Flow**: Clean stacked layout with an inline header bar (Back to Home, Language, and Theme toggles) without horizontal overflow.
- **Password Security**: Live 4-rule password checklist (uppercase `A–Z`, lowercase `a–z`, numeric digit `0–9`, minimum 8 characters), password strength meter, confirm password matching, and reveal/hide toggle.
- **BD Phone Normalization**: Accepts both 11-digit local numbers (`01XXXXXXXXX`) and international format (`+8801XXXXXXXXX`, including spaces/hyphens), normalizing to canonical format.

### 2. Automatic Collision-Safe User ID Generation
- Automatically extracts a normalized lowercase token from the owner's full name (with Bangla-to-Latin phonetic mapping fallback) and appends a collision-checked **4-digit suffix** (e.g., `Abdur Rahim` → `rahim1234`), with one-click copy and pre-registration preview.

### 3. Multi-Branch & Intelligent Location Management
- Every account starts automatically with **প্রধান শাখা** (`isDefault: true`), protected from accidental deletion.
- Three location methods per branch:
  1. **Use Current Location (GPS)**: Browser Geolocation API with graceful fallback notice when permission is denied.
  2. **Manual Address**: Searchable Bangladeshi district/area/road presets (`Dhaka`, `Chattogram`, `Sylhet`, `Rajshahi`, `Khulna`).
  3. **Interactive Map**: OpenStreetMap via Leaflet supporting pan, zoom, click-to-place, and draggable markers.
- **Multi-Branch Support & Explicit Save**: `+ Add Another Branch` creates expandable branch cards under the same owner account; the **Branches** module provides an explicit **ঠিকানা সংরক্ষণ করুন (Save Address)** action that persists changes to `localStorage`.

### 4. Two Distinct Shopkeeper Onboarding Journeys
- **Journey A — New Grocery Owner (`আমি নতুন মুদি দোকান শুরু করছি`)**:
  - Captures Dhaka pilot zone, market environment, shop size, refrigeration availability, and startup budget.
  - Guides the owner through 5 steps: Shop Profile, **Smart Starter Recommendations** (clearly labeled as demo suggestions), interactive **Budget Allocation** with live Recharts pie breakdown, opening stock creation, and transition to the dashboard.
- **Journey B — Existing Grocery Owner (`আমার আগে থেকেই মুদি দোকান আছে`)**:
  - Skips beginner tutorials and provides fast product/batch/expiry/price entry plus one-click Bangladeshi grocery catalog import before converging into the main dashboard.

### 5. Editorial Dashboard & Data Visualization
- Dedicated high-contrast summary banner grouping **মোট আয় (৭ দিন)** and **আনুমানিক মোট লাভ** with margin indicator.
- Distinct semantic KPI cards (**আজকের বিক্রি**, **বর্তমান স্টক মূল্য**, **কম স্টক পণ্য**, **শিগগির মেয়াদোত্তীর্ণ**) with animated `CountUp` BDT (`৳`) formatting.
- Theme-aware **Stacked Area Chart** (revenue trends) and **Donut Chart** (category distribution), plus enlarged **নতুন বিক্রি (POS)** and **কপাইলটকে জিজ্ঞাসা করুন** hero CTAs and a circular right-side **Voice Copilot** floating button.

### 6. POS Billing & FEFO Inventory Integrity
- **POS (`/pos`)**: Pill-style category filters, non-mutating cart (`স্টক` stays intact with a separate `কার্টে: N` badge while browsing), discount input, Cash/bKash/Nagad/Credit Khata payment pills, and atomic checkout commit with a receipt modal displaying the **FEFO (First Expired, First Out)** batch deduction log.
- **Inventory (`/inventory`)**: Search, pill category & status filters (`সবগুলো`, `স্টক কম`, `স্টক শেষ`, `মেয়াদ ঘনিয়ে এসেছে`, `মেয়াদোত্তীর্ণ`), full product CRUD modal, and batch inspection modal.

### 7. Additional Business Modules
- **AI Business Copilot (`/copilot`) & Home Voice FAB**: Typing-dots + word-stream replies grounded in live local store state, plus browser `SpeechRecognition` support where available.
- **Credit Khata (`/khata`)**: Captures customer name, `+88`/11-digit validated phone, purchased items summary, amount, and credit date, with automated **14-day overdue call reminders** (`কল করুন` `tel:` link + `রিমাইন্ডার সম্পন্ন` cycle reset) surfaced both on customer cards and in the header notification drawer.
- **Products (`/products`), Purchases (`/purchases`), Expiry (`/expiry`), Demand Forecasting (`/forecasting`), Reports (`/reports`), Distributors (`/distributors`), Branches (`/branches`), and Settings (`/settings`)** (Theme, Language, Notification Preferences, and **Reset Demo Data**).

### 8. Navigation, Loading & Motion Architecture
- **Desktop Liquid Rail**: Minimized icon-only by default with hidden scrollbar (`.no-scrollbar`), menu/pin drawer toggle, uniform standard item pills, and distinct highlighted parent group banners (`স্টক ও ক্রয়`, `বিশ্লেষণ ও সহায়তা`, `ব্যবস্থাপনা`).
- **Mobile Tile-Grid Navigation**: `48px+` 5-item bottom dock + drag-handle-controlled staggered tile-grid bottom sheet with colored module banners.
- **8 Contextual Loaders**: `Spinner`, `TypingDots`, `ProgressBar`, `DashboardSkeleton`, `AIShimmerCard`, `ProgressRing`, `PullToRefreshIndicator`, and `MorphingLoader`, alongside floating pill toasts with Undo and swipe-to-dismiss notifications.

---

## Project Structure

```text
src/
├── App.tsx                          # Entrypoint, routes, lazy splitting & auth/onboarding guards
├── styles/index.css                 # Light/Eerie-Black (#1B1B1B) dark RGB tokens, glassmorphism & utilities
├── lib/core.ts                      # Domain types, BDT/Bangla formatting, BD phone norm, storage & motion
├── locales/i18n.ts                  # Bangla (default) & English dictionaries + useTranslation hook
├── services/mockServices.ts         # BD grocery seeds + auth/ID, location, FEFO, POS, analytics & Copilot mocks
├── store/AppContext.tsx             # Global state & localStorage persistence
├── components/
│   ├── ui/UI.tsx                    # Logo, AmbientBackground, Button, Input, Modal, Toast, 8 Loaders & Voice FAB
│   ├── location/BranchLocationPicker.tsx
│   ├── navigation/Navigation.tsx    # DesktopLiquidRail, MobileTileNav & AppShell
│   ├── auth/AuthViews.tsx           # 80/20 AuthPortal, LoginForm & RegisterForm
│   └── onboarding/OnboardingViews.tsx
└── pages/
    ├── DashboardPage.tsx
    ├── InventoryPage.tsx
    ├── POSPage.tsx
    └── Modules.tsx                  # Reports, Copilot, Settings, Products, Purchases, Expiry, Forecasting, Khata, Distributors, Branches
```
