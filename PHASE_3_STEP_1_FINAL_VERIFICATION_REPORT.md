# Haalkhata Phase 3 Step 1 — Final Verification & Stabilization Report

**Date:** 2026-12-26 (00:30 +06:00)  
**Baseline Commit:** `8f17834` (`feat: Implement Dhaka Pilot Zones and Market Taxonomy for Phase 3 Onboarding`)  
**Recommendation:** **READY FOR STEP 2** *(Backend APIs, DB schema preservation, Vitest 37/37, Vite production build, and regression suites all pass; interactive Chrome browser verification could not connect due to Chrome DevTools remote debugging not running on the host.)*

---

## 1. Verification Findings

### 1.1 Investigation of Failing Frontend Test (`target_products_safety.test.ts`)
- **Symptom:** After crossing local midnight (`00:00 +06:00` in Asia/Dhaka on `2026-12-26` while UTC was still `2026-12-25T18:11Z`), `Product 4: ব্রোকলি (expiry date is today)` failed in `calculateBatchRisk` (`expiryTier` returned `'EXPIRED'` instead of `'EXPIRING_TODAY'`).
- **Pre-Existing Status:** Yes — this bug pre-existed Phase 3 Step 1 (`expiry.ts`, `utils.ts`, `haalkhataFeatures.ts`, and `target_products_safety.test.ts` were untouched in Step 1).
- **Exact Root Cause (Timezone & Test Assumption Mismatch):**
  1. `target_products_safety.test.ts` constructed `todayStr` via `new Date().toISOString().slice(0, 10)` (UTC date `'2026-12-25'`).
  2. `utils.ts`'s `daysUntilExpiry()` computes `differenceInDays(parseISO(expiryDate), new Date())` using **local midnight** (`2026-12-25 00:00 +06:00`) vs local `new Date()` (`2026-12-26 00:27 +06:00`), returning `-1` (`EXPIRED`).
  3. Meanwhile, `haalkhataFeatures.ts`'s `calculateBatchClearingStrategy()` parsed `new Date(batch.expiryDate).getTime()` as **UTC midnight** (`2026-12-25T00:00Z`) against `Date.now()` (`2026-12-25T18:27Z`), masking the discrepancy until `00:00–05:59 +06:00`.
- **Verification Outcome:** Resolved cleanly without weakening any assertion or modifying `expiry.ts` / `utils.ts` business rules.

### 1.2 Dhaka Zone & Neighbourhood Validation Audit
- **Gap Identified:** Before stabilization, `Auth.tsx` used a free-text neighbourhood input while `backend/locations.py` validated `zone_id` (`DHA-01`..`DHA-08`) without checking whether `neighbourhood` belonged to that zone. Choosing `DHA-03` (`Gulshan Zone`) in the UI left `"Dhanmondi"` selected, and API callers could pair `DHA-01` with `"Gulshan"` or `"Atlantis"`.
- **Fix Applied:** Enforced strict zone-neighbourhood consistency across both backend validation and frontend dropdown selection, while preserving backward compatibility for legacy non-zone requests (`zone_id=None`) and keeping `area_type` (the 9 market environments) orthogonal.

### 1.3 Registration, Auth & Cross-User Onboarding Authorization Audit
- **Gap Identified:** `POST /api/auth/onboarding/complete` authenticated `current_user` cleanly via JWT, but accepted no `outlet_id` ownership check when verifying multi-outlet authorization.
- **Fix Applied:** Added optional `outlet_id: Optional[str] = None` to `POST /api/auth/onboarding/complete` calling `verify_outlet_access(outlet_id, current_user, db)` when provided, verified HTTP `401` (unauthenticated) and HTTP `403` (cross-user outlet attempt), alongside all Existing/New Shopkeeper registration, budget validation (`> 0` BDT -> poisha), and demo `owner` login checks.

---

## 2. Targeted Fixes Applied (On Top of `8f17834`)

1. `frontend/src/mock/haalkhataFeatures.ts` — Updated `calculateBatchClearingStrategy()` to compute `daysUntil` using local calendar day boundaries (`differenceInDays(parseISO(batch.expiryDate), startOfDay(new Date()))`), matching `utils.ts`'s `daysUntilExpiry`.
2. `frontend/src/engines/__tests__/target_products_safety.test.ts` — Replaced UTC `.toISOString().slice(0, 10)` date formatting with local `format(..., 'yyyy-MM-dd')` so "expiry date is today" holds across all 24 hours in Asia/Dhaka (`+06:00`) and UTC.
3. `backend/locations.py` — Added `_neighbourhood_matches_area()` and `validate_zone_neighbourhood(zone_id, neighbourhood)`:
   - Supports canonical zone areas plus natural pilot sub-areas (e.g. `Dhanmondi 9/A` in `DHA-01`, `Banani Road 11` in `DHA-03`, `Mirpur 10` in `DHA-04` for `Mirpur 1–14`).
   - Explicitly rejects cross-zone conflicts (e.g. `DHA-01` + `Gulshan` -> HTTP `422`).
   - Explicitly rejects unknown/unsupported neighbourhoods when `zone_id` is set (e.g. `DHA-01` + `Atlantis` -> HTTP `422`).
