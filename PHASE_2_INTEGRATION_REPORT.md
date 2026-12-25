# Haalkhata (হালখাতা) — Phase 2: Core Business Workflow Integration Report

**Date:** 2026-12-25  
**Scope:** End-to-End Integration of **Product → Inventory → Sales → SQLite Database → Demand Forecast → Reorder Recommendation**  
**Authoritative Source of Truth:** Backend SQLite (`bazarbondhu.db`) via FastAPI (`/api/v1/*` and `/api/auth/*`)

---

## 1. Architecture & Data-Flow Changes

In Phase 1, the runtime was stabilized, but core frontend pages (`QuickSaleModal`, `Inventory`, `Purchase`, `Dashboard`) operated largely on browser-local Dexie.js / IndexedDB or hardcoded ratios (`0.85` cash ratio, `0.22` profit margin, fallback staple numbers `45 / 18 / 8`), and backend business routes lacked write endpoints (`POST/PUT` products, batches, sales) and live SQLite forecasting endpoints.

In Phase 2, the backend SQLite database is established as the **single authoritative source of truth** across the operational loop:

```text
Shopkeeper Login / Register (/api/auth/login, /api/auth/register)
   │  JWT Bearer Token + Authorized Backend Outlet IDs (OUT-*)
   ▼
Inventory & Catalog (/api/v1/outlets/{outlet_id}/products, /batches, /inventory)
   │  Create/update products & receive unexpired batches
   ▼
Quick Sale POS (/api/v1/outlets/{outlet_id}/sales)
   │  Validates outlet access, stock availability & idempotency (client_transaction_id)
   │  Atomically deducts InventoryBatch.remaining_quantity using strict FEFO
   │  Appends Sale rows to SQLite & dispatches frontend 'haalkhata:data-updated' event
   ▼
Dashboard Analytics (/api/v1/dashboard/summary, /api/v1/reports/sales-trend)
   │  Computes today_sales_revenue_bdt, today_transactions_count, COGS-based gross_profit_bdt,
   │  cash_sales_bdt, low_stock_products_count, top_selling_products, and 7d sales trend
   ▼
Live Demand Forecasting (/api/v1/outlets/{outlet_id}/forecasts)
   │  Queries trailing SQLite Sale history per SKU
   │  Uses trained HGB models ('ml_hgb') when history_span_days >= 14 and nonzero_days >= 3
   │  Uses weighted statistical fallback ('statistical_fallback') when history is insufficient
   ▼
Reorder Recommendations (/api/v1/outlets/{outlet_id}/reorder-recommendations)
   │  Combines expected demand + safety stock buffer + reorder_point via Business Rules
   │  Returns explainable 'reason', urgency ('CRITICAL' | 'REORDER' | 'OK'), and suggested qty
   ▼
Purchase & Dashboard UI (Purchase.tsx, Dashboard.tsx)
```

### Offline / Local Fallback Boundary
- Browser-local Dexie storage is retained **only** when the user is unauthenticated (no backend JWT token) or viewing a non-backend offline shop (`getAuditedOutletId(shopId) === null`).
- When authenticated against a backend outlet, frontend registration binds directly to backend-assigned `OUT-*` branch IDs from `/api/auth/register`, and Quick Sale / Inventory / Dashboard / Purchase read from and write to FastAPI + SQLite without storing plaintext backend passwords in `localStorage`.

---

## 2. Files Modified and Created

