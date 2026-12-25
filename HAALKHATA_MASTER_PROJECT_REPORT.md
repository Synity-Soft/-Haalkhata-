# HAALKHATA (হালখাতা) — COMPLETE MASTER PROJECT INTELLIGENCE REPORT

> **Audit Scope & Verification Standard:** This technical intelligence report was produced by directly inspecting the repository source code, configuration files, schemas, ML artifacts, datasets, tests, and git history of `/Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-`. Every claim is grounded in observed code and configuration. Features described in prior documentation that lack code implementation are explicitly flagged. No secrets, tokens, or credentials are exposed.

---

## A. Executive Summary

### What Haalkhata Is
**Haalkhata (হালখাতা)** is an AI-assisted grocery business management and distributor-connectivity web platform designed for independent grocery stores (*মুদি দোকান*) and supermarkets in Bangladesh. Across the codebase, the project carries artifacts from three naming iterations: **Hat-Bazar** (original frontend package `hat-bazar-frontend` and IndexedDB name `HaatBazaarDB`), **BazarBondhu AI** (ML pipeline, synthetic dataset, and unified FastAPI metadata), and **Haalkhata** (current branding, MCP server, and frontend feature set).

### What Problem It Solves
Small and medium grocery retailers in Bangladesh typically rely on paper ledgers (*বাকির খাতা*), manual stock checks, and intuition-based purchasing. This causes stockouts on fast-moving staples, capital tied up in overstocked goods, unmonitored product expiry (100% write-off loss), uncollected customer credit, and opaque wholesale pricing across distributors.

### Target Users
1. **Primary (Implemented focus):** Small and medium grocery shop owners and store managers (including multi-branch owners).
2. **Secondary (Currently UI/Mock only):** Grocery distributors and FMCG suppliers (currently represented as a read-only directory and static price-comparison table in the frontend; there is no distributor login portal or distributor-side backend).

### What Makes It Different
- **Offline-first browser persistence (Dexie.js / IndexedDB):** Store owners can record local sales, products, batches, and customer credit without internet connectivity.
- **Bilingual (Bangla & English) interface & Voice Bookkeeping UI:** Native Bengali UI, Bengali digit formatting, and browser Web Speech API voice input parsed into structured ledger entries.
- **Real trained ML demand forecasting models + Model Context Protocol (MCP) Copilot:** Unlike pure CRUD apps, the repo includes genuinely trained `HistGradientBoostingRegressor` models (7-day and 30-day horizons) and a Google Gemini + MCP tool-calling copilot backed by read-only SQLite queries.

### AI Capabilities (Verified Reality)
1. **Conversational AI Copilot (`/api/ai/chat`):** Real Google Gemini (`google-genai` SDK) function-calling loop connected to 6 read-only MCP tools (`get_inventory`, `get_low_stock`, `get_sales_summary`, `get_customer_dues`, `check_expiry`, `get_business_insights`) with automatic deterministic rule-based fallback (`provider: deterministic_mcp`) when `GEMINI_API_KEY` is missing or quota-exhausted.
2. **Trained Demand Forecasting (`POST /api/v1/predict`):** Two verified `scikit-learn 1.5.1` `HistGradientBoostingRegressor` models (`7d` EXP3 and `30d`, `loss='absolute_error'`) trained on 2.66M rows from synthetic CSV data. **Crucial caveat:** The ML inference service is **disconnected** from both the frontend UI (`Purchase.tsx` never calls `/api/v1/predict`) and the SQLite database (features are built exclusively from static `DataSets/*.csv` covering `2025-11-16` to `2026-11-15`).
3. **Rule-based / Regex "AI" Features:** Voice bookkeeping (`parseNaturalLanguageTransaction`), FEFO expiry discounting (`suggestDiscount`, `calculateBatchClearingStrategy`), area-based reorder calculation (`calcPurchaseSuggestion`), and festival multipliers (`getUpcomingFestivals`) are deterministic TypeScript rules, not ML models.

### Current Development Status
The project is a **partially integrated hackathon prototype with strong standalone subsystems and major integration gaps**:
- **Strong:** Authentication + multi-branch RBAC (`backend/routers/auth.py`), Gemini + MCP copilot (`backend/ai_service.py`, `mcp_server/`), ML offline training/verification pipeline (`ml/`), and rich bilingual React UI (`frontend/`).
- **Broken / Missing Integration:** There are **zero backend write endpoints** for business operations (products, batches, sales, purchases, credits, wastage); offline sync endpoints (`/api/sync/push`, `/api/sync/pull`) do not exist; ML forecasting is not wired to live DB transactions or the frontend; `DataSets/sales.csv` (105.7 MB) is zipped rather than extracted on disk; `bazarbondhu.db` does not exist on disk in a fresh clone; and `frontend/node_modules` / `.env` are not set up locally.

---

## B. Problem Statement and Business Context

### Real-World Problems Investigated

| Problem Area | Real-World Grocery Context (Bangladesh) | Verified Project Requirement vs. Unvalidated Assumption |
| :--- | :--- | :--- |
| **Manual inventory management** | Shopkeepers track stock in notebooks or memory; multi-batch expiry dates are rarely tracked separately. | **Verified requirement:** Batch-level tracking with `batch_id`, `expiry_date`, `remaining_quantity`, and FEFO ordering (`backend/models.py`, `Expiry.tsx`). **Assumption:** Shopkeepers will consistently scan/enter batch codes and expiry dates at receiving time. |
| **Poor sales visibility** | Daily cash vs. credit (*বাকি*) and item-level profit margins are unknown without manual end-of-day tallying. | **Verified requirement:** Daily sales revenue, transaction counts, cash vs. credit split, and trend visualization (`Dashboard.tsx`, `Reports.tsx`, `backend/routers/reports.py`). **Assumption:** Frontend KPI approximations (`0.85` cash ratio, `0.22` gross margin in `Dashboard.tsx`) do not reflect real per-item COGS. |
| **Overstocking and understocking** | Capital gets trapped in slow-moving goods while staples (rice, oil, lentil) run out on high-footfall days. | **Verified requirement:** Low-stock detection (`reorder_point`, `minimum_stock_level`) and 7d/30d demand forecasting (`ml/`, `Purchase.tsx`). **Assumption:** Demographic area multipliers (`student`, `garment`, `affluent` in `purchase.ts` and `DataSets/methodology.md`) are synthetic hypotheses requiring field validation. |
| **Unpredictable customer demand** | Demand shifts sharply on weekends (Fri–Sat in BD), month-start paydays, and religious/cultural festivals. | **Verified requirement:** Calendar features (`is_weekend`, `is_month_start`, `is_ramadan`, `is_eid_fitr`, `is_eid_adha`, `is_pohela_boishakh`, `is_durga_puja`) in `ml/inference/feature_builder.py` and `Festivals.tsx`. **Assumption:** Festival surge percentages (`+50%` to `+200%` in `engines/festival.ts`) are hardcoded heuristics, not empirical sales elasticities. |
| **Expired and wasted products** | Perishables (dairy, bread, vegetables) spoil and become 100% sunk loss; unsafe expired items risk health violations. | **Verified requirement:** Strict 4-tier food safety separation (`EXPIRED`, `EXPIRING_TODAY`, `NEAR_EXPIRY`, `SAFE`) prohibiting sale/discount on expired or expiring-today items (`mcp_server/tools/expiry.py`, `engines/discount.ts`). |
| **Difficulty comparing distributor prices** | Retailers buy from local dealers/SRs without transparent wholesale margin comparisons across suppliers. | **Assumption / Proposed requirement:** `Purchase.tsx` includes mock wholesale price comparisons (`DISTRIBUTOR_PRICE_COMPARISONS`), but there is no live distributor pricing feed, supplier portal, or backend price-comparison table. |
| **Lack of reliable business analytics** | Small shops lack POS hardware and cannot run BI queries. | **Verified requirement:** Bilingual natural-language Q&A via Gemini + MCP (`Assistant.tsx`) plus Recharts dashboards (`Reports.tsx`). |
| **Limited digital infrastructure** | Frequent load-shedding, intermittent mobile data, and low-end Android phones. | **Verified requirement:** Offline-first IndexedDB (`Dexie.js`) and performance-tier adaptation (`frontend/src/lib/perf.ts`). **Gap:** Cloud sync (`outbox` -> backend) is unimplemented. |

---

## C. Product Features and Functional Requirements

The table below audits all **17 requested features** plus **2 additional features** already prominent in the codebase (Voice Bookkeeping and Customer Credit Khata).

