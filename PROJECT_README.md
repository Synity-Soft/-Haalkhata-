# Haalkhata (হালখাতা) — Internal Project & Engineering README

> **Audience:** Internal Haalkhata / Synity Soft engineering team, new contributors, and AI coding assistants.  
> For the concise GitHub repository overview, see [README.md](./README.md).

---

## A. Project Introduction

**Haalkhata (হালখাতা)** is an AI-assisted grocery business management and retail intelligence platform built for **small and medium grocery shopkeepers** and **grocery distributors/suppliers** in Bangladesh.

### Problems Targeted
Neighborhood grocery shops commonly manage stock and sales manually using paper ledgers (*খাতা*), leading to:
- Limited visibility into daily revenue, cost of goods sold (COGS), and cash vs. credit balances.
- Frequent overstocking of slow movers and stockouts of essential staples (`চাল`, `ডাল`, `তেল`, `লবণ`, `ডিম`).
- Spoilage and expired-goods waste when batch expiry dates are not tracked with **FEFO** (*First Expired, First Out*).
- Difficulty estimating upcoming demand or deciding how much stock a brand-new grocery store should purchase initially.
- Fragmented wholesale supplier pricing and limited digital infrastructure.

### Core Vision & Scope
Haalkhata is focused strictly on the **grocery retail and grocery distribution domain** (not pharmacies, restaurants, or clinics). It pairs a bilingual (**Bangla & English**) web interface with an authoritative SQLite transaction backend, machine-learning and statistical demand forecasting, explainable reorder rules, and a read-only Model Context Protocol (MCP) AI Business Copilot.

---

## B. Current Development Status

| Phase / Step | Status | Summary of What Exists in Code |
|---|---|---|
| **Phase 1: Runtime Stabilization** | **Completed** | Fixed Python dependency/runtime issues (`httpx2` requirement of `mcp 2.3.0`), extracted [DataSets/sales.csv](./DataSets/README.md), seeded SQLite [bazarbondhu.db](./backend/scripts/seed_db.py), verified unified FastAPI + Vite startup ([PHASE_1_STABILIZATION_REPORT.md](./PHASE_1_STABILIZATION_REPORT.md)). |
| **Phase 2: Core Business Workflow Integration** | **Completed** | Connected **Product → Inventory → FEFO Sales → SQLite → Demand Forecast → Reorder Recommendation → Dashboard** using SQLite as the single source of truth; added JWT + `verify_outlet_access` tenant isolation ([PHASE_2_INTEGRATION_REPORT.md](./PHASE_2_INTEGRATION_REPORT.md)). |
| **Phase 3 Step 1: Two-Journey Registration & Dhaka Pilot Location Architecture** | **Completed & Verified** | Added `Existing` vs `New` shopkeeper registration journeys, 8 Dhaka City Pilot zones (`DHA-01`–`DHA-08`) orthogonal to the 9 market `area_type`s, conditional startup budget storage (`initial_budget_poisha`), additive DB migration, and onboarding route state ([PHASE_3_STEP_1_REPORT.md](./PHASE_3_STEP_1_REPORT.md), [PHASE_3_STEP_1_FINAL_VERIFICATION_REPORT.md](./PHASE_3_STEP_1_FINAL_VERIFICATION_REPORT.md)). |
| **Phase 3 Step 2: Smart Shop Starter Engine** | **Planned / Under Development** | Will generate area- & scale-informed initial product assortments, demand estimates, purchase quantities, and budget-constrained startup baskets for `New Shopkeeper` outlets ([audit](./COLD_START_RECOMMENDATION_AUDIT.md)). |
| **Phase 3 Step 3: Existing Shop Setup** | **Planned** | Bulk catalog picker, opening batch/expiry import, and optional historical sales baseline onboarding for `Existing Shopkeeper` outlets. |
| **Phase 3 Step 4: Integration & End-to-End Testing** | **Planned** | Connecting both onboarding outputs cleanly into Phase 2 workflows and verifying end-to-end tests. |