4. `backend/routers/auth.py` — Enforced `validate_zone_neighbourhood` in `POST /api/auth/register` and `POST /api/auth/branches`, and added `verify_outlet_access` guard on optional `outlet_id` in `POST /api/auth/onboarding/complete`.
5. `frontend/src/pages/Auth.tsx` — Bound the neighbourhood selector directly to the selected Dhaka zone's `included_areas` (`handleZoneChange` auto-syncs `primaryArea` when switching zones, preventing silent zone-area mismatches in both primary and extra branches).
6. `backend/tests/test_phase3_step1_registration.py` — Added tests for cross-zone conflict rejection (`422`), unsupported neighbourhood rejection (`422`), unauthenticated onboarding completion (`401`), and cross-user outlet onboarding completion (`403`).

---

## 3. Exact Test Results (Executed After Final Edits)

| Test Suite | Command | Exact Result | Notes |
|---|---|---|---|
| **Phase 3 Step 1 Backend Suite** | `JWT_SECRET_KEY="phase3-verify-secret-key-at-least-32bytes" python3 backend/tests/test_phase3_step1_registration.py` | **PASSED (3/3 unittest cases + demo `owner` persistent login)** | Verified Existing & New journeys, all 8 zones, cross-zone & unknown neighbourhood `422`, budget validation & poisha conversion, `401`/`403` onboarding completion guard, idempotent legacy DB migration, zero fabricated rows, and `owner` login. |
| **Auth & Multi-Branch Suite** | `JWT_SECRET_KEY="phase3-verify-secret-key-at-least-32bytes" python3 backend/tests/test_auth_and_branches.py` | **PASSED (13/13 tests)** | Verified Argon2id, SHA-256 upgrade, JWT lifecycle, multi-branch isolation. |
| **Phase 2 Core Workflow Suite** | `JWT_SECRET_KEY="phase3-verify-secret-key-at-least-32bytes" python3 backend/tests/test_phase2_workflow.py` | **PASSED (6/6 sections / 12/12 checks)** | Zero regression across FEFO sales, inventory, dashboard, ML & statistical forecasts, and reorder rules. |
| **Frontend Vitest Suite** | `cd frontend && npm test` | **PASSED (8/8 test files, 37/37 tests)** | Including `target_products_safety.test.ts` (**4/4**), `phase3_onboarding.test.ts` (**3/3**), `api.test.ts` (**10/10**), `branch_authorization.test.ts` (**6/6**), `discount.test.ts` (**5/5**), `auth.test.ts` (**3/3**), `expiry.test.ts` (**3/3**), `purchase.test.ts` (**3/3**). |
| **Frontend Production Build** | `cd frontend && npm run build` | **PASSED (`tsc` + `vite build` in 2.87 s)** | 2,957 modules transformed with 0 TypeScript errors. |

---

## 4. Browser Verification Status

- **Status:** **UNAVAILABLE / NOT EXECUTED** (do not claim UI DOM verification passed).
- **Details:** The `browser` subagent attempted to run the 7-step UI smoke test against `http://localhost:5173/login` (with both local servers running: FastAPI on `127.0.0.1:8000` and Vite on `localhost:5173`), and reported Chrome DevTools connection failure:
  - `Could not find DevToolsActivePort for chrome at /Users/mdshahriarrahman/Library/Application Support/Google/Chrome/DevToolsActivePort (ENOENT)` (Google Chrome not running with remote debugging enabled).

---

## 5. Database Preservation & Idempotency Evidence

Verified read-only on `bazarbondhu.db` after running `ensure_phase3_schema_columns(engine)` multiple times:

- **Idempotency:** Executing `ensure_phase3_schema_columns(engine)` twice back-to-back succeeded with zero errors.
- **Preserved Record Counts:**
  - `outlets`: **243** (`OUT001`–`OUT200`: **200/200 intact**)
  - `products`: **260**
  - `outlet_products`: **13,432**
  - `inventory_batches`: **81,288**
  - `sales`: **246,534**
- **Demo Account Preservation:**
  - `owner` user row: `('owner', 'existing', 'completed', 1)`
  - `OUT-DEMO-OWNER` outlet row: `('OUT-DEMO-OWNER', 'Bangladesh', None, 'mixed')`
- **No Fake Records Generated:** Confirmed in `test_phase3_step1_registration.py` that newly registered outlets start with `0` `sales`, `0` `inventory_batches`, and `0` `outlet_products`.

---

## 6. Remaining Risks

1. **Unverified Live Browser DOM Interaction:** While TypeScript compilation, Vite bundle, `AuthContext` routing logic (`phase3_onboarding.test.ts`), and backend HTTP contracts all pass, interactive browser click-through was blocked by Chrome remote debugging unavailability and should be quickly spot-checked manually at `http://localhost:5173/login`.
2. **Pre-Existing `discount.test.ts` Target Date Formatting:** `discount.test.ts` line 86 uses `new Date().toISOString().split('T')[0]` as a display string on a manually constructed `BatchWithRisk` (`daysRemaining: 0` hardcoded), so it did not fail, though local `format()` is preferred for calendar consistency if modified later.
3. **Sub-Area String Freedom Removed from Primary Pilot UI:** Replacing free-text neighbourhood input with a `included_areas` `<select>` guarantees zone-area consistency; if a shop wants to specify a road/sector within a canonical area (e.g. `"Dhanmondi 9/A"`), a future optional street detail input can be added on top of canonical `neighbourhood` selection.

---

## 7. Final Recommendation

**READY FOR STEP 2.**  
The registration contracts, 8-zone Dhaka Pilot + orthogonal `area_type` segmentation, zone-neighbourhood consistency validation, conditional startup budget storage, onboarding authorization, non-destructive SQLite schema, Phase 2 core workflow, and all automated backend/frontend suites (100% pass after final edits) form a stable foundation for implementing Step 2 (Cold-Start Smart Shop Starter & Existing-Stock Onboarding).