| # | Feature | Purpose & Target User | Classification Status | Frontend Components | Backend Endpoints | Database Dependencies | Missing Functionality | Hackathon MVP Priority |
|---|---|---|---|---|---|---|---|---|
| 1 | **User registration & authentication** | Multi-device owner login, Argon2id security, multi-branch isolation. *User: Shop Owner* | **Partially implemented** (Works with backend; offline fallback stores plaintext passwords in `localStorage`) | `Auth.tsx`, `AuthContext.tsx`, `ProtectedRoute.tsx`, `ProfileModal.tsx` | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `GET /api/auth/branches`, `POST /api/auth/branches`, `GET /api/auth/verify-access/{outlet_id}` | SQLite `users`, `user_outlets`, `outlets`; `localStorage` (`hb_auth_token`, `hb_current_user`, `hb_registered_users`) | Demo accounts (`admin`/`owner`) map to empty `OUT-DEMO-*` outlets; `updateProfile` & `ProfileModal` add-branch don't sync to backend; no token refresh endpoint | **P0 — Must Have** |
| 2 | **Grocery shop management** | Switch and manage store branches/outlets and shop metadata. *User: Shop Owner* | **Partially implemented** (Backend branch list/create works; shop IDs split between `OUT*` and Dexie `shop-*`) | `useShopContext.tsx`, `Header.tsx`, `Sidebar.tsx`, `ProfileModal.tsx`, `Settings.tsx` | `GET /api/shops`, `GET /api/auth/branches`, `POST /api/auth/branches` | SQLite `outlets`, `user_outlets`; Dexie `shops` | `GET /api/shops` is unauthenticated and returns all 200 synthetic outlets; `ProfileModal` branch creation writes only to Dexie, not `/api/auth/branches` | **P0 — Must Have** |
| 3 | **Product catalog management** | Add, edit, delete, and search grocery SKUs with Bangla/English names & pricing. *User: Shop Owner* | **Partially implemented** (Backend is read-only; full CRUD exists only in local Dexie) | `Inventory.tsx`, `ui.tsx` (`ProductIcon`) | `GET /api/v1/products/{outlet_id}`, `GET /api/v1/outlets/{outlet_id}/inventory` (read-only) | SQLite `products`, `outlet_products`; Dexie `products` | **No backend `POST`/`PUT`/`DELETE` product endpoints**; backend `OutletInventoryItem` lacks `is_low_stock`/`reorder_point` expected by frontend | **P0 — Must Have** |
| 4 | **Inventory tracking** | Track stock quantities by unit, active batches, and low-stock status. *User: Shop Owner* | **Partially implemented** (Read-only SQLite inventory + local Dexie batch CRUD) | `Inventory.tsx`, `Dashboard.tsx` | `GET /api/v1/outlets/{outlet_id}/inventory`, MCP `get_inventory` | SQLite `inventory_batches`, `outlet_products`, `products`; Dexie `batches` | **No backend `POST`/`PATCH` batch/stock endpoints**; Dexie edits never reach SQLite; `backendItems` view hides Add/Edit/Delete buttons | **P0 — Must Have** |
| 5 | **Sales & transaction management** | Record POS sales, cash/credit splits, decrement batch stock. *User: Shop Owner / Cashier* | **Partially implemented (Frontend/Dexie only for writes; Backend read-only)** | `QuickSaleModal.tsx`, `VoiceBookkeepingModal.tsx`, `Dashboard.tsx` | None for writing! Read-only: `GET /api/v1/reports/sales-trend`, MCP `get_sales_summary` | SQLite `sales` (seeded CSV only); Dexie `sales`, `batches` | **No `POST /api/v1/sales` endpoint**; `QuickSaleModal` decrements Dexie batch only; `outbox` sync endpoints do not exist | **P0 — Must Have** |
| 6 | **Purchase management** | Create purchase orders / restock suggestions and record received stock. *User: Shop Owner* | **UI only / Mocked** (Calculates reorder qty via local JS formula; "Record Order" only shows a toast) | `Purchase.tsx`, `engines/purchase.ts` | None (`purchase_orders.csv` & `purchase_order_items.csv` exist in `DataSets/` only) | Dexie `products`, `batches`, `sales` (no SQLite `purchase_orders` table) | No PO database models, no `POST /api/v1/purchases` or restock-receiving flow, no connection to ML `/api/v1/predict` | **P0 — Must Have** (Simplified restock/receive flow) |
| 7 | **Supplier & distributor management** | Manage distributor directory, supplier payables (*মহাজন খাতা*), and orders. *User: Shop Owner & Distributor* | **Mocked / Hardcoded** (Frontend arrays + `suppliers` table in SQLite unused by REST API) | `Purchase.tsx` (`VERIFIED_DISTRIBUTORS`), `Credit.tsx` (`INITIAL_SUPPLIER_DUES`), `mock/haalkhataFeatures.ts` | None (MCP `get_customer_dues` reads `Supplier.payment_terms` summary only) | SQLite `suppliers` (no `outlet_suppliers` or `supplier_dues` table); frontend in-memory state | No CRUD API for suppliers/dues, no distributor auth/portal, supplier payments reset on page refresh | **P2 — Post-MVP** (Basic supplier field on purchase is sufficient for MVP) |
| 8 | **AI-powered demand forecasting** | Predict 7-day and 30-day SKU demand using ML. *User: Shop Owner* | **Backend only (Disconnected from UI & live DB)** | `Purchase.tsx` (does **not** call `/api/v1/predict`!) | `POST /api/v1/predict` | Static `DataSets/*.csv` (`2025-11-16` to `2026-11-15`) via `InferenceFeatureBuilder` | Frontend never calls `/api/v1/predict`; ML reads static CSVs instead of SQLite `sales`/`inventory_batches`; fails on dates after `2026-11-15` or new products | **P0 — Must Have** (Wire to Purchase/Dashboard + live DB history or fallback) |
| 9 | **Festival & seasonal demand forecasting** | Forecast demand surges for Ramadan, Eid, Pohela Boishakh, Durga Puja, etc. *User: Shop Owner* | **Mocked / Hardcoded** (in UI) + **ML calendar features** (in 7d/30d model) | `Festivals.tsx`, `engines/festival.ts`, `Dashboard.tsx` | None dedicated (festival binary flags exist inside `feature_builder.py` for 2026 dates only) | Hardcoded `FESTIVAL_CALENDAR` in `engines/festival.ts`; `DataSets/calendar_events.csv` (unused by backend) | No backend API; `feature_builder.py` hardcodes 2026 lunar dates only; UI festival multipliers are static heuristics | **P2 — Optional** (Nice demo visual; already works visually in UI) |
| 10 | **Low-stock alerts** | Alert owner when stock falls below reorder point / minimum stock. *User: Shop Owner* | **Partially implemented** (Works in Dashboard KPI, MCP `get_low_stock`, and local UI; broken in Header & Backend Inventory badge) | `Dashboard.tsx`, `Inventory.tsx`, `Header.tsx` | `GET /api/v1/dashboard/summary`, MCP `get_low_stock` | SQLite `outlet_products.reorder_point`, `inventory_batches`; Dexie `batches` | `Header.tsx` reads `b.currentQuantity` (undefined) instead of `b.quantity`; backend `/inventory` omits `is_low_stock` & `reorder_point` | **P0 — Must Have** |
| 11 | **Expiry & batch tracking** | Track batch codes, expiry dates, days remaining, and financial exposure. *User: Shop Owner* | **Partially implemented** (Backend `/api/v1/expiry/batches` & MCP `check_expiry` work; Frontend Tab 1 uses hardcoded demo batches & Tab 2 list uses Dexie only) | `Expiry.tsx`, `engines/expiry.ts`, `mock/haalkhataFeatures.ts` | `GET /api/v1/expiry/batches`, MCP `check_expiry` | SQLite `inventory_batches`; Dexie `batches` | `Expiry.tsx` Tab 2 only shows summary numbers from backend, not backend batch rows; Tab 1 state resets on reload; no wastage write API | **P1 — High** |
| 12 | **Distributor price comparison** | Compare wholesale prices, margins, MOQ, and delivery times across distributors. *User: Shop Owner* | **Mocked / Hardcoded** | `Purchase.tsx` (`comparison` tab), `mock/haalkhataFeatures.ts` (`DISTRIBUTOR_PRICE_COMPARISONS`) | None | None | No database tables, no API endpoints, no real distributor price ingestion | **P2 — Post-MVP** |
| 13 | **Shop-to-shop inventory connectivity** | Broadcast overstock to nearby shops or borrow emergency stock in a local cluster. *User: Shop Owner* | **UI only / Mocked** (In-memory `useState(INITIAL_PEER_EXCHANGES)`) | `ShopNetwork.tsx`, `mock/haalkhataFeatures.ts` | None | None (resets on reload) | No backend persistence, no multi-tenant messaging/matching, no geolocation | **P3 — Postpone** |
| 14 | **Emergency product ordering** | Urgent stock request to neighboring shops or fast distributor WhatsApp order. *User: Shop Owner* | **UI only / Mocked** (`wa.me` link + in-memory peer post) | `ShopNetwork.tsx`, `Purchase.tsx` | None | None | No order tracking, fulfillment workflow, or backend persistence | **P3 — Postpone** |
| 15 | **SMS notifications** | Send customer credit due reminders via SMS. *User: Shop Owner* | **UI only (`sms:` device URI launcher)** | `Credit.tsx`, `mock/haalkhataFeatures.ts` (`formatCustomerSmsReminder`) | None | Dexie `credits` (`lastSmsSentAt`, `smsCount`) | Bulk SMS only updates local Dexie timestamps (`smsCount`) without sending actual SMS; no SMS gateway (e.g., Twilio/SSLWireless) | **P2 — Post-MVP** |
| 16 | **Discount & near-expiry recommendations** | Recommend FEFO discounts (10–35% / BOGO) for near-expiry batches while strictly blocking expired/today items. *User: Shop Owner* | **Partially implemented** (Rule-based TS engine + MCP `check_expiry` 4-tier rules; no backend write to apply discount) | `Discounts.tsx`, `Expiry.tsx`, `engines/discount.ts`, `mock/haalkhataFeatures.ts` | MCP `check_expiry` (recommendations only) | Dexie `batches`, `products`, `sales` | Clicking "Apply Discount" only shows a toast or links to Inventory; does not persist discounted price to backend or POS | **P1 — High** |
| 17 | **Business analytics dashboard** | KPI cards, 7d/30d sales trends, category breakdown, AI Copilot Q&A. *User: Shop Owner* | **Partially implemented** (Backend summary + sales trend + Gemini/MCP copilot work for mapped outlets; expenses/margin/cash ratio are mocked/approximated) | `Dashboard.tsx`, `Reports.tsx`, `Assistant.tsx` | `GET /api/v1/dashboard/summary`, `GET /api/v1/reports/sales-trend`, `POST /api/ai/chat` | SQLite `sales`, `inventory_batches`, `wastage_records`; Dexie `sales`, `credits` | Hardcoded `0.85` cash ratio & `0.22` margin in `Dashboard.tsx`; `Reports.tsx` mixes backend sales trend with local Dexie wastage/category charts; `Dashboard.tsx` chart uses `s.totalPrice` instead of `s.totalAmount` | **P0 — Must Have** |
| 18* | **Voice AI Bookkeeping** *(Extra in repo)* | Speak Bangla/English sales/expenses/credits to auto-fill ledger. *User: Shop Owner* | **UI + Regex Parser** (Browser Web Speech API + `parseNaturalLanguageTransaction`, saves to Dexie/`localStorage`) | `VoiceBookkeepingModal.tsx`, `Dashboard.tsx` | None (not sent to Gemini or backend) | Dexie `sales`, `credits`; `localStorage` (`haalkhata_expenses`) | No backend persistence; Web Speech API fails in unsupported browsers; regex parser is brittle for complex sentences | **P2 — Optional** (Great pitch demo if kept working) |
| 19* | **Customer Credit Khata (বাকির খাতা)** *(Extra in repo)* | Track customer credit balances, partial repayments, overdue alerts. *User: Shop Owner* | **Frontend/Dexie only** | `Credit.tsx`, `engines/credit.ts` | None (MCP `get_customer_dues` explicitly explains data lives in Dexie only) | Dexie `credits` | Not synced to SQLite; unreachable by server-side Gemini AI tools | **P1 — High** |

---

## D. Complete System Architecture

### Actual Current Architecture vs. Recommended Future Architecture

1. **Frontend Framework & Structure:** React `18.3.1`, TypeScript `5.9.3`, Vite `5.4.21`, Tailwind CSS `3.4.19`, React Router v6, Recharts `2.15.4`, Framer Motion `11.18.2`, Lucide icons, Vaul drawer. Offline persistence via Dexie.js `4.4.7` (IndexedDB `HaatBazaarDB`) + `localStorage`.
2. **Backend Framework & Structure:** Python `3.13.5`, FastAPI (`>=0.115.0`), Uvicorn (`>=0.30.0`), Pydantic v2 (`>=2.9.0`), SQLAlchemy `2.0`. Entry point: `backend/main.py` with 9 mounted routers (`health`, `shops`, `predictions`, `dashboard`, `inventory`, `expiry`, `reports`, `auth`, `ai`). Note: `ml/api/main.py` is a legacy standalone ML-only FastAPI app superseded by `backend/main.py`.
3. **Database:** SQLite 3 (`bazarbondhu.db` in repo root, WAL mode, `PRAGMA foreign_keys = ON`) via SQLAlchemy 2.0. Contains 9 tables (`outlets`, `products`, `suppliers`, `outlet_products`, `inventory_batches`, `sales`, `wastage_records`, `users`, `user_outlets`). All monetary fields are stored as 64-bit integer `poisha` (`1 BDT = 100 poisha`).
4. **Authentication:** Argon2id password hashing (`argon2-cffi`) with automatic SHA-256/plaintext rehash upgrade on login, HS256 JWT (`PyJWT`, 24h TTL), `HTTPBearer` dependency (`get_current_user`), and outlet ownership verification (`verify_outlet_access` via `user_outlets`). **Important:** Only `/api/auth/*` (protected routes) and `/api/ai/chat` enforce JWT authentication; business read routes (`/api/v1/dashboard/summary`, `/api/v1/outlets/{id}/inventory`, `/api/v1/expiry/batches`, `/api/v1/reports/sales-trend`, `/api/v1/predict`, `/api/shops`) are currently **unauthenticated**.
5. **AI/ML Integration:**
   - **LLM Copilot (`backend/ai_service.py` -> `backend/mcp_client.py` -> `mcp_server/server.py`):** Google Gemini (`google-genai` SDK, default `gemini-3.5-flash` with fallback cascade `gemini-3.5-flash-lite`, `gemini-3.5-flash`, `gemini-3.6-flash`) calls 6 MCP tools over Streamable HTTP (`http://127.0.0.1:8001/mcp`) with automatic in-process fallback (`mcp_server.server.server.call_tool`). MCP enforces `PRAGMA query_only = ON` and `authorized_outlet_id` injection.
   - **ML Forecasting (`ml/inference/prediction_service.py`):** Loads two serialized `HGBDemandForecaster` `.joblib` models (7-day EXP3 and 30-day) at FastAPI startup. **Disconnected** from SQLite and frontend.