> **Important Note on Honesty:** Features marked **Planned** or **Client/Mock** below are **not** yet backed by production backend integrations and must not be presented as completed capabilities.

---

## C. Two Shopkeeper Journeys

Haalkhata recognizes that not every new app user is starting a new shop from scratch. Registration ([frontend/src/pages/Auth.tsx](./frontend/src/pages/Auth.tsx) -> [backend/routers/auth.py](./backend/routers/auth.py)) branches into two onboarding journeys that share the exact same core database tables (`outlets`, `outlet_products`, `inventory_batches`, `sales`) and UI modules:

### 1. Existing Shopkeeper (`shopkeeper_type = "existing"`)
- Selects *"আমার আগে থেকেই মুদি দোকান আছে"* during registration.
- Provides shop profile, Dhaka Pilot zone, neighbourhood, `area_type`, `business_size`, and refrigeration status. **No startup budget is required.**
- Account initializes with `onboarding_status = "pending_existing_stock"` and redirects to `/onboarding/existing` ([OnboardingExisting.tsx](./frontend/src/pages/OnboardingExisting.tsx)).
- Adds actual products, opening stock batches, and expiry dates in `/inventory` without overwriting store records with synthetic benchmark data, then uses the core POS, Dashboard, Expiry, and Forecasting loop.

### 2. New Shopkeeper (`shopkeeper_type = "new"`)
- Selects *"আমি নতুন মুদি দোকান শুরু করছি"* during registration.
- Provides target Dhaka Pilot zone, neighbourhood, `area_type`, `business_size`, refrigeration availability, and a required positive startup budget (`initial_budget_bdt > 0`, persisted as `initial_budget_poisha`).
- Account initializes with `onboarding_status = "pending_starter_kit"` and **zero fabricated sales or inventory rows**, then redirects to `/onboarding/starter` ([OnboardingStarter.tsx](./frontend/src/pages/OnboardingStarter.tsx)).
- In the upcoming **Phase 3 Step 2**, this journey will generate an initial starter assortment recommendation sized to the store's profile and startup budget before feeding into the same core inventory and forecasting platform.

*(Legacy and demo accounts such as `owner` / `password123` retain `onboarding_completed = True` and sign in directly to `/` Dashboard.)*

---

## D. Dhaka City Pilot — Eight Zones

Defined canonically in [backend/locations.py](./backend/locations.py) and [frontend/src/lib/locations.ts](./frontend/src/lib/locations.ts):

| Zone ID | Zone Name | Bangla Label | Included Pilot Areas |
|---|---|---|---|
| `DHA-01` | Central Dhaka | মধ্য ঢাকা | Dhanmondi, Kalabagan, New Market |
| `DHA-02` | North Dhaka | উত্তর ঢাকা | Uttara, Airport, Khilkhet |
| `DHA-03` | Gulshan Zone | গুলশান জোন | Gulshan, Banani, Baridhara |
| `DHA-04` | Mirpur Zone | মিরপুর জোন | Mirpur 1–14, Pallabi |
| `DHA-05` | Old Dhaka | পুরান ঢাকা | Chawkbazar, Lalbagh, Bangshal |
| `DHA-06` | Mohammadpur Zone | মোহাম্মদপুর জোন | Mohammadpur, Adabor |
| `DHA-07` | East Dhaka | পূর্ব ঢাকা | Badda, Rampura, Aftabnagar |
| `DHA-08` | South-East Dhaka | দক্ষিণ-পূর্ব ঢাকা | Jatrabari, Demra, Shyampur |

