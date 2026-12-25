# PHASE 1: RUNTIME STABILIZATION REPORT — HAALKHATA (হালখাতা)

**Date:** 2026-12-25  
**Scope:** Runtime stabilization, dependency verification, dataset & database initialization, demo owner outlet seeding, FastAPI + AI/MCP startup verification, and frontend install/build verification.

---

## 1. Problems Discovered

1. **Missing `DataSets/sales.csv` on Disk:** `DataSets/sales.csv` (105.7 MB / 834,819 rows) is gitignored and was present only inside `DataSets/BazarBondhu_AI_Synthetic_Dataset.zip`. Without extracting it, `ml/inference/feature_builder.py` fails on backend startup and `backend/scripts/seed_db.py` cannot seed sales.
2. **Missing SQLite Database (`bazarbondhu.db`) on Disk:** In a fresh checkout, `bazarbondhu.db` did not exist. Additionally, `backend/main.py` lifespan auto-seeding only seeds `outlets`, `products`, `suppliers`, `outlet_products`, and `inventory_batches`, omitting `sales` and `wastage_records`.
3. **Demo Owner Outlet (`OUT-DEMO-OWNER`) Had Zero Inventory & Sales:** `backend/routers/auth.py` (`seed_default_users_if_needed`) created `owner` (`OUT-DEMO-OWNER`) and `admin` (`OUT-DEMO-ADMIN`) with empty `Outlet` rows containing **0 products, 0 batches, 0 sales, and 0 wastage records**, leaving the demo owner dashboard, inventory, expiry, and AI Copilot empty on login.
4. **`httpx2` in `backend/mcp_client.py` Was NOT a Bug — It Is Required by `mcp==2.3.0`:** Inspection of installed `mcp` (`2.3.0`) and `mcp.client.streamable_http.streamable_http_client` confirmed that `mcp` itself imports `httpx2` and requires `http_client: httpx2.AsyncClient | None`. `httpx2==2.16.2` is installed in Python `3.13.5` (pulled transitively by `mcp>=2.3.0`). Changing `httpx2` to `httpx` in `backend/mcp_client.py` would break `streamable_http_client`.
5. **NumPy / Pandas ABI Incompatibility on `pd.to_datetime()`:** The environment runs Python `3.13.5` with `numpy==2.4.4`, `pandas==2.2.2`, `scikit-learn==1.5.1`, and `joblib==1.4.2`. While `PredictionService` (`joblib.load` + `HGBDemandForecaster` inference) works cleanly without crashing, running `DataSets/validate_dataset.py` causes a **Segmentation Fault (exit 139)** in `pandas/core/dtypes/cast.py:_ensure_nanosecond_dtype` inside `pd.to_datetime()`. Additionally, root `requirements.txt` specifies `numpy>=1.26.0,<2.1.0`, whereas `ml/requirements.txt` pins `numpy==2.4.4`.
6. **Missing `.env` File (`JWT_SECRET_KEY` & `GEMINI_API_KEY`):** `.env` is absent locally. Without `JWT_SECRET_KEY` set in `.env` or environment variables, `/api/auth/login` and `/api/auth/register` return HTTP 500. Without `GEMINI_API_KEY`, `/api/ai/chat` cleanly falls back to `deterministic_mcp`.
7. **Missing `frontend/node_modules`:** Frontend dependencies were not installed locally (`vitest` and `vite` could not run initially).
8. **Brittle Outlet-Count Assertion in `test_unified_api.py`:** `backend/tests/test_unified_api.py` asserts `SELECT count(*) FROM outlets == 200` and `len(shops) == 200`. Once auth login (`OUT-DEMO-ADMIN`, `OUT-DEMO-OWNER`) or auth tests register new users/branches (`outlets` now has 212 rows), that hardcoded count check will no longer equal 200.

---

## 2. Files Modified & Created Locally

### Tracked Source Files Modified
1. **`backend/routers/auth.py`**
   - Added `_seed_demo_outlet_inventory_if_empty(db, demo_outlet_id, tag)` and wired it into `seed_default_users_if_needed(db)`.
   - When `OUT-DEMO-OWNER` or `OUT-DEMO-ADMIN` has zero `outlet_products`, clones `OUT001`'s catalog (`88` `outlet_products`), batches (`536` `inventory_batches`), sales (`1,608` `sales`), and wastage (`16` `wastage_records`) under deterministic `DEMO-OWN-*` / `DEMO-ADM-*` IDs while preserving strict multi-branch isolation.
2. **`frontend/package-lock.json`**
   - Automatically updated by `npm install` (`npm 11.19.0` removed 1 redundant `@rollup/rollup-darwin-arm64` line from root `dependencies` because it is already declared in `optionalDependencies` in `frontend/package.json`).