6. **External APIs:** Google Gemini API (`GEMINI_API_KEY`); client-side `wa.me` (WhatsApp deep links) and `sms:` URI scheme; browser Web Speech API (`SpeechRecognition`, `speechSynthesis`). No payment gateway, SMS gateway, or distributor ERP API exists.
7. **Deployment Architecture:**
   - Frontend: `frontend/vercel.json` (SPA rewrite to `/index.html`); root `vercel.json` points to `Frontend` (capitalized — **broken on Linux**). `frontend/src/lib/api.ts` defaults production API calls to `https://haalkhata-vjfs.onrender.com`.
   - Backend: Designed for Render.com Web Service (`uvicorn backend.main:app`), using local SQLite file (`bazarbondhu.db`) which is **ephemeral on Render free/standard disks** unless mounted on a persistent disk or migrated to PostgreSQL.

### Diagram 1: Overall System Architecture (Actual vs. Proposed)

```mermaid
flowchart TB
    subgraph Client ["Client Browser (React 18 + Vite + TypeScript)"]
        UI["Pages: Dashboard, Inventory, Purchase, Expiry, Credit, Assistant, Reports"]
        Dexie[("Dexie.js IndexedDB (HaatBazaarDB)\nshops, products, batches, sales, credits, outbox")]
        LocalEng["Local TS Engines:\nexpiry, discount, purchase, festival, credit, voice regex"]
        UI <--> Dexie
        UI --> LocalEng
        LocalEng --> Dexie
    end

    subgraph Backend ["FastAPI Unified Backend (backend/main.py :8000)"]
        AuthR["/api/auth/*\n(Argon2id + PyJWT + user_outlets)"]
        AIR["/api/ai/chat\n(JWT + verify_outlet_access)"]
        ReadR["/api/v1/* & /api/shops\n(UNAUTHENTICATED Read-Only)"]
        PredR["POST /api/v1/predict\n(UNAUTHENTICATED)"]
        SyncProp["[PROPOSED] /api/v1/products, /batches, /sales, /purchases, /sync"]
        style SyncProp stroke-dasharray: 5 5,fill:#fff3cd,color:#664d03
    end

    subgraph AI_MCP ["Gemini + MCP Subsystem"]
        Gemini["Google Gemini API (google-genai)\nFallback: deterministic_mcp"]
        MCPBridge["backend/mcp_client.py\n(Streamable HTTP :8001/mcp or in-process)"]
        MCPServer["mcp_server/server.py\n6 Read-Only Tools (PRAGMA query_only=ON)"]
        AIR <--> Gemini
        Gemini <-- "Function Calls" --> MCPBridge
        MCPBridge <--> MCPServer
    end

    subgraph ML ["ML Forecasting Subsystem (ml/)"]
        PredSvc["PredictionService\nHGB EXP3 7D + HGB 30D (.joblib)"]
        FeatBld["InferenceFeatureBuilder\n67 SAFE Features"]
        PredR --> PredSvc
        PredSvc --> FeatBld
    end

    subgraph Storage ["Storage & Static Files"]
        SQLite[("SQLite: bazarbondhu.db\n9 tables (poisha units)")]
        CSVs[("DataSets/*.csv\nStatic 365-day Synthetic CSVs\n(sales.csv inside .zip!)")]
        AuthR <--> SQLite
        ReadR --> SQLite
        MCPServer --> SQLite
        FeatBld --> CSVs
    end

    UI -- "Auth & AI Chat (JWT)" --> AuthR
    UI -- "AI Chat (JWT)" --> AIR
    UI -- "Read Summary/Inv/Expiry/Trend (OUT002, OUT003 only)" --> ReadR
    UI -. "NOT WIRED YET" .- PredR
    Dexie -. "Broken /sync/push & /pull (404)" .- SyncProp
    FeatBld -. "[PROPOSED] Read live SQLite sales & batches" .-> SQLite
```

### Diagram 2: AI Forecasting Data Pipeline (Actual vs. Proposed)

```mermaid
flowchart LR
    subgraph Actual ["ACTUAL CURRENT PIPELINE (Static Offline CSVs)"]
        Zip["DataSets/BazarBondhu_AI_Synthetic_Dataset.zip\n(sales.csv 834,819 rows)"]
        CSV["Static CSVs (2025-11-16 to 2026-11-15)\nsales, inventory_batches, wastage, outlet_products,\noutlets, products, promotions_discounts"]
        FB["InferenceFeatureBuilder\nIn-memory NumPy panel (N x 365)\nComputes 67 SAFE features (55 num, 12 cat)"]
        M7["ml/models/7d/hgb_exp3_absolute_error_model.joblib"]
        M30["ml/models/30d/hgb_absolute_error_model.joblib"]
        API["POST /api/v1/predict\n(Returns 7d, 30d, daily implied demand)"]
        NoUI["Frontend Purchase.tsx\n(DISCONNECTED — uses local JS average instead)"]

        Zip -. "Must manually unzip" .-> CSV
        CSV --> FB
        FB --> M7
        FB --> M30
        M7 --> API
        M30 --> API
        API -. "Not called" .- NoUI
    end

    subgraph Proposed ["PROPOSED MVP PIPELINE (Live Business Data -> AI -> Action)"]
        POS["Shopkeeper records Sales & Stock Intake\nin Frontend / FastAPI"]
        LiveDB[("SQLite (sales, inventory_batches, outlet_products)")]
        LiveFB["[PROPOSED] DB-backed Feature Builder\nRolling 7d/14d/28d sales + current stock + calendar\n+ Cold-start fallback for <28d history"]
        LivePred["POST /api/v1/predict + Reorder Calculator\nReorder = max(0, Forecast + SafetyStock - CurrentStock)"]
        DashUI["Purchase.tsx & Dashboard.tsx\nDisplays ML Forecast + Suggested Order Qty"]

        POS --> LiveDB
        LiveDB --> LiveFB
        LiveFB --> LivePred
        LivePred --> DashUI
    end

    style Proposed stroke-dasharray: 5 5
    style LiveFB stroke-dasharray: 5 5,fill:#d1e7dd,color:#0f5132
    style LivePred stroke-dasharray: 5 5,fill:#d1e7dd,color:#0f5132
```

---

## E. Frontend Audit

### Page-by-Page Audit (`frontend/src/App.tsx`)

All routes inside `<Layout />` are wrapped in `<ProtectedRoute />` (redirects to `/login` if `isAuthenticated` in `AuthContext` is false) and `<ErrorBoundary />`.

| Route | Page File | Backend Connection | Local / Mock Data Sources | Key Findings & Bugs |
|---|---|---|---|---|
| `/login` | `Auth.tsx` | **Connected** (`POST /api/auth/login`, `/register`) | Falls back to `localStorage` `hb_registered_users` (`owner`, `admin`) | Stores **plaintext passwords** in `localStorage` (`hb_registered_users`)! `register` creates `shop-${Date.now()}` IDs in Dexie instead of backend `OUT-*` IDs. |
| `/` | `Dashboard.tsx` | **Partial** (`GET /api/v1/dashboard/summary`) | Dexie `products`, `batches`, `sales`, `credits`; `localStorage` `haalkhata_expenses` | Only fetches backend for `shop-garment-01` (`OUT003`), `shop-affluent-01` (`OUT002`), or `OUT*`. Hardcodes cash received as `salesTotal * 0.85` and gross margin as `salesTotal * 0.22`. Weekly `salesChartData` reads `s.totalPrice` / `s.unitPrice` instead of `s.totalAmount` / `s.pricePerUnit` (lines 381). |
| `/inventory` | `Inventory.tsx` | **Partial (Read-Only)** (`GET /api/v1/outlets/{id}/inventory`) | Dexie `products`, `batches` | When backend data loads, renders a read-only list **without Add/Edit/Delete buttons**; `item.is_low_stock` is always `undefined` because backend schema doesn't return it! Local CRUD writes only to Dexie. |
| `/purchase` | `Purchase.tsx` | **None** | Dexie + `engines/purchase.ts` + `VERIFIED_DISTRIBUTORS`, `DISTRIBUTOR_PRICE_COMPARISONS` | **Does NOT call `POST /api/v1/predict`.** All distributor directories, ratings, wholesale prices, and margins are hardcoded mocks. Order confirmation only triggers a toast/WhatsApp URL. |
| `/expiry` | `Expiry.tsx` | **Partial (Summary only)** (`GET /api/v1/expiry/batches`) | `INITIAL_DEMO_BATCHES` (`useState`), Dexie `batches` | Tab 1 (Batch Recognizer) uses hardcoded `Fresh Bun` / `Danish Bread` in `useState` (resets on reload). Tab 2 fetches `backendExpiry` but only displays the 4 KPI summary numbers; the batch cards still render Dexie `batchesWithRisk`! |
| `/discounts` | `Discounts.tsx` | **None** | Dexie `batches`, `products`, `sales` + `engines/discount.ts` | Purely client-side rule engine (`25%`, `15%`, `7%`). Enforces safety rule (`daysRemaining <= 0` returns `null`). Action button just links to `/inventory`. |
| `/network` | `ShopNetwork.tsx` | **None (100% Mocked)** | `INITIAL_PEER_EXCHANGES` (`useState`) | Entirely in-memory state; posts and fulfillments vanish on page reload. |
| `/credit` | `Credit.tsx` | **None (Local Only)** | Dexie `credits`, `sales`; `localStorage` expenses; `INITIAL_SUPPLIER_DUES` (`useState`) | Customer credit works offline in Dexie. Supplier dues reset on reload. SMS uses `sms:` URI; bulk SMS only increments local `smsCount`. |
| `/assistant` | `Assistant.tsx` | **Connected** (`POST /api/ai/chat`) | `generateOfflineReply` using Dexie `products`, `batches`, `sales`, `credits` | Well-integrated! Handles JWT auth, zero-branch blocking, `deterministic_mcp` vs `gemini_live` badges, 401/403/404/5xx handling, and Web Speech mic input. |
| `/reports` | `Reports.tsx` | **Partial** (`GET /api/v1/reports/sales-trend`) | Dexie for category pie, low-stock bar, wastage KPIs | Mixes backend 30d revenue trend with local Dexie inventory/wastage charts on the same page. |
| `/festivals` | `Festivals.tsx` | **None (Hardcoded)** | `FESTIVAL_CALENDAR`, `FESTIVAL_RECOMMENDED_PRODUCTS` (`engines/festival.ts`) | Static 2026–2027 Bangladesh festival calendar and hardcoded surge percentages. |
| `/settings` | `Settings.tsx` | **Broken Sync** (`POST /api/sync/push`, `GET /api/sync/pull`) | `localStorage`, Dexie `outbox`, `perf.ts` | Sync buttons fail because `/api/sync/push` and `/api/sync/pull` do not exist on backend. |