### Separation of Location Dimensions
Haalkhata stores three **orthogonal** attributes on `Outlet`:
1. **`zone_id` / `zone_name` / `neighbourhood`** (`DHA-01`–`DHA-08`): **Geographic location** within Dhaka City. Backend `validate_zone_neighbourhood()` and the registration `<select>` enforce zone-neighbourhood consistency and reject cross-zone conflicts or unsupported areas with HTTP `422`.
2. **`area_type`**: **Market environment** (the 9 benchmark categories: `Middle-income residential`, `Lower-income / dense urban residential`, `Garment / industrial worker areas`, `Commercial / office areas`, `Mixed-income urban neighbourhoods`, `Premium / affluent residential`, `University / student areas`, `Semi-urban / small-town markets`, `Rural-market or peri-urban areas`). Independent of `zone_id`.
3. **`business_size`**: **Business scale** (`Micro`, `Small`, `Medium`, `Large supermarket`, `Premium supermarket`).

> **Pilot Segmentation & Data Caveat:** These eight zones are Haalkhata's initial product-level segmentation, **not** official Dhaka administrative boundaries. Furthermore, the repository's 200-outlet synthetic benchmark dataset (`DataSets/`) **does not yet provide verified real-world demand statistics specifically mapped to these eight zones**.

---

## E. Technology Stack (Verified Against Code)

### Active Core Stack
- **Frontend:** React `18.3.1`, TypeScript `5.9.3`, Vite `5.4.21`, Tailwind CSS `3.4.19`, React Router `6.30.6`, Lucide React, Framer Motion, Recharts `2.15.4`, `date-fns` `4.4.0`, `vaul`, `sonner`, Vitest `2.1.9` ([frontend/package.json](./frontend/package.json)).
- **Client Storage (Offline Support / Non-Backend Fallback):** Dexie `4.4.7` (IndexedDB wrapper in [frontend/src/db/schema.ts](./frontend/src/db/schema.ts)).
- **Backend Web API:** FastAPI (`>=0.115.0`), Uvicorn (`>=0.30.0`), Pydantic v2 (`>=2.9.0`) ([backend/main.py](./backend/main.py), [requirements.txt](./requirements.txt)).
- **Database & ORM:** SQLAlchemy `2.0+` with SQLite (`bazarbondhu.db`, WAL mode & `PRAGMA foreign_keys = ON` in [backend/database.py](./backend/database.py)).
- **Authentication & Authorization:** `argon2-cffi` (Argon2id hashing with legacy salted SHA-256 auto-upgrade), `PyJWT` (24-hour HS256 JWT tokens), `verify_outlet_access` outlet ownership RBAC ([backend/security.py](./backend/security.py)).
- **AI Copilot & MCP:** `google-genai` SDK (`DEFAULT_GEMINI_MODEL = "gemini-3.5-flash"`), `mcp` `2.3.0` (`mcp_server/server.py` on port `8001` via Streamable HTTP + in-process fallback in [backend/mcp_client.py](./backend/mcp_client.py)), read-only `PRAGMA query_only = ON` enforcement, and deterministic fallback ([backend/ai_service.py](./backend/ai_service.py)).
- **Machine Learning:** `scikit-learn == 1.5.1` (`HistGradientBoostingRegressor` 7-day `EXP3` & 30-day artifacts under `ml/models/`), `joblib`, `numpy`, `pandas` ([ml/inference/prediction_service.py](./ml/inference/prediction_service.py)).

### Partially Connected / Client-Only / Mocked Modules
- **Customer Credit Ledger (`Credit.tsx`), Discounts (`Discounts.tsx`), Festival Calendar (`Festivals.tsx`), Local Shop Network (`ShopNetwork.tsx`), Voice Bookkeeping (`VoiceBookkeepingModal.tsx`), Expenses:** Operate in the browser via Dexie / `localStorage` / hardcoded mock arrays (`frontend/src/mock/haalkhataFeatures.ts`) without backend SQLite persistence.
- **Distributor Connector & Price Comparison Tabs (`Purchase.tsx`):** Use static demo data (`VERIFIED_DISTRIBUTORS`, `DISTRIBUTOR_PRICE_COMPARISONS`); only the **AI Restock Forecast** tab connects to backend `GET /api/v1/outlets/{id}/reorder-recommendations`.
- **SMS Notifications / WhatsApp Ordering:** Native `sms:` / `https://wa.me/...` deep links only; no backend SMS gateway integration.

