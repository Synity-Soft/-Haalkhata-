# Haalkhata Phase 3 — Step 1: Two-Journey Registration & Dhaka Pilot Location Architecture Report

**Date:** 2026-12-26  
**Scope:** Registration, Two-Journey Shopkeeper Onboarding State (`Existing Shopkeeper` vs `New Shopkeeper`), and Dhaka City Pilot 8-Zone Location Architecture.  
**Strict Scope Confirmation:** No cold-start recommendation engine, budget allocation, product ranking, or fake sales/inventory records were implemented in Step 1. Phase 2 FEFO sales, inventory, and forecasting logic remain untouched.

---

## 1. Files Changed & Created

### Backend
- `backend/locations.py` **(New)** — Defines the 8 canonical Dhaka City Pilot zones (`DHA-01`–`DHA-08`), the 9 separate `BENCHMARK_AREA_TYPES`, `VALID_BUSINESS_SIZES`, `VALID_SHOPKEEPER_TYPES` (`existing` | `new`), and strict normalizers/validators (`resolve_dhaka_zone`, `normalize_area_type`, `normalize_business_size`).
- `backend/models.py` — Added `shopkeeper_type`, `onboarding_status`, and `onboarding_completed` on `User`; added `country`, `zone_id` (indexed), `zone_name`, and `initial_budget_poisha` on `Outlet`.
- `backend/database.py` — Added idempotent additive schema helper `ensure_phase3_schema_columns(target_engine)` using `PRAGMA` / `inspect` + `ALTER TABLE ... ADD COLUMN` without resetting or deleting any existing data.
- `backend/main.py` — Invoked `ensure_phase3_schema_columns(engine)` during FastAPI lifespan startup.
- `backend/routers/auth.py` — Extended `RegisterRequest`, `BranchInput`, `BranchSummary`, `UserProfileResponse`, `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, and `/api/auth/branches`; added `GET /api/auth/pilot-metadata` and `POST /api/auth/onboarding/complete`.
- `backend/tests/test_phase3_step1_registration.py` **(New)** — Automated suite testing both registration journeys, all 8 Dhaka zones, orthogonal `area_type` persistence, conditional budget validation, additive legacy migration, and persistent demo login.

### Frontend
- `frontend/src/lib/locations.ts` **(New)** — Frontend bilingual definitions of the 8 Dhaka Pilot zones (`DHAKA_PILOT_ZONES`), 9 `BENCHMARK_AREA_TYPES`, and 5 `BUSINESS_SIZES`.
- `frontend/src/types/index.ts` — Extended `AuthBranch` and `AuthUser` with `shopkeeper_type`, `onboarding_status`, `onboarding_completed`, `country`, `city`, `zone_id`, `zone_name`, `neighbourhood`, `area_type`, `business_size`, `has_refrigeration`, and `initial_budget_bdt`.
- `frontend/src/lib/api.ts` — Extended `authBranches()` return type and added `completeOnboarding()`.
- `frontend/src/context/AuthContext.tsx` — Extended `RegisterData`, `login()`, and `register()` with backend validation error surfacing (4xx), Dhaka zone & shopkeeper profile payload mapping, `getOnboardingRouteForUser()`, and `completeOnboarding()`.
- `frontend/src/pages/Auth.tsx` — Kept Sign In unchanged; updated Register with two-journey cards (`আমার আগে থেকেই মুদি দোকান আছে` / `আমি নতুন মুদি দোকান শুরু করছি`), common fields (shop name, district, 8 Dhaka zones, specific neighbourhood, separate `area_type`, `business_size`, refrigeration toggle), conditional `initial_budget_bdt` (New Shopkeeper only), and post-register onboarding routing.
- `frontend/src/pages/OnboardingExisting.tsx` **(New)** — Step-1 landing view for `existing` shopkeepers showing saved profile and direct actions to add actual products/batches (`/inventory`) or go to Dashboard (`/`).
- `frontend/src/pages/OnboardingStarter.tsx` **(New)** — Step-1 landing view for `new` shopkeepers displaying saved Dhaka zone, neighbourhood, `area_type`, `business_size`, refrigeration status, and startup budget, noting that the recommendation engine arrives in Step 2.
- `frontend/src/App.tsx` — Registered `/onboarding/existing` and `/onboarding/starter` inside `<ProtectedRoute><Layout /></ProtectedRoute>`.
- `frontend/src/context/__tests__/phase3_onboarding.test.ts` **(New)** — Vitest unit tests covering all 8 Dhaka zones, `area_type` separation, and `getOnboardingRouteForUser` routing.

---

## 2. Schema & Database Changes (Additive Only)

Existing persistent `bazarbondhu.db` was upgraded **in place** via `ALTER TABLE` inside `ensure_phase3_schema_columns(engine)`:

- **`users` table additions:**
  - `shopkeeper_type VARCHAR(32) NOT NULL DEFAULT 'existing'`
  - `onboarding_status VARCHAR(32) NOT NULL DEFAULT 'completed'`
  - `onboarding_completed BOOLEAN NOT NULL DEFAULT 1`
- **`outlets` table additions:**
  - `country VARCHAR(64) NOT NULL DEFAULT 'Bangladesh'`
  - `zone_id VARCHAR(16)` *(with index `ix_outlets_zone_id`)*
  - `zone_name VARCHAR(64)`
  - `initial_budget_poisha INTEGER` *(1 BDT = 100 Poisha, matching existing monetary minor-unit convention)*

### Verification of Existing Data Preservation (`bazarbondhu.db`, read-only inspection)
- `OUT001`–`OUT200` benchmark outlets: **200 / 200 preserved** (`total outlets: 234`).
- `sales` ledger records: **246,534 preserved** (`0` deleted or modified).
- Legacy `OUT001` inspected post-migration: `('OUT001', 'Bangladesh', None, None, 'Premium / affluent residential')` — existing location and `area_type` preserved intact; existing demo/legacy users retain `shopkeeper_type='existing'`, `onboarding_status='completed'`, `onboarding_completed=True`.

---

## 3. Eight-Zone Dhaka Pilot Implementation Details

| Zone ID | Zone Name | Included Pilot Areas | Stored Orthogonal Dimension (`area_type`) |
|---|---|---|---|
| `DHA-01` | Central Dhaka | Dhanmondi, Kalabagan, New Market | Kept separate (one of 9 `BENCHMARK_AREA_TYPES`) |
| `DHA-02` | North Dhaka | Uttara, Airport, Khilkhet | Kept separate |
| `DHA-03` | Gulshan Zone | Gulshan, Banani, Baridhara | Kept separate |
| `DHA-04` | Mirpur Zone | Mirpur 1–14, Pallabi | Kept separate |
| `DHA-05` | Old Dhaka | Chawkbazar, Lalbagh, Bangshal | Kept separate |
| `DHA-06` | Mohammadpur Zone | Mohammadpur, Adabor | Kept separate |
| `DHA-07` | East Dhaka | Badda, Rampura, Aftabnagar | Kept separate |
| `DHA-08` | South-East Dhaka | Jatrabari, Demra, Shyampur | Kept separate |

- **Explicit Separation:** `zone_id` / `zone_name` / `neighbourhood` store **where** the shop is located (`country="Bangladesh"`, `city="Dhaka"`), whereas `Outlet.area_type` stores **market environment** (`Middle-income residential`, `University / student areas`, etc.). Unknown `zone_id`, `area_type`, or `business_size` values are rejected with HTTP `422`.

---

## 4. Registration & Onboarding Flow

1. **Existing Shopkeeper (`shopkeeper_type = "existing"`):**
   - Selects *"বিদ্যমান দোকানদার — আমার আগে থেকেই মুদি দোকান আছে"*.
   - Startup budget field is **hidden and not sent**.
   - Backend sets `onboarding_status = "pending_existing_stock"`, `onboarding_completed = False`, `initial_budget_poisha = None`.
   - Redirects to `/onboarding/existing`, from which they proceed to `/inventory` to record actual products/batches or complete onboarding (`POST /api/auth/onboarding/complete`) to enter Dashboard (`/`).
2. **New Shopkeeper (`shopkeeper_type = "new"`):**
   - Selects *"নতুন দোকানদার — আমি নতুন মুদি দোকান শুরু করছি"*.
   - Conditionally displays required positive `initial_budget_bdt` input (`> 0` validated on both frontend and backend; stored as `initial_budget_poisha`).
   - Backend sets `onboarding_status = "pending_starter_kit"`, `onboarding_completed = False`, and creates **0 fake sales, 0 fake batches, and 0 `outlet_products`**.
   - Redirects to `/onboarding/starter` (Smart Shop Starter profile landing page ready for Phase 3 Step 2).
3. **Legacy & Demo Users (`owner` / `password123`):**
   - Sign in unchanged, retain `onboarding_completed = True`, and land directly on `/` Dashboard.

---

## 5. Actual Test Commands & Results

| Check | Command | Exact Result |
|---|---|---|
| **Phase 3 Step 1 Backend Suite** | `JWT_SECRET_KEY="phase3-step1-local-test-secret-key-32bytes" python3 backend/tests/test_phase3_step1_registration.py` | **PASSED (3/3 unittest cases + demo `owner` persistent DB login)** — Existing & New journeys, all 8 Dhaka zones, 422 rejections, poisha budget conversion, zero fabricated rows, legacy `ALTER TABLE` migration preservation, `owner` login. |
| **Auth & Multi-Branch Regression** | `JWT_SECRET_KEY="phase3-step1-local-test-secret-key-32bytes" python3 backend/tests/test_auth_and_branches.py` | **PASSED (13/13 tests)** |
| **Phase 2 Core Workflow Regression** | `JWT_SECRET_KEY="phase3-step1-local-test-secret-key-32bytes" python3 backend/tests/test_phase2_workflow.py` | **PASSED (6/6 sections / 12/12 checks)** |
| **TypeScript + Vite Production Build** | `cd frontend && npm run build` | **PASSED (`tsc` clean; `vite build` built in 2.75 s)** |
| **Frontend Vitest Unit Tests** | `cd frontend && npm test` | **7 / 8 test files passed (36 / 37 tests passed):** `phase3_onboarding.test.ts` (3/3), `api.test.ts` (10/10), `auth.test.ts` (3/3), `branch_authorization.test.ts` (6/6), `purchase.test.ts` (3/3), `discount.test.ts` (5/5), `expiry.test.ts` (3/3), `target_products_safety.test.ts` (3/4 passed; Product 4 failed with `'EXPIRED'` vs `'EXPIRING_TODAY'` due to UTC `2026-12-25` vs Asia/Dhaka `+06:00` post-midnight `2026-12-26` date mismatch in pre-existing expiry test). |

---

## 6. Known Limitations (Scoped for Next Steps)

1. **Cold-Start Recommendations Deferred to Step 2:** `/onboarding/starter` displays the persisted Dhaka Pilot profile and budget without generating starter assortments, rankings, or budget allocations yet.
2. **Pre-Existing Midnight UTC/Local Quirk in `target_products_safety.test.ts`:** `Product 4` in `frontend/src/engines/__tests__/target_products_safety.test.ts` uses `new Date().toISOString().split('T')[0]` (UTC date) while `calculateBatchRisk` / `daysUntilExpiry` compares against local time after midnight UTC+6; left untouched per strict Step-1 constraint against unrelated refactoring.
3. **Live Browser Interactive Check:** Full browser DOM interaction on `http://localhost:5173/login` was not run automatically via headless browser in this step; verified via Vitest unit tests, TypeScript/Vite build, and FastAPI `TestClient`.