### Backend Services, Routers & Security
- `backend/security.py` — Updated `verify_outlet_access` to resolve canonical mapped shop IDs via `resolve_canonical_shop` before validating `UserOutlet` ownership in SQLite.
- `backend/schemas/business.py` — Extended `DashboardSummaryResponse` (`today_sales_revenue_bdt`, `today_transactions_count`, `gross_profit_bdt`, `cash_sales_bdt`, `top_selling_products`) and `OutletInventoryItem` (`reorder_point`, `minimum_stock_level`, `maximum_stock_level`, `is_low_stock`, `batches`); added schemas for product/batch/sale writes and live forecasts/reorders (`ProductCreateRequest`, `ProductUpdateRequest`, `BatchCreateRequest`, `SaleCreateRequest`, `SaleCreateResponse`, `OutletForecastsResponse`, `ReorderRecommendationsResponse`).
- `backend/services/__init__.py` — Service package export initialization.
- `backend/services/inventory_service.py` — Authoritative inventory listing with FEFO batch details, product creation/update, batch creation, atomic multi-line FEFO sale recording with `client_transaction_id` idempotency, and outlet sales ledger queries.
- `backend/services/forecasting_service.py` — Live SQLite 67-feature demand forecasting feeding trained `HGBDemandForecaster` 7d/30d models (`ml_hgb`), statistical fallback (`statistical_fallback`), and explainable business-rule reorder recommendations (`business_rule`).
- `backend/routers/sales.py`, `backend/routers/__init__.py`, `backend/main.py` — Added and mounted `sales` router (`POST` and `GET /api/v1/outlets/{outlet_id}/sales`).
- `backend/routers/inventory.py` — Enforced `verify_outlet_access`; added `POST /products`, `PUT /products/{product_id}`, `POST /batches`, `include_out_of_stock` & `search` filters.
- `backend/routers/dashboard.py`, `backend/routers/expiry.py`, `backend/routers/reports.py` — Enforced `verify_outlet_access`; defaulted dates to `date.today()` (keeping explicit historical `reference_date`/`end_date` overrides functional); exposed live today sales, COGS profit, cash sales, and top sellers in `dashboard.py`.
- `backend/routers/predictions.py` — Enforced `verify_outlet_access`; added `GET /api/v1/outlets/{outlet_id}/forecasts` and `GET /api/v1/outlets/{outlet_id}/reorder-recommendations`; routed `POST /api/v1/predict` to live SQLite forecasting for dates `> 2026-11-15` or outlets outside the static CSV catalog (`OUT-DEMO-*`, registered outlets) while preserving historical CSV inference and HTTP 503 degradation when ML is unavailable.
- `backend/routers/shops.py` — Enforced `get_current_user` and tenant-scoped filtering via `UserOutlet`.
- `backend/routers/auth.py` — Updated `_seed_demo_outlet_inventory_if_empty` to date-shift `OUT-DEMO-*` batches, sales, and wastage up to `date.today() - 1 day` for realistic live operation.
- `backend/mcp_client.py` & `backend/ai_service.py` — Replaced hardcoded `"2026-11-15"`/`"2026-11-16"` date references with `mcp_client.resolve_outlet_dates(outlet_id)` (using live `date.today()` and `Sale.sale_date` max for active outlets while keeping historical `OUT001` queries working).

*(Note: Core backend service/router foundation changes above were committed at `f3a184d`, with `backend/mcp_client.py`, `backend/ai_service.py`, `backend/routers/predictions.py`, `backend/services/forecasting_service.py`, and test/frontend integrations completed on top of `f3a184d`.)*

### Frontend Integration
- `frontend/src/lib/api.ts` — Added TypeScript types and client methods for `createProduct`, `updateProduct`, `createBatch`, `createSale`, `outletSales`, `outletForecasts`, and `reorderRecommendations`; extended `DashboardSummaryResponse` and `OutletInventoryItem` (`batches`, `include_out_of_stock`).
- `frontend/src/context/AuthContext.tsx` — Fixed `register()` to populate user branches and Dexie `db.shops` using backend-assigned `res.user.branches` (`OUT-*`) instead of synthetic `shop-*` IDs, and stopped saving plaintext passwords in `localStorage` (`hb_registered_users`) for backend accounts.
- `frontend/src/components/sales/QuickSaleModal.tsx` — Connected Quick Cashier to live `api.outletInventory` and `api.createSale`, added SKU search, payment method selector (`Cash`, `bKash`, `Card`), available-stock caps, per-transaction `client_transaction_id` idempotency key, visible error reporting, and `'haalkhata:data-updated'` event dispatch.
- `frontend/src/pages/Inventory.tsx` — Enabled Add Product (`api.createProduct`), Edit Product (`api.updateProduct`), Add Batch (`api.createBatch`), `include_out_of_stock: true` visibility, expandable FEFO batch lists per SKU, and `'haalkhata:data-updated'` synchronization.
- `frontend/src/pages/Purchase.tsx` — Connected AI Restock Forecast tab to `api.reorderRecommendations`, added live refresh on `'haalkhata:data-updated'`, transparency summary bar (`ML (HGB)` vs `Statistical` vs `Business Rule`), per-item forecast method badges, and backend `reason` explanations.
- `frontend/src/pages/Dashboard.tsx` — Connected KPIs (`today_sales_revenue_bdt`, `gross_profit_bdt`, `cash_sales_bdt`, `low_stock_products_count`, `batches_expiring_7d`), 7-day sales bar chart (`api.salesTrend`), live stock bars (`api.outletInventory`), Top-Selling Products widget, Demand Forecast & Reorder Alerts preview (`api.reorderRecommendations`), and `'haalkhata:data-updated'` listener; removed hardcoded `0.85`/`0.22`/`45/18/8` mock overrides when backend data is active.
- `frontend/src/components/layout/Header.tsx` — Fixed notification field reads (`b.quantity ?? b.currentQuantity`, `c.amount ?? c.dueAmount`).