---

## F. System Architecture

```mermaid
flowchart LR
    subgraph Client ["Frontend (frontend/ — React 18 + Vite)"]
        UI["Pages: Auth, Onboarding, Dashboard,\nInventory, QuickSale, Purchase, Assistant"]
        APIClient["frontend/src/lib/api.ts\n(Bearer JWT)"]
        Dexie[("Dexie / IndexedDB\nOffline / Local Fallback")]
        UI --> APIClient
        UI -. "Unauthenticated / Client-only modules" .-> Dexie
    end

    subgraph Backend ["FastAPI Unified Backend (backend/main.py — Port 8000)"]
        Auth["/api/auth/*\n(Argon2id, PyJWT, UserOutlet RBAC)"]
        Biz["/api/v1/outlets/*, /dashboard, /expiry, /reports\n(inventory_service, FEFO)"]
        FC["/api/v1/outlets/{id}/forecasts,\n/reorder-recommendations, /predict"]
        AI["/api/ai/chat\n(ai_service.py)"]
    end

    subgraph ML ["ML Subsystem (ml/)"]
        PredSvc["PredictionService\n(7d EXP3 + 30d HGB)"]
        LiveSvc["forecasting_service.py\n(ML when >=14d span & >=3d; else EWMA fallback)"]
        FC --> LiveSvc
        LiveSvc --> PredSvc
    end

    subgraph MCP ["MCP Subsystem (mcp_server/)"]
        MCPClient["mcp_client.py\n(HTTP :8001 or In-Process)"]
        MCPServer["6 Read-Only Business Tools\n(PRAGMA query_only = ON)"]
        AI --> MCPClient --> MCPServer
    end

    DB[("SQLite WAL DB\nbazarbondhu.db")]

    APIClient -- "HTTPS/JSON + JWT" --> Backend
    Auth --> DB
    Biz --> DB
    LiveSvc --> DB
    MCPServer -- "Read-Only" --> DB
```

---

## G. Core Features Inventory

| Feature | Classification | Notes & Evidence |
|---|---|---|
| User registration & multi-branch auth | **Implemented** | Argon2id + 24h JWT + `user_outlets` ownership ([auth.py](./backend/routers/auth.py)). |
| Two-journey onboarding state & Dhaka 8 zones | **Implemented** | `existing` vs `new` cards, `DHA-01`–`DHA-08`, `area_type`, conditional budget ([Auth.tsx](./frontend/src/pages/Auth.tsx)). |
| Product & batch inventory CRUD | **Implemented** | `GET/POST/PUT /products`, `POST /batches`, expandable FEFO batch rows ([Inventory.tsx](./frontend/src/pages/Inventory.tsx)). |
| Atomic POS sales & FEFO deduction | **Implemented** | Deducts earliest unexpired `In stock` batch first, idempotent on `client_transaction_id`, blocks oversell (`400`) & invalid qty (`422`) ([QuickSaleModal.tsx](./frontend/src/components/sales/QuickSaleModal.tsx), [inventory_service.py](./backend/services/inventory_service.py)). |
| Dashboard KPIs & 7-day trend reporting | **Implemented** | Today/period sales, COGS profit, cash sales, low-stock count, top sellers ([Dashboard.tsx](./frontend/src/pages/Dashboard.tsx), [Reports.tsx](./frontend/src/pages/Reports.tsx)). |
| Demand forecasting (`ml_hgb` + statistical fallback) | **Implemented** | Runs pre-trained HGB when live SQLite history has `>=14` days span & `>=3` active days in 28d; otherwise EWMA statistical fallback ([forecasting_service.py](./backend/services/forecasting_service.py)). |
| Explainable reorder recommendations | **Implemented** | Business-rule target = forecast demand + safety buffer - stock ([Purchase.tsx](./frontend/src/pages/Purchase.tsx)). |
| Expiry monitoring (Upcoming vs Expired separation) | **Implemented** | Backend `GET /api/v1/expiry/batches` & UI ([Expiry.tsx](./frontend/src/pages/Expiry.tsx)); strict zero-discount policy on expired stock. |
| Bilingual AI Copilot | **Implemented** | Gemini function calling + deterministic MCP fallback ([ai_service.py](./backend/ai_service.py), [Assistant.tsx](./frontend/src/pages/Assistant.tsx)). |
| Customer credit (`বাকির খাতা`), discounts, shop network, voice entry, SMS | **Partial / Client-Only** | Implemented in browser Dexie/local state/mock data; not synced to SQLite. |
| Cold-start Smart Shop Starter & Existing-stock importer | **Planned** | Next steps (Phase 3 Steps 2 & 3). |