### Files Not Modified (Verified Intentional)
- **`backend/mcp_client.py`:** Kept `import httpx2` intact after verifying `mcp==2.3.0` (`streamable_http_client`) requires `httpx2.AsyncClient`.
- **`requirements.txt` / `ml/requirements.txt`:** Left untouched per Phase 1 instructions ("update requirements only if necessary" and avoid breaking Python 3.13 environment).

### Untracked Runtime / Report Artifacts Generated
- `DataSets/sales.csv` (extracted from `DataSets/BazarBondhu_AI_Synthetic_Dataset.zip`, gitignored)
- `bazarbondhu.db` (initialized & seeded SQLite database, gitignored)
- `frontend/node_modules/` (installed npm packages, gitignored)
- `frontend/dist/` (Vite production build output, gitignored)
- `PHASE_1_STABILIZATION_REPORT.md` (this report)

---

## 3. Exact Fixes Applied

1. **Extracted synthetic sales dataset:**
   - Unzipped `sales.csv` from `DataSets/BazarBondhu_AI_Synthetic_Dataset.zip` into `DataSets/sales.csv` (`101M` / `834,819` rows).
2. **Initialized & seeded SQLite (`bazarbondhu.db`):**
   - Executed `python3 backend/scripts/seed_db.py`, creating schema and seeding `outlets` (200), `products` (260), `suppliers` (120), `outlet_products` (13,256), `inventory_batches` (80,216), `sales` (`>= 2026-08-01`: 243,318 rows), and `wastage_records` (3,237), passing `PRAGMA foreign_key_check` with `0` violations.
3. **Seeded usable retail history for demo accounts (`backend/routers/auth.py`):**
   - Added `_seed_demo_outlet_inventory_if_empty` so `owner` (`OUT-DEMO-OWNER`) and `admin` (`OUT-DEMO-ADMIN`) have `88` products, `536` batches, `1,608` sales, and `16` wastage records isolated to their own demo outlets.
4. **Installed frontend dependencies & verified build:**
   - Installed `frontend/node_modules` via `npm install --no-audit --no-fund`.

---

## 4. Commands Executed

| Command | Outcome |
|---|---|
| `git status` | Verified clean starting tree on `main` |
| `python3 -c "..."` (package & `streamable_http_client` inspection) | Verified Python `3.13.5`, `numpy 2.4.4`, `pandas 2.2.2`, `scikit-learn 1.5.1`, `mcp 2.3.0`, `httpx2 2.16.2`, `httpx 0.28.1` |
| `python3 -c "joblib.load(...)"` | Verified 7d (`HGBDemandForecaster`, 67 features) & 30d models load cleanly |
| `unzip -o DataSets/BazarBondhu_AI_Synthetic_Dataset.zip sales.csv -d DataSets/` | Extracted `DataSets/sales.csv` |
| `python3 -X faulthandler DataSets/validate_dataset.py` | **Failed (SIGSEGV)** in `pandas/core/dtypes/cast.py:_ensure_nanosecond_dtype` (`pd.to_datetime`) |
| `python3 -X faulthandler -c "from ml.inference.prediction_service import ..."` | Passed (`Predict OK: 4.742362464665521 21.28045030145564`) |
| `python3 backend/scripts/seed_db.py` | Passed (`0` FK violations, `bazarbondhu.db` 96.25 MB) |
| `python3 backend/tests/test_unified_api.py` | Passed `11/11` checks (run prior to auth/demo user creation) |
| `python3 backend/tests/test_business_apis.py` | Passed all isolated edge-case, authoritative DB, and error contract checks |
| `python3 -m unittest discover -s mcp_server/tests` | Passed `32/32` tests in `0.111s` |
| `python3 backend/tests/test_product_mapping_audit.py` | Passed `8/8` checks |
| `cd frontend && npm install --no-audit --no-fund` | Installed 229 packages (with `allowScripts` warning for `esbuild`/`fsevents`) |
| `cd frontend && npm test` | Passed `7/7` test files (`33/33` tests) |
| `cd frontend && npm run build` | Passed `tsc && vite build` (`2954` modules, built in `3.93s`) |
| `JWT_SECRET_KEY=... python3 -c "..."` (FastAPI `TestClient(app)` startup, health, `owner` login, `OUT-DEMO-OWNER` APIs, AI/MCP fallback) | Passed all checks |
| `python3 backend/tests/test_auth_and_branches.py` | Passed `13/13` tests (`0.701s`) |
| `python3 backend/tests/test_ai_agent.py` | Passed `15/15` tests (`0.422s`) |
| `python3 ml/inference/test_prediction_service.py` | Passed `13/13` checks |
| `python3 ml/api/test_api.py` | Passed `10/10` checks |
| `python3 ml/inference/test_feature_builder.py` | **Could not complete**: missing `ml/data/model_dataset_7d.csv` (gitignored) |