### Additional Frontend Findings
- **Navigation mismatch (`Layout.tsx` vs `Sidebar.tsx`):** `Sidebar.tsx` includes `/network` ("দোকান নেটওয়ার্ক") and has Haalkhata branding, whereas the mobile drawer in `Layout.tsx` omits `/network` and still displays `হাট-বাজার / Haat-Bazaar`.
- **Header Notification Bug (`Header.tsx`):** Live notifications inspect `b.currentQuantity` (lines 97, 104, 118) and `c.dueAmount` (line 134), whereas `Batch` in `types/index.ts` defines `quantity` and `Credit` defines `amount`.
- **API Contract Mismatch (`api.ts` vs `backend/schemas/business.py`):**
  - `api.ts` `ExpiryBatchesResponse` expects `days_horizon`, backend returns `window_days`.
  - `api.ts` `OutletInventoryItem` expects `reorder_point` and `is_low_stock`, backend omits both.
- **State Management & Validation:** Uses React Context (`AuthContext`, `ShopContext`, `ThemeProvider`, `LanguageProvider`) + Dexie `useLiveQuery`. Even though `react-hook-form`, `zod`, and `@hookform/resolvers` are listed in `frontend/package.json`, forms use manual `useState` + `if (!field.trim())` checks.
- **Responsive Design & Error/Loading Handling:** Mobile-first Tailwind layout with `Sidebar` (desktop `lg:`), drawer (mobile), `BottomNav`, `ErrorBoundary` around every route, and loading spinners/states on async pages.

---

## F. Backend Audit

### Core Structure
- **Entry Point:** `backend/main.py` (FastAPI `1.0.0`, lifespan initializes SQLite `Base.metadata.create_all`, seeds core tables if `outlets` is empty — **not** `sales` or `wastage_records` — and loads `PredictionService` singleton from `ml/`).
- **Exception Handling & Logging:** Global handlers for `HTTPException` (`NOT_FOUND`, `INVALID_REQUEST`, `SERVICE_UNAVAILABLE`) and unhandled `Exception` (`INTERNAL_SERVER_ERROR` HTTP 500 JSON). Standard Python `logging`.
- **Middleware:** `CORSMiddleware` with explicit origin whitelist + regex `^https:\/\/haalkhata(-[a-z0-9-]+)?\.vercel\.app$`.
- **Business Logic Location:** Currently split directly inside router handlers (`dashboard.py`, `inventory.py`, `expiry.py`, `reports.py`, `auth.py`) and `mcp_server/tools/*.py` (significant SQL query duplication between `backend/routers/*` and `mcp_server/tools/*`).

### Complete Backend API Inventory

| Method | Endpoint | Purpose | Authentication | Status |
|---|---|---|---|---|
| `GET` | `/` | Root API metadata & status | None | **Implemented** |
| `GET` | `/health` | Legacy ML service readiness & date bounds | None | **Implemented** |
| `GET` | `/api/health` | Unified DB + ML health check | None | **Implemented** |
| `GET` | `/api/shops` | List up to 200 outlets (`area_type` filter) | **None (Security gap)** | **Implemented** |
| `POST` | `/api/auth/register` | Register owner + branches, Argon2id hash, 24h JWT | None (Public) | **Implemented** |
| `POST` | `/api/auth/login` | Authenticate, auto-upgrade SHA256->Argon2id, 24h JWT | None (Public) | **Implemented** |
| `GET` | `/api/auth/me` | Current user profile & authorized branches | JWT (`get_current_user`) | **Implemented** |
| `GET` | `/api/auth/branches` | List user's authorized branches | JWT (`get_current_user`) | **Implemented** |
| `POST` | `/api/auth/branches` | Create & link new branch to user | JWT (`get_current_user`) | **Implemented** |
| `GET` | `/api/auth/verify-access/{outlet_id}` | Verify user owns/manages `outlet_id` | JWT + `verify_outlet_access` | **Implemented** |
| `GET` | `/api/v1/dashboard/summary` | Outlet inventory/expiry/sales KPIs | **None (Security gap)** | **Implemented (Read-Only)** |
| `GET` | `/api/v1/outlets/{outlet_id}/inventory` | Paginated active positive-stock inventory | **None (Security gap)** | **Implemented (Read-Only; missing `is_low_stock`/`reorder_point`)** |
| `GET` | `/api/v1/expiry/batches` | Upcoming vs. expired batches + cost exposure | **None (Security gap)** | **Implemented (Read-Only)** |
| `GET` | `/api/v1/reports/sales-trend` | Continuous daily revenue & units sold (zero-filled) | **None (Security gap)** | **Implemented (Read-Only)** |
| `POST` | `/api/v1/predict` | 7d & 30d ML demand forecast | **None (Security gap)** | **Implemented (Reads static CSVs, not SQLite)** |
| `GET` | `/api/v1/products/{outlet_id}` | List catalog products from ML `FeatureBuilder` | **None** | **Implemented (Reads static CSVs)** |
| `GET` | `/api/ai/health` & `/api/ai/status` & `/ai/health` | AI Copilot config status | None | **Implemented** |
| `POST` | `/api/ai/chat` & `/ai/chat` | Bilingual Gemini + MCP copilot | JWT + `verify_outlet_access` | **Implemented** |
| `POST` | `/api/sync/push` | Push Dexie `outbox` mutations | N/A | **Not implemented** (Called by `frontend/src/lib/api.ts`) |
| `GET` | `/api/sync/pull` | Pull server changes since timestamp | N/A | **Not implemented** (Called by `frontend/src/lib/api.ts`) |
| `POST` | `/api/shops/{shopId}/assistant` | Legacy assistant endpoint in `api.ts` | N/A | **Not implemented** (Superseded by `/api/ai/chat`) |

### Missing Endpoints Required for Hackathon MVP
1. `POST /api/v1/outlets/{outlet_id}/products` (and `PUT`/`DELETE`) — Create/update outlet catalog items & reorder points in SQLite.
2. `POST /api/v1/outlets/{outlet_id}/batches` — Record incoming stock / purchases (`inventory_batches` + optional `purchase_orders`).
3. `POST /api/v1/outlets/{outlet_id}/sales` — Record POS sales transaction, atomically decrement `inventory_batches.remaining_quantity` (FEFO), and insert into `sales`.
4. `POST /api/v1/outlets/{outlet_id}/wastage` — Quarantine/write off expired batches (`wastage_records` + update `batch_status = 'Expired'`/`'Wasted'`).
5. `GET/POST /api/v1/outlets/{outlet_id}/reorder-recommendations` — Combine ML forecast (`PredictionService` or live-DB forecasting) with current SQLite stock and `reorder_point`.

---

## G. Database Audit

### Relational Schema (`backend/models.py` — SQLite `bazarbondhu.db`)

All monetary columns store integer **poisha** (`1 BDT = 100 poisha`). SQLite runs in `WAL` mode with `PRAGMA foreign_keys = ON`.

| Table | Primary Key | Foreign Keys | Key Constraints & Indexes | Notes |
|---|---|---|---|---|
| `outlets` | `outlet_id` (`String(32)`) | — | `ix_outlets_area_type` | 200 synthetic outlets + demo/registered outlets |
| `products` | `product_id` (`String(32)`) | — | `ix_products_category` | 260 global catalog products; missing `wastage_records` relationship |
| `suppliers` | `supplier_id` (`String(32)`) | — | — | 120 suppliers; no `outlet_suppliers` link table in DB |
| `outlet_products` | `outlet_product_id` (`String(32)`) | `outlet_id` -> `outlets`, `product_id` -> `products`, `preferred_supplier_id` -> `suppliers` | `UNIQUE(outlet_id, product_id)`, indexes on `outlet_id`, `product_id` | Stores per-store price, cost, `minimum_stock_level`, `maximum_stock_level`, `reorder_point` |
| `inventory_batches` | `batch_id` (`String(32)`) | `outlet_id` -> `outlets`, `product_id` -> `products`, `supplier_id` -> `suppliers` | `ix_batch_outlet_prod_status`, `ix_batch_outlet_expiry`, indexes on `batch_received_date`, `expiry_date`, `batch_status` | Supports multiple batches per product per outlet; `expiry_date` is `NOT NULL` |
| `sales` | `sale_id` (`String(32)`) | `outlet_id` -> `outlets`, `product_id` -> `products`, `batch_id` -> `inventory_batches` | `ix_sales_outlet_date`, `ix_sales_outlet_prod_date`, indexes on `transaction_id`, `batch_id`, `sale_date` | Daily/line sales; `total_cost_bdt` from `sales.csv` is NOT stored (recomputed as `quantity_sold * unit_cost_price_poisha`) |
| `wastage_records` | `wastage_id` (`String(32)`) | `outlet_id` -> `outlets`, `product_id` -> `products`, `batch_id` -> `inventory_batches` | `ix_wastage_outlet_date` | Missing ORM `relationship("Product")` |
| `users` | `id` (`String(64)`) | — | `UNIQUE(username)` | Stores Argon2id `password_hash`, profile & `created_at` (as `String(32)`) |
| `user_outlets` | `id` (`Integer` autoinc) | `user_id` -> `users`, `outlet_id` -> `outlets` | `UNIQUE(user_id, outlet_id)` | Multi-branch ownership RBAC (`owner`, `manager`, `cashier`, `is_primary`) |

### Client-Side Database (`frontend/src/db/schema.ts` — Dexie.js `HaatBazaarDB`)
- `shops` (`&id, updatedAt, deleted`)
- `products` (`&id, shopId, category, updatedAt, deleted`)
- `batches` (`&id, productId, shopId, expiryDate, updatedAt, deleted`)
- `sales` (`&id, batchId, productId, shopId, soldAt, updatedAt, deleted`)
- `credits` (`&id, shopId, isPaid, updatedAt, deleted`)
- `outbox` (`&id, table, recordId, createdAt`)

### Diagram 3: Database ER Diagram (Actual SQLite + Client Dexie + Missing Tables)