---

## H. Project Structure

```text
-Haalkhata-/
├── README.md                                 # Public GitHub-facing README
├── PROJECT_README.md                         # Internal team documentation (this file)
├── .env.example                              # Template env variables (JWT, Gemini)
├── requirements.txt                          # Python dependencies
├── vercel.json                               # Root Vercel config (note: references legacy 'Frontend' casing)
├── backend/
│   ├── main.py                               # FastAPI app entrypoint, lifespan seeding/migration, CORS
│   ├── database.py                           # SQLAlchemy engine, WAL pragmas, additive schema migration
│   ├── models.py                             # SQLAlchemy 2.0 tables (Outlet, Product, Batch, Sale, User, UserOutlet)
│   ├── locations.py                          # Dhaka 8 Pilot zones, 9 area_types, validation helpers
│   ├── security.py                           # Argon2id hashing, JWT creation/verification, verify_outlet_access
│   ├── ai_service.py                         # Gemini agent + deterministic MCP fallback
│   ├── mcp_client.py                         # Streamable HTTP (:8001) + in-process MCP bridge
│   ├── schemas/                              # Pydantic request/response contracts
│   ├── services/                             # inventory_service.py (FEFO), forecasting_service.py
│   ├── routers/                              # auth, shops, inventory, sales, dashboard, expiry, reports, predictions, ai, health
│   ├── scripts/seed_db.py                    # Seeds bazarbondhu.db from DataSets/
│   └── tests/                                # Integration & security test suites
├── frontend/                                 # React 18 + Vite + TypeScript client (note: lowercase 'frontend/')
│   ├── package.json
│   └── src/
│       ├── pages/                            # Auth, OnboardingExisting, OnboardingStarter, Dashboard, Inventory, Purchase, etc.
│       ├── components/                       # QuickSaleModal, layout, ui, motion, voice
│       ├── context/                          # AuthContext (JWT, onboarding routing)
│       ├── hooks/                            # useShopContext
│       ├── db/                               # Dexie schema & hooks
│       ├── engines/                          # Client-side expiry, discount, festival, purchase helpers
│       └── lib/                              # api.ts, locations.ts, utils.ts, bn.ts
├── mcp_server/                               # Standalone read-only MCP server (6 tools, port 8001)
├── ml/                                       # Feature builder, PredictionService, serialized joblib models, tests
├── DataSets/                                 # Synthetic 200-outlet Bangladesh retail dataset (CSV + README)
└── docs/                                     # Logos, architecture report, presentation slides, QA PDF reports
```

---

## I. Local Development Setup

### Prerequisites
- **Python:** 3.11+ (`.python-version` specifies `3.11.9`; tests also verified on local `3.13.5`)
- **Node.js:** v18+ & `npm`
- **Dataset CSVs:** Ensure `DataSets/sales.csv` is extracted (if starting fresh from `DataSets/BazarBondhu_AI_Synthetic_Dataset.zip`, unzip into `DataSets/`).