---

## 5. Test Results Summary

### Passed
- **Unified Backend API (`test_unified_api.py` on clean 200-outlet DB):** `11/11` checks passed.
- **Business Read APIs (`test_business_apis.py`):** All Part A (6 edge-case checks), Part B (4 authoritative DB checks), and Part C (validation error checks) passed.
- **MCP Server & Protocol (`mcp_server/tests`):** `32/32` tests passed (including read-only SQLite enforcement and Streamable HTTP lifecycle).
- **Product Mapping Audit (`test_product_mapping_audit.py`):** `8/8` checks passed.
- **Auth & Multi-Branch RBAC (`test_auth_and_branches.py`):** `13/13` tests passed.
- **AI Agent & MCP Security (`test_ai_agent.py`):** `15/15` tests passed.
- **ML PredictionService (`test_prediction_service.py`) & ML FastAPI (`ml/api/test_api.py`):** `13/13` and `10/10` checks passed.
- **Unified Startup + Demo Owner (`OUT-DEMO-OWNER`) + AI Deterministic Fallback Verification:**
  - `/`, `/health`, `/api/health`, `/api/ai/health` -> `200 OK`
  - `owner` login -> `OUT-DEMO-OWNER` (`88` products, `536` batches, `1,608` sales, `16` wastage records; Dashboard `70` stocked, `18` low stock, `৳319,697.80` revenue)
  - `/api/ai/chat` (Bangla sales, English low-stock, Bangla expiry) -> `200 OK`, `provider: deterministic_mcp`
- **Frontend Tests & Build:** `7/7` Vitest files (`33/33` tests) passed; `tsc && vite build` succeeded in `3.93s`.

### Failed
- **`DataSets/validate_dataset.py`:** Crashed with **Segmentation Fault (exit 139)** in `pandas/core/dtypes/cast.py:_ensure_nanosecond_dtype` due to `pandas 2.2.2` + `numpy 2.4.4` ABI mismatch on `pd.to_datetime()`.

### Could Not Be Executed
- **`ml/inference/test_feature_builder.py`:** Exited because `ml/data/model_dataset_7d.csv` is gitignored and absent on disk.
- **`ml/scripts/verify_final_models.py`:** Not run (depends on `ml/data/*.csv` and `ml/predictions/*.csv`, both gitignored and absent).
- **Live Gemini API (`provider: gemini_live`) & live Vite dev server HTTP check:** `.env` / `GEMINI_API_KEY` is not configured locally; deterministic MCP fallback was verified instead, and frontend was verified via `npm test` + `npm run build` (`vite build`).

---

## 6. Remaining Blockers (To Address Before/During Phase 2)

1. **No `.env` Configured Locally:** Users starting the backend locally must create `.env` from `.env.example` with a `JWT_SECRET_KEY` (and optional `GEMINI_API_KEY`), or auth endpoints will return HTTP 500.
2. **NumPy / Pandas ABI Mismatch (`numpy 2.4.4` + `pandas 2.2.2`):** Avoid `pd.to_datetime()` in runtime code or align `pandas` (>=2.2.3/2.3.x for Python 3.13 + NumPy 2.x) in a clean virtualenv. Also reconcile `requirements.txt` (`numpy<2.1.0`) vs. `ml/requirements.txt` (`numpy==2.4.4`).
3. **Root `vercel.json` Path Mismatch:** Points to `Frontend` instead of `frontend` (fails on case-sensitive Linux builds).
4. **Functional Phase 2 Gaps (Expected, Out of Phase 1 Scope):**
   - Backend write APIs (`POST /products`, `/batches`, `/sales`, `/wastage`), auth guards on `/api/v1/*` read routes, wiring `Purchase.tsx` to `/api/v1/predict`, adapting `InferenceFeatureBuilder` to live SQLite + `date.today()` (with `<28d` cold-start fallback), and removing hardcoded `"2026-11-15"`/`"2026-11-16"` dates in `ai_service.py` / `mcp_client.py`.

---

## 7. Phase 2 Readiness Verdict

- **Backend Ready for Phase 2?** **YES (with `.env` `JWT_SECRET_KEY` set at runtime).** FastAPI starts cleanly, SQLite (`bazarbondhu.db`) is seeded and verified, `OUT-DEMO-OWNER` has realistic products/batches/sales, `PredictionService` loads cleanly, and AI/MCP deterministic fallback works.
- **Frontend Ready for Phase 2?** **YES.** `node_modules` is installed, all 33 Vitest unit tests pass, and `tsc && vite build` succeeds cleanly.