### Tests Added & Updated
- `backend/tests/test_phase2_workflow.py` **(New)** — End-to-end Phase 2 test suite covering all 12 required workflow scenarios.
- `backend/tests/test_business_apis.py` — Updated isolated edge-case fixtures to authenticate via JWT (`User` + `UserOutlet`) and verified HTTP 401 enforcement before running historical `OUT003` assertions.
- `backend/tests/test_unified_api.py` — Updated tenant-scoped `/api/shops` assertions and DB outlet count assertion (`>= 200`, currently 224 outlets with demo/test branches) alongside `verify_outlet_access` test setup.
- `frontend/src/lib/__tests__/api.test.ts` — Added unit test verifying `api.createProduct`, `api.createSale`, and `api.reorderRecommendations` endpoints and payloads.

---

## 3. Connected API Endpoints

| Method | Endpoint | Purpose | Auth & Tenant Enforcement |
|---|---|---|---|
| `POST` | `/api/auth/register`, `/api/auth/login` | Register shopkeeper + provision `OUT-*` outlets / issue JWT | Public -> issues HS256 Bearer JWT |
| `GET` | `/api/shops` | List outlets owned by authenticated user | `get_current_user` + `UserOutlet` filter |
| `GET` | `/api/v1/outlets/{outlet_id}/inventory` | List outlet SKUs, stock, low-stock flags, FEFO batches | `verify_outlet_access` |
| `POST` | `/api/v1/outlets/{outlet_id}/products` | Create/link SKU and optional initial batch | `verify_outlet_access` |
| `PUT` | `/api/v1/outlets/{outlet_id}/products/{product_id}` | Update SKU details, pricing, thresholds | `verify_outlet_access` |
| `POST` | `/api/v1/outlets/{outlet_id}/batches` | Add new inventory batch with expiry date | `verify_outlet_access` |
| `POST` | `/api/v1/outlets/{outlet_id}/sales` | Atomic FEFO sale recording + idempotency | `verify_outlet_access` |
| `GET` | `/api/v1/outlets/{outlet_id}/sales` | Recent outlet sales ledger lines | `verify_outlet_access` |
| `GET` | `/api/v1/dashboard/summary` | KPI summary (today/period revenue, COGS profit, cash, top SKUs) | `verify_outlet_access` |
| `GET` | `/api/v1/reports/sales-trend` | Continuous zero-filled daily sales trend | `verify_outlet_access` |
| `GET` | `/api/v1/expiry/batches` | Upcoming vs already-expired batch audit | `verify_outlet_access` |
| `GET` | `/api/v1/outlets/{outlet_id}/forecasts` | Live SQLite 7d & 30d SKU forecasts (`ml_hgb` / `statistical_fallback`) | `verify_outlet_access` |
| `GET` | `/api/v1/outlets/{outlet_id}/reorder-recommendations` | Explainable reorder quantities (`business_rule`) | `verify_outlet_access` |
| `POST` | `/api/v1/predict` | Demand prediction (CSV historical or live SQLite fallback) | `verify_outlet_access` |

---

## 4. Database Changes & Integrity

- **Schema:** No destructive migrations or database resets were executed; all operations use existing SQLite tables (`outlets`, `products`, `outlet_products`, `inventory_batches`, `sales`, `wastage_records`, `users`, `user_outlets`) in `bazarbondhu.db` (all existing seeded rows preserved).
- **Transaction & Integrity Guarantees:**
  - `record_sale_transaction` runs inside the request SQLAlchemy transaction: if any line item fails stock/ownership validation, no partial `Sale` insert or `InventoryBatch` deduction is committed.
  - Non-positive quantities (`<= 0`) are rejected with HTTP 422 via Pydantic `gt=0`.
  - Requests exceeding unexpired available stock are rejected with HTTP 400.
  - Retrying a request with the same `client_transaction_id` on an outlet replays the saved transaction (`idempotent_replay: true`) without re-deducting inventory.

---

## 5. Sales-to-Inventory Workflow Verification (FEFO)