### 1. Configure Environment Variables
Copy the template and set a strong `JWT_SECRET_KEY` (at least 32 characters recommended for HS256):
```bash
cp .env.example .env
```
Example `.env` (never commit real secrets):
```env
JWT_SECRET_KEY=replace-with-a-random-32-char-secret-key
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash
```
*(If `GEMINI_API_KEY` is omitted, the AI Copilot automatically runs its deterministic MCP fallback.)*

### 2. Backend Installation & Startup
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Ensure JWT_SECRET_KEY is exported or defined in .env
export JWT_SECRET_KEY="replace-with-a-random-32-char-secret-key"
python3 -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```
- **Database Initialization:** On startup, `backend/main.py` runs `Base.metadata.create_all`, applies non-destructive Phase 3 additive columns via `ensure_phase3_schema_columns(engine)`, and seeds `bazarbondhu.db` from `DataSets/` if `outlets` is empty. You can also seed explicitly via `python3 backend/scripts/seed_db.py`.
- **Swagger Docs:** [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)
- **Optional Standalone MCP Server:**
  ```bash
  python3 -m mcp_server.server --transport streamable-http --port 8001
  ```

### 3. Frontend Installation & Startup
```bash
cd frontend
npm install
npm run dev
```
- **App URL:** [http://localhost:5173/](http://localhost:5173/)

### 4. Demo Account Usage
For quick local walkthroughs, bootstrap demo credentials seeded in `backend/routers/auth.py` are:
- Username: `owner` | Password: `password123` (mapped to `OUT-DEMO-OWNER`)
- *(Note: `owner` / `password123` is a public development demo credential hardcoded in `backend/routers/auth.py` and `frontend/src/context/AuthContext.tsx`, not a production secret. Demo sales/batches are cloned from synthetic `OUT001` and date-shifted so you can test sales, FEFO deductions, dashboard updates, and forecasting immediately.)*

### 5. Running Tests
Backend tests (set `JWT_SECRET_KEY` if `.env` is absent):
```bash
export JWT_SECRET_KEY="phase3-verify-secret-key-at-least-32bytes"

# Unittest suites
python3 backend/tests/test_phase3_step1_registration.py
python3 backend/tests/test_auth_and_branches.py
python3 backend/tests/test_ai_agent.py
python3 -m unittest discover -s mcp_server/tests -v