```mermaid
erDiagram
    USERS ||--o{ USER_OUTLETS : owns_or_manages
    OUTLETS ||--o{ USER_OUTLETS : assigned_to
    OUTLETS ||--o{ OUTLET_PRODUCTS : stocks
    PRODUCTS ||--o{ OUTLET_PRODUCTS : cataloged_in
    SUPPLIERS ||--o{ OUTLET_PRODUCTS : preferred_for
    OUTLETS ||--o{ INVENTORY_BATCHES : holds
    PRODUCTS ||--o{ INVENTORY_BATCHES : batched_as
    SUPPLIERS ||--o{ INVENTORY_BATCHES : supplies
    OUTLETS ||--o{ SALES : records
    PRODUCTS ||--o{ SALES : sold_in
    INVENTORY_BATCHES ||--o{ SALES : depletes
    OUTLETS ||--o{ WASTAGE_RECORDS : logs
    PRODUCTS ||--o{ WASTAGE_RECORDS : spoiled_item
    INVENTORY_BATCHES ||--o{ WASTAGE_RECORDS : written_off

    DEXIE_SHOPS ||--o{ DEXIE_PRODUCTS : local_catalog
    DEXIE_PRODUCTS ||--o{ DEXIE_BATCHES : local_batches
    DEXIE_SHOPS ||--o{ DEXIE_CREDITS : offline_bakir_khata
    DEXIE_OUTBOX }o..|| DEXIE_SHOPS : queues_unsynced_writes

    OUTLETS ||--o{ PROPOSED_PURCHASE_ORDERS : "[PROPOSED]"
    SUPPLIERS ||--o{ PROPOSED_PURCHASE_ORDERS : "[PROPOSED]"
    OUTLETS ||--o{ PROPOSED_CUSTOMER_CREDITS : "[PROPOSED]"

    USERS {
        string id PK
        string username UK
        string password_hash
        string role
    }
    USER_OUTLETS {
        int id PK
        string user_id FK
        string outlet_id FK
        string role
        bool is_primary
    }
    OUTLETS {
        string outlet_id PK
        string outlet_name
        string area_type
    }
    PRODUCTS {
        string product_id PK
        string product_name
        string product_name_bn
        string unit
        int average_cost_price_poisha
        int average_selling_price_poisha
    }
    OUTLET_PRODUCTS {
        string outlet_product_id PK
        string outlet_id FK
        string product_id FK
        int selling_price_poisha
        int purchase_cost_poisha
        int reorder_point
        int minimum_stock_level
        int maximum_stock_level
    }
    INVENTORY_BATCHES {
        string batch_id PK
        string outlet_id FK
        string product_id FK
        string supplier_id FK
        date expiry_date
        int initial_quantity
        int remaining_quantity
        string batch_status
    }
    SALES {
        string sale_id PK
        string transaction_id
        string outlet_id FK
        string product_id FK
        string batch_id FK
        date sale_date
        int quantity_sold
        int total_sales_poisha
    }
    WASTAGE_RECORDS {
        string wastage_id PK
        string outlet_id FK
        string product_id FK
        string batch_id FK
        date wastage_date
        int wasted_quantity
        int total_wastage_value_poisha
    }
```

### Database Design Problems & Missing Relationships
1. **No Customer Credit table (`credits` / `customers`) in SQLite:** Customer credit lives solely in client IndexedDB (`Dexie.js`), so multi-device sync fails and server-side AI (`get_customer_dues`) cannot read actual customer dues.
2. **No Purchase Order tables in SQLite:** `DataSets/purchase_orders.csv` and `purchase_order_items.csv` exist as CSVs, not in `backend/models.py`.
3. **No Supplier Pricing / Outlet-Supplier table in SQLite:** `DataSets/outlet_suppliers.csv` is omitted from `backend/models.py`, blocking real distributor price comparison.
4. **Partial Auto-Seeding in `backend/main.py`:** On startup, `lifespan` only seeds `outlets`, `products`, `suppliers`, `outlet_products`, `inventory_batches` if `outlets` is empty — it **skips `sales` and `wastage_records`**, leaving sales analytics empty unless `backend/scripts/seed_db.py` is run manually.
5. **Broken `DbProducts` compound index query (`frontend/src/db/hooks.ts`):** Queries `.where('[shopId+deleted]')`, which is not declared in `schema.ts` (`'&id, shopId, category, updatedAt, deleted'`), forcing it to hit `.catch()` fallback on every render.
6. **Check constraints missing:** SQLite columns lack `CHECK(remaining_quantity >= 0)` or `CHECK(quantity_sold > 0)`.

---

## H. AI/ML SYSTEM AUDIT — VERY IMPORTANT

### 1. Demand Forecasting Audit

- **Does a real forecasting pipeline exist?** **Yes — in `ml/`, independently trained and verified.** However, it is **offline/static-CSV bound** and **not integrated** with live operational writes or the frontend UI.
- **Input Data & Time-Series Structure:** Built from 7 synthetic CSVs in `DataSets/` (`sales.csv`, `inventory_batches.csv`, `wastage_records.csv`, `outlet_products.csv`, `outlets.csv`, `products.csv`, `promotions_discounts.csv`) across a fixed 365-day panel (`2025-11-16` to `2026-11-15`, `13,256` `(outlet_id, product_id)` pairs).
- **Data Splits (Purged Temporal Split):**
  - **Training:** `2025-12-13` to `2026-07-01` (201 origin dates, `2,664,456` rows; days `0..26` consumed as 28-day lag warmup).
  - **Purge Gap:** `2026-07-02` to `2026-07-31` (30 days, 0 rows — prevents 30-day target window leakage).
  - **Validation (7d):** `2026-08-01` to `2026-11-08` (100 dates, `1,325,600` rows).
  - **Validation (30d):** `2026-08-01` to `2026-10-16` (77 dates, `1,020,712` rows).
- **Feature Engineering (`ml/inference/feature_builder.py`):** **67 SAFE features** (55 numerical, 12 categorical):
  - 19 historical sales lags & rolling stats (`1d, 2d, 3d, 7d, 14d, 28d` lags; `7d/14d/28d` sum/mean/std; `7d/28d` max and nonzero days).
  - 14 inventory features (`current_stock_quantity`, `stock_received_7d/28d`, `stock_wastage_7d/28d`, `days_since_last_restock`, `stock_to_recent_sales_ratio`, `reorder_point`, `minimum/maximum_stock_level`, `stock_expiring_next_7d/30d`, `nearest_expiry_days`, `expiring_batch_count`).
  - 8 outlet features, 9 product features, 2 pair pricing features.
  - 12 calendar/Bangladesh festival features (`day_of_week`, `is_weekend` [Fri/Sat], `is_month_start`, `is_month_end`, `is_ramadan`, `is_eid_fitr`, `is_eid_adha`, `is_pohela_boishakh`, `is_durga_puja`).
  - 3 promotion features (`promotion_active_at_origin`, `promotion_days_last_7d/28d`).
  - 5 conditional/leaky features explicitly excluded (`outlet_average_daily_demand`, `average_selling_price_bdt`, `average_cost_price_bdt`, `average_restock_frequency_days`, `days_until_next_festival`).
- **Model Selection & Observed Benchmarks (from `ml/reports/phase3_hgb_exp3_7d_metrics.json`, `phase3_hgb_30d_metrics.json`, `phase3_final_model_verification.md`):**

| Horizon | Model | MAE (Units) | RMSE | WAPE (%) | Mean Bias |
|---|---|---|---|---|---|
| **7-Day** (1,325,600 rows) | Rolling 28d Baseline | 7.0658 | 12.6544 | 73.96% | +0.0443 |
| **7-Day** | Ridge Regression (Stage 3.3) | 7.3907 | 13.0554 | 77.36% | +3.1921 |
| **7-Day** | HGB EXP1 (`squared_error`, 67F) | 6.0598 | 10.9528 | 63.43% | +0.8005 |
| **7-Day** | HGB EXP2 (`squared_error`, No-Inv 52F) | 6.1340 | 11.0472 | 64.21% | +0.0185 |
| **7-Day** | **HGB EXP3 (`absolute_error`, 67F, Clipped)** | **5.8486** | **10.8431** | **61.22%** | **-0.4567** |
| **30-Day** (1,020,712 rows) | Rolling 28d Baseline | 17.7550 | 32.0077 | 43.19% | +0.0623 |
| **30-Day** | Ridge Regression (Stage 3.3) | 13.2412 | 22.2746 | 32.21% | +5.0930 |
| **30-Day** | **HGB 30D (`absolute_error`, 67F, Clipped)** | **10.9066** | **19.1755** | **26.53%** | **+0.6293** |

- **Critical ML Gaps for Live MVP Use:**
  1. **Hardcoded CSV Calendar (`2025-11-16` to `2026-11-15`):** Calling `/api/v1/predict` with `forecast_date = "2026-12-25"` (today!) raises `ValueError: Forecast date '2026-12-25' is outside the valid timeline range` -> HTTP 400!
  2. **Requires 28 days of history & catalog membership:** Newly registered owners/products (`OUT-DEMO-*` or user-created SKUs) are not in `DataSets/outlet_products.csv`, so `/api/v1/predict` immediately returns HTTP 404.
  3. **Stock-censored targets:** Targets measure *observed* sales capped by inventory, not unconstrained demand; `absolute_error` optimizes the median (`-0.46` bias on 7d), so replenishment needs a safety-stock buffer.
  4. **Verification Note:** `ml/reports/phase3_final_model_verification.md` reports `25/25` checks passed on `2026-11-17`, **but we did not re-run `verify_final_models.py` during this audit** because `DataSets/sales.csv` is compressed inside `BazarBondhu_AI_Synthetic_Dataset.zip` and `ml/data/*.csv` / `ml/predictions/*.csv` are gitignored and absent on disk.

- **Evaluation of Modeling Approaches for a Hackathon MVP:**
  - *Moving Averages / Exponential Smoothing (SES/Holt-Winters):* **Best cold-start fallback** for brand-new shopkeeper SKUs with 3–27 days of live SQLite history (zero training overhead, works per-SKU immediately).
  - *ARIMA / SARIMA:* **Impractical** for per-SKU hackathon inference — slow to fit across hundreds of intermittent/zero-inflated SKUs and fragile on short live histories.
  - *Prophet:* **Overkill / heavy dependency** (`cmdstanpy` install risk) and struggles with zero-inflated SKU counts unless aggregated.
  - *Random Forest:* Slower and much larger `.joblib` memory footprint than histogram trees on 2.66M rows.
  - *XGBoost / LightGBM:* Strong tabular alternatives, **but unnecessary to rebuild** because `sklearn.ensemble.HistGradientBoostingRegressor` (`EXP3`) is already trained, serialized (~140–169 KB), fast (<2 ms/prediction once loaded), and has zero extra C++ wheel risks.
  - **Most Practical MVP Architecture:** Keep the already-trained **HGB (`EXP3` 7d & 30d)** for known catalog SKUs (adapting `FeatureBuilder` to read SQLite + support current dates/latest state), and pair it with a **Weighted Moving Average / Exponential Smoothing fallback** for brand-new owner SKUs with `< 28` days of history.

### 2. Festival and Seasonal Forecasting
- **Bangladesh Factors:** Ramadan (pre-shopping surge in oil, lentils, chickpeas, dates, beverages), Eid-ul-Fitr (peak surge in vermicelli/semai, sugar, milk, ghee, aromatic rice), Eid-ul-Adha (cooking oil, spices, onion/garlic, salt), Pohela Boishakh (mustard oil, snacks, beverages), Durga Puja (sweets, dairy, ghee), plus Winter/Summer/Monsoon and monthly payday cycles.
- **Required Data & Features:** Multi-year historical sales tagged with **lunar (Hijri) calendar offsets** (`days_to_ramadan`, `days_to_eid_fitr`, `days_to_eid_adha`, since Hijri dates shift ~11 days earlier every Gregorian year!) + product category interactions. Currently `feature_builder.py` hardcodes **2026 dates only** (`2026-02-18` Ramadan, `2026-03-19` Eid-ul-Fitr, `2026-05-26` Eid-ul-Adha), so those flags evaluate to `0` for 2027!

### 3. Inventory Intelligence (Rule-Based vs. ML)
- **Rule-Based (Implemented):**
  - Reorder threshold comparison: `current_stock <= reorder_point` (`backend/routers/dashboard.py`, `mcp_server/tools/inventory.py`).
  - Frontend reorder formula (`engines/purchase.ts`): `max(0, ceil(avgDailySales * planningDays * areaMultiplier + avgDailySales * safetyStockDays - currentStock))`.
  - 4-tier expiry classification & markdown schedule (`mcp_server/tools/expiry.py`, `engines/discount.ts`, `haalkhataFeatures.ts`).