1. `list_outlet_inventory` loads active batches (`batch_status == "In stock"` and `remaining_quantity > 0`) sorted ascending by `(expiry_date, batch_received_date, batch_id)`.
2. `record_sale_transaction` filters strictly to `InventoryBatch.batch_status == "In stock"`, `InventoryBatch.remaining_quantity > 0`, and `InventoryBatch.expiry_date >= date.today()` — **already-expired stock is never deducted or sold**.
3. Multi-batch deduction consumes the earliest expiring batch first (`batch.batch_status` flips to `"Depleted"` when `remaining_quantity == 0`), spills any remainder into subsequent valid batches, writes linked `Sale` lines under one `transaction_id`, and returns `new_available_quantity` and `batch_deductions`.

---

## 6. Forecasting & Reorder Methodology

### Demand Forecasting (`backend/services/forecasting_service.py`)
- **Data Source:** Live SQLite `sales`, `inventory_batches`, `outlet_products`, `products`, and `outlets` tables for the authenticated outlet (`data_source = "sqlite_live_sales"`).
- **Eligibility Check per Product:**
  - **Trained ML (`forecast_method = "ml_hgb"`):** Used when `prediction_service` is loaded AND the SKU has at least **14 days of history span** (`(origin - earliest_sale_date).days + 1 >= 14`) AND at least **3 non-zero sales days** in the trailing 28 days. Builds the exact 67-column `SAFE_FEATURES` vector from live SQLite lags, rolling windows, calendar/Bangladeshi festival flags, outlet velocity, and stock ratio (with promotion flags set to `0` since promotions are not stored in SQLite) and runs the pre-trained `EXP3_HGB_ABSOLUTE_ERROR_7D` and `HGB_ABSOLUTE_ERROR_30D` `HistGradientBoostingRegressor` artifacts.
  - **Statistical Fallback (`forecast_method = "statistical_fallback"`):** Used when history is `< 14` days or `< 3` non-zero sales days (or if ML models are unavailable). Computes a conservative exponentially weighted / observed daily average over active days (`alpha = 0.35`, with zero forecast if zero sales history exists), transparently labelled `"Statistical Forecasting (Weighted Avg / Exp Smoothing)"`.
- **Important Honesty Note:** Model training metrics from the Phase 1 synthetic training corpus are never reported as real-world live store accuracy; live forecasts reflect the outlet's SQLite sales history.

### Reorder Recommendation (`recommendation_method = "business_rule"`)
- `expected_demand`: 7d or 30d forecast (or linearly interpolated from `daily_implied_demand` for custom planning windows such as 14 days).
- `safety_stock = max(minimum_stock_level, daily_rate * safety_stock_days)`.
- `suggested_reorder_qty = max(0, ceil(expected_demand + safety_stock - current_stock))`, with a floor ensuring items at or below `reorder_point` recommend replenishment when stock drops below `reorder_point`.
- Every recommendation includes an explicit human-readable `reason` showing the forecast method, expected demand, safety stock buffer, current stock, and recommended quantity.

---

## 7. Automated Test Commands & Exact Results

All tests below were executed **after the final code edits** with zero failures or skipped suites:

| Suite | Command | Result | Coverage Summary |
|---|---|---|---|
| **Phase 2 Core Workflow** | `JWT_SECRET_KEY="phase2-local-test-secret-key-at-least-32-bytes" python3 backend/tests/test_phase2_workflow.py` | **PASSED (6/6 sections, 12/12 checks)** | 401/403 isolation, product CRUD, FEFO multi-batch deduction, expired batch exclusion, 422/400 rejections, idempotency, SQLite persistence, dashboard reflection, `ml_hgb` + `statistical_fallback`, explainable reorders |
| **Business Domain APIs** | `JWT_SECRET_KEY="phase2-local-test-secret-key-at-least-32-bytes" python3 backend/tests/test_business_apis.py` | **PASSED (14/14 checks)** | Isolated `OUT_EMPTY`/`OUT_EDGE` edge cases (6/6), historical `OUT003` integration (4/4), 404/400/422 validation contracts (4/4), 401 unauthenticated rejection |
| **Unified Backend API** | `JWT_SECRET_KEY="phase2-local-test-secret-key-at-least-32-bytes" python3 backend/tests/test_unified_api.py` | **PASSED (11/11 checks)** | DB connectivity, `/api/health`, `/health`, tenant `/api/shops`, `/api/v1/predict`, `/api/v1/products/{outlet_id}`, 404 rejections, CORS, HTTP 503 ML degradation |
| **Auth & Multi-Branch** | `JWT_SECRET_KEY="phase2-local-test-secret-key-at-least-32-bytes" python3 backend/tests/test_auth_and_branches.py` | **PASSED (13/13 tests)** | Registration, login, Argon2id rehash upgrade, multi-branch authorization & isolation |
| **AI Copilot & MCP Bridge** | `JWT_SECRET_KEY="phase2-local-test-secret-key-at-least-32-bytes" python3 backend/tests/test_ai_agent.py` | **PASSED (15/15 tests)** | Bilingual Bengali/English fallback, MCP tenant `outlet_id` lock, 4-tier expiry safety |
| **Product Mapping Audit** | `python3 backend/tests/test_product_mapping_audit.py` | **PASSED (8/8 checks)** | Audited mock-to-canonical ID mapping accuracy & zero guessing |
| **MCP Server Unit Tests** | `python3 -m unittest discover -s mcp_server/tests -v` | **PASSED (32/32 tests)** | All 6 SQLite read-only MCP tools + Streamable HTTP protocol + DDL/DML block |
| **ML Prediction Service** | `python3 ml/inference/test_prediction_service.py` | **PASSED (13/13 checks)** | 7d/30d dual predictions, schema checks, boundary validation, error handling |
| **ML FastAPI Standalone** | `python3 ml/api/test_api.py` | **PASSED (10/10 checks)** | Standalone ML endpoint validation and HTTP 503 fallback |
| **Frontend Vitest + Build** | `cd frontend && npm test && npm run build` | **PASSED (7 files / 34 tests; `tsc && vite build` clean)** | `api.test.ts` (10 tests incl. Phase 2 endpoints), `auth`, `branch_authorization`, `purchase`, `discount`, `expiry`, `target_products_safety`, production bundle |

---

## 8. Remaining Limitations & Known Technical Debt

1. **Promotions Not Modeled in SQLite:** `forecasting_service.py` sets `promotion_*` feature columns to `0` when running `HGBDemandForecaster` on live SQLite data because promotional campaigns are not stored in SQLite yet.
2. **Legacy Historical Endpoints & Offline Modules:** `Customer Credit (বাকির খাতা)`, `Shop Network`, `Expenses` (`localStorage`), and `Distributor Connector` (`VERIFIED_DISTRIBUTORS` mock data in `frontend/src/mock/haalkhataFeatures.ts`) remain browser-local/demo features outside Phase 2's core transaction loop.
3. **NumPy / Pandas Environment Note:** As identified in Phase 1, `numpy 2.4.4` + `pandas 2.2.2` segfaults on `pd.to_datetime()`; all Phase 2 date logic uses Python standard-library `date.fromisoformat()` and pure `numpy`/scalar construction.
4. **Full Browser UI E2E Not Automated:** Frontend API wiring and TypeScript/Vite compilation were verified via Vitest and production build, and backend APIs were verified end-to-end via `TestClient`; an interactive headless browser (Playwright/Cypress) click-through test was not run in this phase.

---

## 9. How to Demonstrate the Complete Workflow

1. **Start the Unified Backend:**
   ```bash
   export JWT_SECRET_KEY="replace-with-a-secure-random-secret-key"
   python3 -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
   ```
2. **Start the Frontend Dev Server (in a second terminal):**
   ```bash
   cd frontend && npm run dev
   ```
3. **Walk Through the Workflow in Browser (`http://localhost:5173`):**
   - **Login:** Log in with the demo owner account (`owner` / `password123`) — authorized outlet `OUT-DEMO-OWNER` (with 200-outlet synthetic history shifted up to yesterday) or register a new shopkeeper via `/register` to receive a fresh `OUT-*` outlet.
   - **Product & Inventory (`/inventory`):** View live SQLite stock, add a new product or receive a new batch with an expiry date, and expand a product row to inspect FEFO batches.
   - **Quick Sale (`বিক্রি লিখুন` / `QuickSaleModal`):** Select products, enter quantities (attempts exceeding available unexpired stock are blocked), select payment method, and confirm. Inventory decreases across earliest expiring batches first in SQLite.
   - **Dashboard (`/`):** Switch between **Today / This Week / This Month** to verify today's revenue, transaction count, COGS-based profit, cash received, 7-day trend chart, low-stock count, and top-selling products reflect the new sale immediately.
   - **Demand Forecast & Reorder (`/purchase`):** View per-product 7d/30d demand forecasts (`ML Forecast (HGB)` for products with sufficient sales history vs `Statistical Forecast` for newer SKUs) and explainable reorder quantities (`+N`).