# Standalone integration & ML suites
python3 backend/tests/test_phase2_workflow.py
python3 backend/tests/test_business_apis.py
python3 backend/tests/test_unified_api.py
python3 backend/tests/test_product_mapping_audit.py
python3 ml/inference/test_prediction_service.py
python3 ml/api/test_api.py
```
Frontend tests & production build check:
```bash
cd frontend
npm test
npm run build
```

### 6. Common Setup Problems
1. **HTTP 500 on `/api/auth/login` or `register`:** `JWT_SECRET_KEY` is missing or empty. Export it or set it in `.env`.
2. **`frontend/` vs `Frontend/` path mismatch:** Actual directory in this repository is lowercase `frontend/`. Note that root `vercel.json` still references `Frontend` for legacy deployment config; use `cd frontend` locally.
3. **`pandas.to_datetime()` segfault under `numpy 2.4.4 + pandas 2.2.2`:** On Python `3.13.5` with `ml/requirements.txt` versions (`numpy==2.4.4`, `pandas==2.2.2`), avoid calling `pd.to_datetime()`; use Python `datetime.date.fromisoformat()` (as done across `backend/services/`) or install `numpy<2.1.0` from root `requirements.txt`.
4. **`import httpx2` in `backend/mcp_client.py`:** `httpx2` is intentionally provided as a dependency of `mcp==2.3.0` (`PHASE_1_STABILIZATION_REPORT.md`); do not replace or uninstall it without verifying `mcp` compatibility.
5. **Slow backend test startup (~12 s):** `TestClient(app)` lifespan loads the 7D & 30D scikit-learn `PredictionService` models once per process.

---

## J. API and Development Workflow

### Key Endpoints (`http://127.0.0.1:8000`)
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health`, `/health` | Public | DB + ML readiness diagnostics |
| `GET` | `/api/auth/pilot-metadata` | Public | 8 Dhaka zones, 9 `area_type`s, 5 `business_size`s |
| `POST` | `/api/auth/register`, `/api/auth/login` | Public | Register/login & issue 24h JWT Bearer token |
| `GET` / `POST` | `/api/auth/onboarding/complete` | Bearer JWT | Mark onboarding complete (`verify_outlet_access` if `outlet_id` given) |
| `GET` / `POST` | `/api/auth/branches`, `/api/shops` | Bearer JWT | List/create branches owned by authenticated user |
| `GET/POST/PUT` | `/api/v1/outlets/{id}/products`, `/inventory`, `/batches` | Bearer + Outlet Owner | Catalog, FEFO batch stock & low-stock state |
| `POST` / `GET` | `/api/v1/outlets/{id}/sales` | Bearer + Outlet Owner | Atomic FEFO sale recording + idempotency + sales list |
| `GET` | `/api/v1/dashboard/summary`, `/expiry/batches`, `/reports/sales-trend` | Bearer + Outlet Owner | Dashboard KPIs, expiry risk audit, continuous daily trend |
| `GET` / `POST` | `/api/v1/outlets/{id}/forecasts`, `/reorder-recommendations`, `/predict` | Bearer + Outlet Owner | Live SQLite ML/statistical forecasts & reorder rules |
| `POST` | `/api/ai/chat` | Bearer JWT | Bilingual Gemini + MCP business copilot |

### Making Changes Cleanly
- **Add a Backend Endpoint:** Define Pydantic request/response schemas in `backend/schemas/business.py`, implement business logic in `backend/services/`, add the route in `backend/routers/` guarded by `Depends(verify_outlet_access)` (for outlet data) or `Depends(get_current_user)`, export the router in `backend/routers/__init__.py` if new, and mount in `backend/main.py`.
- **Add or Modify a Frontend Page:** Add/update typed fetch methods in `frontend/src/lib/api.ts`, implement the page in `frontend/src/pages/`, wire the route in `frontend/src/App.tsx`, and dispatch/listen to `'haalkhata:data-updated'` when inventory/sales mutate so Dashboard & Purchase stay synchronized.
- **Work with Database Models:** Edit `backend/models.py` using integer minor units (`poisha`) for currency. Never reset `bazarbondhu.db`; add non-destructive column migrations in `ensure_phase3_schema_columns()` inside `backend/database.py`.

---

## K. Roadmap and Next Steps

1. **Phase 3 Step 2 — Smart Shop Starter Engine:** Implement cohort-based product ranking (`area_type × business_size` with hierarchical fallback over `OUT001`–`OUT200`), initial demand/quantity estimation, perishable/refrigeration filtering, two-pass budget-constrained starter allocation, and one-click catalog apply (`outlet_products`) for `New Shopkeeper` users.
2. **Phase 3 Step 3 — Existing Shop Setup:** Build bulk catalog picker + opening batch/expiry importer and optional baseline demand entry for `Existing Shopkeeper` users.
3. **Phase 3 Step 4 — Integration & End-to-End Testing:** Connect both onboarding journeys into the live Phase 2 inventory, POS sales, dashboard, and forecasting loop.
4. **Post-Hackathon Vision:** Real distributor order APIs, SQLite synchronization for customer credit (`বাকির খাতা`), SMS/WhatsApp gateway integration, and model calibration on real Bangladesh retail POS data (replacing synthetic assumptions).