- **ML-Assisted (Missing Wiring):** Combining `forecast_7d` / `forecast_30d` from `HGBDemandForecaster` with `current_stock` and `stock_expiring_next_7d` to compute dynamic stockout risk, overstock days-of-supply, and recommended reorder quantity.

### 4. AI Recommendations
- **What to reorder & how much:** Partially available via local rule (`Purchase.tsx`) and MCP `get_low_stock` (`deficit = threshold - stock`), **not** yet powered by ML `POST /api/v1/predict`.
- **When to order:** Not dynamically computed using `supplier.average_delivery_time_days` (lead-time demand).
- **Demand increase alerts:** Hardcoded festival cards (`Festivals.tsx`); not connected to live ML predictions.
- **Promotional discounts:** Rule-based (`Discounts.tsx`, `Expiry.tsx`, MCP `check_expiry`); no price-elasticity ML model.

### 5. AI Evaluation
- **Recommended Metrics:**
  - **WAPE** ($\frac{\sum |y - \hat{y}|}{\sum y}$) and **MAE** (units) — **strongly preferred over MAPE**, because grocery SKU daily/weekly sales contain many zeros (`target = 0`), where MAPE explodes/is undefined.
  - **RMSE** (penalizes large stockout-causing misses on high-velocity staples) and **Mean Bias** ($\frac{1}{n}\sum (\hat{y} - y)$, tracks systematic under/over-ordering).
  - **Demonstrating usefulness in the demo:** Show side-by-side backtest comparison on real `DataSets` SKUs: **HGB EXP3 (61.22% WAPE 7d / 26.53% WAPE 30d)** vs. **Rolling 28d Baseline (73.96% / 43.19%)** vs. **Ridge (77.36% / 32.21%)**, plus a live API call comparing forecast vs. current stock -> reorder recommendation.

### 6. AI/ML Implementation Status Classification

| AI Capability | Classification | Evidence / Files |
|---|---|---|
| Conversational Copilot (`/api/ai/chat`) | **External AI API + Rule-Based Fallback** | `backend/ai_service.py` (`google-genai` Gemini function calling + `_deterministic_fallback`), `backend/mcp_client.py`, `mcp_server/server.py` |
| 7-Day & 30-Day Demand Forecasting (`/api/v1/predict`) | **Real Trained Model** (`HistGradientBoostingRegressor`) | `ml/models/7d/hgb_exp3_absolute_error_model.joblib` (140 KB), `ml/models/30d/hgb_absolute_error_model.joblib` (169 KB), `ml/models/forecaster.py`, `ml/inference/prediction_service.py`, `ml/inference/feature_builder.py` |
| Baseline & Linear Benchmarks | **Real Trained Models / Scripts** | `ml/models/7d/ridge_model.joblib`, `ml/models/30d/ridge_model.joblib`, `ml/scripts/train_baselines.py`, `train_linear.py`, `train_hgb*.py` |
| Smart Purchase Suggestion (`Purchase.tsx`) | **Rule-Based Logic** (Disconnected from ML) | `frontend/src/engines/purchase.ts` (`AREA_MULTIPLIERS`) |
| Expiry & FEFO Discounting (`Expiry.tsx`, `Discounts.tsx`) | **Rule-Based Logic** | `frontend/src/engines/expiry.ts`, `discount.ts`, `mock/haalkhataFeatures.ts`, `mcp_server/tools/expiry.py` |
| Voice Bookkeeping (`VoiceBookkeepingModal.tsx`) | **Rule-Based Regex Parser** (Browser Speech API) | `frontend/src/mock/haalkhataFeatures.ts` (`parseNaturalLanguageTransaction`) |
| Festival Demand Forecasting (`Festivals.tsx`) | **Mock / Hardcoded Rules** | `frontend/src/engines/festival.ts` |
| Near-Expiry Price Elasticity / Dynamic Reorder Optimization | **Not implemented** | — |

**ML Dependencies (`ml/requirements.txt` & `requirements.txt`):** `scikit-learn==1.5.1`, `pandas>=2.2.0`, `numpy>=1.26.0,<2.1.0` (note: `ml/requirements.txt` pins `numpy==2.4.4` while root `requirements.txt` pins `numpy>=1.26.0,<2.1.0` — potential conflict!), `joblib>=1.4.0`, `google-genai>=3.6.1`, `mcp>=2.3.0`.

---

## I. Dataset and Data Strategy

### Existing Datasets (`DataSets/`)
- **Source & Provenance:** 100% synthetic dataset generated deterministically (`seed=20261116`), explicitly labeled in `DataSets/README.md`: *"All records are synthetic; not actual Bangladesh retailer/customer/supplier data"*.
- **Date Range:** `2025-11-16` to `2026-11-15` (365 days), BDT currency, ISO dates.
- **On-Disk State vs. Archive:** `DataSets/BazarBondhu_AI_Synthetic_Dataset.zip` (21 MB) contains **22 files**. On disk, 21 files are extracted, **but `sales.csv` (105.7 MB, 834,819 rows) is NOT extracted** because `DataSets/sales.csv` is gitignored!

| File | Rows (Data rows) | Columns / Purpose | Quality & Suitability |
|---|---|---|---|
| `outlets.csv` | 200 | 26 cols (`outlet_id`, location, `area_type`, `business_size`, refrigeration, POS) | Clean; 0 nulls in keys |
| `products.csv` | 260 | 18 cols (`product_id`, English/Bangla names, category, unit, shelf life, cost/sell prices) | Clean; local BD staples |
| `outlet_products.csv` | 13,256 | 12 cols (`outlet_id`, `product_id`, prices, min/max/reorder point, avg demand) | Clean; 0 nulls |
| `suppliers.csv` | 120 | 12 cols (`supplier_id`, type, delivery days, reliability, payment terms) | Clean |
| `outlet_suppliers.csv` | 854 | 9 cols (outlet-supplier relationship, price level, preferred flag) | Clean (not in SQLite) |
| `inventory_batches.csv` | 80,216 | 13 cols (`batch_id`, received/mfg/expiry dates, init/remaining qty, cost/sell) | Clean; expiry > mfg verified |
| `sales.csv` *(in `.zip` only)* | 834,819 | 15 cols (daily outlet-product-batch aggregate lines, qty, prices, discount, payment, segment) | **Daily aggregate, NOT individual basket receipts**; stock-constrained |
| `daily_outlet_metrics.csv` | 73,000 | 11 cols (200 outlets × 365 days; revenue, profit, tx count) | Reconciles to `sales.csv` |
| `wastage_records.csv` | 3,237 | 9 cols (`wastage_id`, `batch_id`, qty, reason, value) | Clean |
| `purchase_orders.csv` / `_items.csv` | 800 / 53,024 | PO headers & line items linked to batches | Clean (not in SQLite) |
| `promotions_discounts.csv` | 800 | Promo dates, original vs discounted price, reason | Clean (not in SQLite) |
| `calendar_events.csv` | 10 | Synthetic 2026 seasonal/festival windows | Illustrative only |
| `area_profiles.csv` | 200 | Demographic profiles per outlet | Clean |

- **Data Strategy Recommendation:**
  1. **Synthetic Data (`DataSets/`):** Keep for pre-trained model weights, demo outlet showcases (`OUT001`–`OUT200`), and ML evaluation benchmarks.
  2. **Demo Data (`frontend/src/mock/data.ts`):** Align IDs with backend outlets or retire client-only mock seeding once backend write APIs exist.
  3. **Live Business Data (MVP Target):** Record real shopkeeper products, batches, and sales directly into SQLite (`bazarbondhu.db`) via new FastAPI write endpoints, and bridge live SQLite history into `PredictionService` (using HGB when `>= 28` days of history exist, and a Moving Average / Exponential Smoothing fallback for new SKUs).

---

## J. Security and Reliability

### Security & Reliability Audit

| Area | Status | Findings & Critical Vulnerabilities |
|---|---|---|
| **Authentication & Passwords** | **Mixed** | Backend uses strong Argon2id (`time_cost=3, memory_cost=65536, parallelism=4`) + HS256 JWT (24h). **Vulnerability 1:** `AuthContext.tsx` stores **plaintext passwords** in `localStorage` under `hb_registered_users` (`password: cleanPassword`). **Vulnerability 2:** `seed_default_users_if_needed` creates `admin`/`owner` with weak `password123` on every deployment, and `AuthContext.tsx` still accepts `admin/admin123` offline. |
| **RBAC & Outlet Isolation** | **Critical Gap on Business Routes** | `verify_outlet_access` works well on `/api/ai/chat` and `/api/auth/verify-access/{outlet_id}`. **CRITICAL VULNERABILITY:** `GET /api/v1/dashboard/summary`, `GET /api/v1/outlets/{outlet_id}/inventory`, `GET /api/v1/expiry/batches`, `GET /api/v1/reports/sales-trend`, `GET /api/shops`, `POST /api/v1/predict`, and `GET /api/v1/products/{outlet_id}` have **NO authentication (`get_current_user`) and NO `verify_outlet_access` check**! Any unauthenticated caller can enumerate and read any store's revenue, inventory, and expiry losses. |
| **Input Validation & SQL Injection** | **Strong** | Pydantic v2 schemas + SQLAlchemy parameterized queries (`select(...)`) + MCP `PRAGMA query_only = ON`. No raw string SQL interpolation found in endpoints. |
| **CORS & Secrets** | **Good** | CORS restricts origins to Vercel/Render/localhost whitelists (`backend/main.py`). `.env` is gitignored, `JWT_SECRET_KEY` fails closed with HTTP 500 if missing. **Note:** `ml/api/main.py` (legacy) has looser CORS defaults. |
| **Dependency & Runtime Reliability** | **Critical Risks** | 1. `backend/mcp_client.py` line 19 does `import httpx2` — **not listed in `requirements.txt`** (only `httpx>=0.28.0` is listed), which will crash on clean environments!<br>2. `DataSets/sales.csv` is not extracted on disk -> `InferenceFeatureBuilder` crashes on startup unless unzipped.<br>3. `backend/main.py` lifespan does not seed `sales` or `wastage_records`.<br>4. `vercel.json` at root uses `cd Frontend` (wrong case -> fails on Linux).<br>5. Render ephemeral disk will lose SQLite `bazarbondhu.db` on redeploy/restart. |

---

## K. Installation and Execution Guide

*(Derived from actual configuration files; note that `.env`, `bazarbondhu.db`, extracted `DataSets/sales.csv`, and `frontend/node_modules` are currently absent in this workspace.)*

### 1. Prerequisites & Environment Variables
```bash
# Python 3.13.5 (per .python-version / ml/requirements.txt) & Node.js 18+
cp .env.example .env
# Edit .env and set:
#   JWT_SECRET_KEY=<strong-random-32+-char-secret>
#   GEMINI_API_KEY=<your-google-gemini-api-key>   # Optional; falls back to deterministic_mcp if blank
#   GEMINI_MODEL=gemini-3.5-flash
```

### 2. Extract Dataset & Seed SQLite Database
```bash
# Extract sales.csv (required by ML FeatureBuilder and seed_db.py!)
unzip -o DataSets/BazarBondhu_AI_Synthetic_Dataset.zip sales.csv -d DataSets/

# Install Python dependencies
pip install -r requirements.txt
# NOTE: Due to a bug in backend/mcp_client.py line 19 (`import httpx2`),
# either install httpx2 (`pip install httpx2`) or fix line 19 to `import httpx`.

# Seed SQLite database (bazarbondhu.db) with all tables including sales & wastage
python3 backend/scripts/seed_db.py --reset
```

### 3. Start MCP Server, Backend API, and Frontend
```bash
# Terminal 1 (Optional — backend falls back to in-process MCP if port 8001 isn't running)
python3 -m mcp_server.server --transport streamable-http --host 127.0.0.1 --port 8001

# Terminal 2: Unified FastAPI Backend (includes ML PredictionService + Auth + AI + Business APIs)
python3 -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload

# Terminal 3: React + Vite Frontend
cd frontend
npm install
npm run dev
```

### 4. Running Tests
```bash
# Frontend Vitest suite (in frontend/)
cd frontend && npm test

# Backend & MCP tests (requires extracted DataSets/sales.csv & seeded bazarbondhu.db)
python3 backend/tests/test_auth_and_branches.py
python3 backend/tests/test_ai_agent.py
python3 backend/tests/test_business_apis.py
python3 backend/tests/test_unified_api.py
python3 backend/tests/test_product_mapping_audit.py
python3 -m unittest discover -s mcp_server/tests

# ML inference & API tests (requires extracted DataSets/sales.csv)
python3 ml/inference/test_feature_builder.py
python3 ml/inference/test_prediction_service.py
python3 ml/api/test_api.py
```

---

## L. Current Project Health

| Component | Status | Evidence | Main Problem |
|---|---|---|---|
| **Frontend** | **Partially Implemented** | 12 React pages (`frontend/src/pages/`), Dexie offline DB, Vitest tests exist | `node_modules` not installed locally; many pages (`Purchase`, `Credit`, `ShopNetwork`, `Discounts`, `Festivals`) are local/mocked; field bugs in `Header.tsx` & `Dashboard.tsx`; `Purchase.tsx` never calls `/api/v1/predict` |
| **Backend** | **Read-Only + Auth/AI** | `backend/main.py`, 9 routers, `ai_service.py` | Zero CRUD write endpoints for products, batches, sales, purchases, or credits; missing `/api/sync/push` & `/pull`; read endpoints lack JWT auth; `httpx2` dependency mismatch |
| **Database** | **Schema Ready, Unseeded on Disk** | `backend/models.py` (9 tables), `seed_db.py`, `Dexie` (`schema.ts`) | `bazarbondhu.db` & `DataSets/sales.csv` not extracted on disk; `lifespan` doesn't seed `sales`; no SQLite tables for customer credits, POs, or supplier prices; client Dexie & SQLite are disconnected |
| **Authentication** | **Mostly Implemented** | `backend/routers/auth.py`, `security.py`, `AuthContext.tsx` | Works end-to-end with Argon2id + JWT + `user_outlets`, but `AuthContext` saves plaintext passwords in `localStorage` and demo users map to empty `OUT-DEMO-*` outlets |
| **AI/ML** | **Split: Copilot Live / ML Isolated** | `backend/ai_service.py`, `mcp_server/`, `ml/models/*.joblib` | Gemini + MCP Copilot is well-integrated; ML HGB models work in isolation but are unused by frontend and don't read SQLite |
| **Forecasting** | **Trained Offline Only** | `ml/inference/feature_builder.py`, `prediction_service.py` | Static 365-day CSV panel (`2025-11-16`–`2026-11-15`); crashes on today's date (`2026-12-25`) or any newly created SKU |
| **Integration** | **Broken / Incomplete** | `frontend/src/lib/api.ts` vs `backend/routers/*` | Sync endpoints 404; `Inventory.tsx` `is_low_stock` missing from backend; `Expiry.tsx` `window_days` vs `days_horizon`; `shop-student-01` & new shops unmapped to backend data |
| **Testing** | **Unverified Locally (Comprehensive Test Files Exist)** | `frontend/**/*.test.ts`, `backend/tests/*.py`, `mcp_server/tests/*.py`, `ml/**/test_*.py` | Couldn't execute `vitest` (`node_modules` missing) or backend integration tests (`bazarbondhu.db` & `sales.csv` absent on disk); `verify_final_models.py` ran previously on `2026-11-17` per report |
| **Deployment** | **Broken Configs** | `vercel.json`, `frontend/vercel.json`, `backend/main.py` | Root `vercel.json` references `Frontend` (wrong case); SQLite on Render is ephemeral; `httpx2` missing from `requirements.txt`; `sales.csv` >100 MB not in git |

---

## M. Critical Issues and Technical Debt (Prioritized by Severity)

### Critical (Blockers for Working Demo & Security)
1. **No Backend Write Endpoints for Core Business Loop:** `backend/` has zero `POST`/`PUT`/`DELETE` routes for products, batches, sales, purchases, wastage, or customer credits. Data recorded in the UI never enters `bazarbondhu.db`, so the AI Copilot and ML engine never see new transactions.
2. **ML Forecasting Completely Disconnected from Live DB & Frontend:** `Purchase.tsx` never calls `POST /api/v1/predict`, and `InferenceFeatureBuilder` reads static CSVs (`2025-11-16`–`2026-11-15`), failing with HTTP 400 on current dates (`2026-12-25`) and HTTP 404 on new user outlets/products.
3. **Unauthenticated Business Read & Prediction Endpoints:** `/api/v1/dashboard/summary`, `/api/v1/outlets/{id}/inventory`, `/api/v1/expiry/batches`, `/api/v1/reports/sales-trend`, `/api/v1/predict`, and `/api/shops` bypass `get_current_user` and `verify_outlet_access` (IDOR / multi-tenant data exposure).
4. **Missing Runtime Files in Clean Checkout:** `DataSets/sales.csv` is inside `.zip` (causes `PredictionService` init failure on startup) and `bazarbondhu.db` is unseeded (`lifespan` skips `sales` and `wastage_records`).
5. **Hidden `httpx2` Dependency (`backend/mcp_client.py` line 19):** `import httpx2` is not in `requirements.txt` (which lists `httpx>=0.28.0`), breaking fresh installs/Render deployments.

### High Severity (Bugs & Broken User Flows)
6. **Plaintext Passwords in Browser `localStorage`:** `AuthContext.tsx` persists raw passwords in `hb_registered_users`.
7. **Broken Sync Contract:** `Settings.tsx` and `mutations.ts` queue mutations to Dexie `outbox` and call `/api/sync/push` and `/api/sync/pull`, which return HTTP 404.
8. **Frontend–Backend Schema & ID Mismatches:**
   - `Inventory.tsx` expects `is_low_stock` & `reorder_point` from backend (`OutletInventoryItem` omits them).
   - `Expiry.tsx` expects `days_horizon` (backend sends `window_days`) and never renders `backendExpiry.upcoming_batches`/`expired_batches` lists.
   - `AuthContext.register` creates `shop-*` IDs in Dexie instead of backend `OUT-*` IDs; `ProfileModal` adds branches to Dexie only.
9. **Empty Demo Accounts:** Logging in as `admin` or `owner` connects to `OUT-DEMO-ADMIN` / `OUT-DEMO-OWNER`, which have 0 products, 0 batches, and 0 sales in SQLite.
10. **Case-Sensitive `vercel.json` Failure:** Root `vercel.json` uses `cd Frontend` instead of `cd frontend`.

### Medium Severity (UI/Logic Bugs & Technical Debt)
11. **Frontend Field Bugs:** `Header.tsx` reads `b.currentQuantity` and `c.dueAmount` (undefined on Dexie schema `quantity`/`amount`); `Dashboard.tsx` `salesChartData` reads `s.totalPrice`/`s.unitPrice` instead of `s.totalAmount`/`s.pricePerUnit`; `Dashboard.tsx` hardcodes `0.85` cash ratio and `0.22` gross margin.
12. **In-Memory Mock Reset:** `ShopNetwork.tsx`, `Credit.tsx` supplier dues, `Expiry.tsx` Tab 1 recognized batches, and `VoiceBookkeepingModal.tsx` history lose all changes on page refresh.
13. **SQL Query Duplication:** `backend/routers/{dashboard,inventory,expiry,reports}.py` and `mcp_server/tools/{inventory,expiry,sales}.py` duplicate similar SQLAlchemy aggregations.
14. **NumPy Pin Conflict & Legacy Code:** `ml/requirements.txt` pins `numpy==2.4.4` vs. root `requirements.txt` `numpy>=1.26.0,<2.1.0`; `ml/api/main.py` duplicates `backend/main.py`; `Layout.tsx` mobile drawer still says `হাট-বাজার`; stray 1-byte file `frontend/s`.

### Low Severity
15. **Unused Dependencies & Broken Dexie Index:** `react-hook-form`, `zod`, `@hookform/resolvers` installed in `frontend/package.json` but unused; Dexie `.where('[shopId+deleted]')` in `hooks.ts` always falls back via `.catch()`; `WastageRecord` lacks `Product` ORM relationship.

---

## N. Hackathon MVP Strategy

To win the hackathon, focus **100% of remaining time** on making the **8-step closed-loop core workflow** genuinely work end-to-end against SQLite + real ML/AI (instead of building distributor portals, peer networks, or SMS gateways):

1. **Login / Demo Store Ready:** Owner logs in (`owner` / `password123` or newly registered account) and lands on an outlet pre-populated (or auto-seeded) with realistic grocery SKUs, batches, and 30–60 days of sales history in SQLite.
2. **Product & Batch Intake (Write to SQLite):** Owner adds/updates products and receives stock batches via `POST /api/v1/outlets/{outlet_id}/products` and `POST /api/v1/outlets/{outlet_id}/batches`.
3. **Record Sale (Write to SQLite):** Owner records a sale in `QuickSaleModal` -> calls `POST /api/v1/outlets/{outlet_id}/sales`.
4. **Automatic Inventory Update:** Backend transactionally decrements `inventory_batches.remaining_quantity` using **FEFO** (earliest non-expired `expiry_date` first) and inserts into `sales`.
5. **Historical Sales Processing:** Backend aggregates daily SKU sales + current stock + expiry directly from SQLite `sales`, `inventory_batches`, and `outlet_products` (supporting any current date, e.g., `2026-12-25`).
6. **AI Demand Forecasting:** `POST /api/v1/predict` (or `/reorder-recommendations`) computes **7-day & 30-day demand**:
   - Uses trained `HGBDemandForecaster` when SKU exists with `>= 28` days of history in SQLite;
   - Uses transparent **Weighted Moving Average / Exponential Smoothing** fallback for new/cold-start SKUs (`< 28` days).
7. **Reorder Quantity Recommendation:** Computes `suggested_order = max(0, ceil(predicted_demand + safety_stock - current_stock))` and displays the math + confidence/method on `Purchase.tsx`.
8. **Actionable Dashboard & Copilot:** `Dashboard.tsx` shows real sales, real low-stock count, real expiring batches, and `Assistant.tsx` (Gemini + MCP) answers live questions reflecting the sale just made seconds ago!

### Minimum Required Components
- **Backend:** 4 new authenticated endpoints (`POST /products`, `POST /batches`, `POST /sales`, `GET /reorder-recommendations`), auth dependencies on `/api/v1/*`, SQLite-backed feature builder adapter, fix `httpx2` -> `httpx`, seed `OUT-DEMO-OWNER` with realistic data (e.g., cloned from `OUT001` or `OUT003`).
- **Frontend:** Wire `QuickSaleModal`, `Inventory.tsx` modals, and `Purchase.tsx` to the real backend endpoints (with loading/error states and Dexie cache fallback), fix `Header.tsx` & `Dashboard.tsx` field bugs, and display real ML forecasts on `Purchase.tsx`.
- **Database:** Keep existing 9 SQLite tables (`outlets`, `products`, `suppliers`, `outlet_products`, `inventory_batches`, `sales`, `wastage_records`, `users`, `user_outlets`) — **no schema migrations needed** for the core MVP!

### Diagram 4: Main Business Workflow (Target MVP Closed Loop)

```mermaid
flowchart TD
    A["1. Owner Logs In (JWT + Outlet Access)"] --> B["2. Manage Catalog & Receive Batches\n(POST /products, /batches -> SQLite)"]
    B --> C["3. Record Sale in QuickSale / POS\n(POST /sales -> SQLite)"]
    C --> D["4. Backend FEFO Engine:\nDecrement earliest valid batch\nInsert Sales row"]
    D --> E["5. Feature Extraction from SQLite:\n28d sales lags, current stock, calendar"]
    E --> F{"SKU History >= 28d\n& Known Features?"}
    F -- "Yes" --> G["6a. HGB EXP3 7D / 30D ML Model"]
    F -- "No (Cold Start)" --> H["6b. Exponential Smoothing / WMA Fallback"]
    G --> I["7. Reorder Calculator:\nOrder = max(0, Forecast + Safety - Stock)"]
    H --> I
    I --> J["8. Actionable Dashboard, Purchase Page\n& Live Gemini+MCP Copilot"]
```

### Diagram 5: User Interaction Workflow

```mermaid
sequenceDiagram
    actor Owner as Grocery Shop Owner
    participant UI as React Frontend
    participant API as FastAPI Backend (:8000)
    participant DB as SQLite (bazarbondhu.db)
    participant ML as PredictionService (HGB)
    participant AI as Gemini + MCP (:8001/in-process)

    Owner->>UI: Login (username + password)
    UI->>API: POST /api/auth/login
    API->>DB: Verify Argon2id + fetch user_outlets
    API-->>UI: 200 OK (JWT + authorized OUT-* branches)
    UI->>API: GET /api/v1/dashboard/summary (Bearer JWT)
    API->>DB: Query real stock, expiry, sales
    API-->>UI: Dashboard KPIs
    Owner->>UI: Record Sale (e.g. 5 kg Miniket Rice)
    UI->>API: POST /api/v1/outlets/{id}/sales
    API->>DB: FEFO decrement batch + insert Sale
    API-->>UI: Updated stock & sale receipt
    Owner->>UI: Open Purchase Forecast
    UI->>API: POST /api/v1/predict (or /reorder-recommendations)
    API->>DB: Load recent sales & stock
    API->>ML: Run HGB / Cold-Start Forecast
    ML-->>API: 7d & 30d demand + suggested reorder qty
    API-->>UI: Forecast & order recommendation cards
    Owner->>UI: Ask Copilot "আজকে আমার মোট বিক্রি কত?"
    UI->>API: POST /api/ai/chat (Bearer JWT)
    API->>AI: Gemini function call -> MCP get_sales_summary
    AI->>DB: Read-only query (PRAGMA query_only=ON)
    AI-->>UI: Grounded Bangla response with updated sales
```

---

## O. Development Roadmap for the Remaining Hackathon Time

### Execution Sequence (Dependency-Ordered)

#### Phase 1: Critical Foundation & Unblockers (Do First)
1. **Fix dependency & data bootstrap:**
   - Replace `import httpx2` with `import httpx` in `backend/mcp_client.py`.
   - Extract `DataSets/sales.csv` from `.zip` (or update `backend/main.py` lifespan to auto-extract/seed `sales` & `wastage_records` if missing).
   - Fix root `vercel.json` (`Frontend` -> `frontend`).
   - Seed `OUT-DEMO-OWNER` / `OUT-DEMO-ADMIN` with sample products, batches, and 60 days of sales shifted up to today's date (`2026-12-25`).
2. **Enforce Auth on Business Endpoints (`backend/routers/*`):**
   - Add `Depends(verify_outlet_access)` to `dashboard`, `inventory`, `expiry`, `reports`, `predictions` (or `get_current_user` on `/api/shops` returning user's authorized branches).
3. **Add Core Write Endpoints (`backend/routers/inventory.py` & new `sales.py`):**
   - `POST /api/v1/outlets/{outlet_id}/products`
   - `POST /api/v1/outlets/{outlet_id}/batches`
   - `POST /api/v1/outlets/{outlet_id}/sales` (FEFO batch deduction + `Sale` insert)
   - `POST /api/v1/outlets/{outlet_id}/wastage` (Quarantine expired batch)
   - Add `is_low_stock` & `reorder_point` to `OutletInventoryItem` and align `window_days`/`days_horizon`.

#### Phase 2: High-Priority AI & Frontend Wiring (Depends on Phase 1)
4. **Upgrade ML Inference to Read Live SQLite & Current Dates (`ml/inference/`):**
   - Update `InferenceFeatureBuilder` (or add `SQLiteFeatureAdapter`) to compute the 67 features from `bazarbondhu.db` ending at `date.today()` (removing the `2026-11-15` ceiling and fixing 2027 festival calendar dates), with a clean WMA/Exponential Smoothing fallback for SKUs with `< 28` days of history.
5. **Wire Frontend Core Loop (`frontend/src/`):**
   - Update `QuickSaleModal.tsx` to call `POST /sales` and refresh Dashboard/Inventory.
   - Update `Inventory.tsx` to allow Add/Edit/Batch creation against SQLite (and show backend items' `is_low_stock` & batch actions).
   - Update `Purchase.tsx` to call `POST /api/v1/predict` (or `/reorder-recommendations`) and display real ML forecasts alongside current stock and suggested reorder quantities.
   - Fix `Header.tsx` (`quantity`, `amount`), `Dashboard.tsx` (`totalAmount`, real gross profit if COGS returned), and `Expiry.tsx` Tab 2 (render `backendExpiry.upcoming_batches` & `expired_batches`).
   - Stop saving plaintext passwords in `localStorage` (`AuthContext.tsx`) and sync Dexie `shopId` to backend `OUT-*` IDs on registration.
6. **Update AI Copilot Date Handling (`backend/ai_service.py`, `mcp_server/`):**
   - Replace hardcoded `"2026-11-15"` / `"2026-11-16"` defaults with `date.today().isoformat()` so "today's sales" queries reflect live demo sales recorded during the presentation!

#### Phase 3: Optional Polish (Only If Phases 1 & 2 Pass End-to-End Tests)
7. **Sync `VoiceBookkeepingModal.tsx`** parsed sales directly to `POST /api/v1/outlets/{id}/sales`.
8. **Persist Customer Credits** (`POST/GET /api/v1/outlets/{id}/credits`) so `get_customer_dues` in Gemini + MCP can read real customer dues!
9. **Sync `Layout.tsx` mobile drawer** with `Sidebar.tsx` branding and routes.

#### Postpone Until After Hackathon
- Real distributor portal / authentication & live distributor pricing marketplace.
- Real SMS gateway integration (SSLWireless / Twilio).
- Shop-to-shop network backend (`ShopNetwork.tsx` real-time cluster matching).
- Automated bi-directional Dexie <-> SQLite CRDT conflict resolution.

---

## P. Final Technical Recommendations

1. **What is already good?**
   - The **ML engineering discipline** in `ml/` is unusually rigorous for a hackathon: strict temporal purge gap, leakage-free 67-feature audit, L1 (`absolute_error`) HGB model beating rolling baseline and Ridge, and reproducibility checks.
   - **Security primitives** (`Argon2id`, `PyJWT`, `verify_outlet_access`, `PRAGMA query_only = ON` in MCP) and the **Gemini + MCP architecture** (`deterministic_mcp` fallback + 4-tier food safety compliance) are solid.
   - The **bilingual React UI** (`Dashboard`, `Assistant`, `Expiry`, `Reports`) looks polished and domain-appropriate.

2. **What is fundamentally weak?**
   - **The "split-brain" architecture:** Writes go to browser Dexie/`localStorage`; reads come from pre-seeded SQLite; ML reads static 2025–2026 CSVs. Nothing actually flows from a user action -> database -> ML forecast -> UI recommendation.
   - **False documentation claims:** `docs/PROJECT_ARCHITECTURE_AND_DEMO_REPORT.md` and `README.md` claim features (offline sync, ML connected to SQLAlchemy, distributor ordering) that are mocked or unimplemented. Judges testing live flows will catch this immediately if not fixed.

3. **What should we fix first?**
   - Fix `import httpx2` -> `httpx`, extract `sales.csv` & seed DB, add `POST /sales` + `POST /batches` + `POST /products` in FastAPI, and update `ai_service.py` + `PredictionService` to use **today's live SQLite data** instead of frozen `2026-11-15` CSVs.

4. **What should we avoid building tonight?**
   - Do **not** build a distributor portal, real SMS gateway, payment gateway, complex CRDT offline sync engine, or new deep-learning/Prophet/XGBoost models. Keep `ShopNetwork` and `DistributorPriceComparison` as clear "Phase 2 / Future Scope" UI previews, or hide unfinished tabs during the live demo if they distract from the core AI loop.

5. **What is the strongest AI demonstration possible?**
   - **Live "Sale -> ML Forecast -> Reorder -> Bilingual Copilot" Loop:**
     1. Show an item with healthy stock -> record a large sale in `QuickSaleModal` (persisted to SQLite via FEFO).
     2. Open `Purchase.tsx` -> show the **real `HGBDemandForecaster` 7d/30d prediction** fetched from `/api/v1/predict`, updating the recommended reorder quantity alongside a clear WAPE improvement chart (`61.2%` vs `74.0%` baseline on 7d; `26.5%` vs `43.2%` on 30d).
     3. Open `Assistant.tsx` -> ask in Bengali `"আজকে আমার মোট বিক্রি কত?"` and `"কোন পণ্যগুলো এক্সপায়ার হওয়ার ঝুঁকিতে আছে?"` -> show Gemini + MCP querying SQLite live and reflecting the sale you just made + enforcing food-safety quarantine on expired batches.

6. **What could make our project stand out?**
   - **Honest, domain-specific AI rigor:** Zero-hallucination MCP read-only grounding, strict food-safety guardrails (never discounting expired goods), and actual benchmarked ML models built for Bangladesh retail realities (Fri–Sat weekends, Ramadan/Eid, poisha precision, Bangla/English).

7. **What are the biggest risks before the presentation?**
   - **Cold start / missing `sales.csv` / `bazarbondhu.db` on Render:** If `sales.csv` (105.7 MB) isn't available on the server or `httpx2` crashes startup, `/api/v1/predict` and `/api/ai/chat` fail during the pitch.
   - **Frozen 2026 dates:** If the presenter asks the AI `"What are today's sales?"` on `2026-12-25` and the AI responds with `"Nov 15, 2026"` (hardcoded in `ai_service.py` line 53 & `mcp_client.py` line 58), judges will realize the data is static.
   - **Render ephemeral SQLite reset** or **Gemini free-tier 429/503** mid-demo (keep local `uvicorn` running as primary or verified backup!).
