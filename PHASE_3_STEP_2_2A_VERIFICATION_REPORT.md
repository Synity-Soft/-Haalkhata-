# Haalkhata Phase 3 — Step 2.2A: Verification Report

**Date:** 2026-12-26  
**Scope:** End-to-end verification of `build_cold_start_benchmark.py`, `cold_start_benchmark_365d.json`, `cold_start_service.py`, `test_cold_start_engine.py`, Phase 2/Auth/Phase 3 Step 1 regressions, and strict scope isolation.

---

## 1. Automated Test Commands & Exact Results

| Suite | Command Executed | Outcome | Verified Coverage |
|---|---|---|---|
| **Step 2.2A Cold-Start Engine & Artifact Suite** | `JWT_SECRET_KEY="step22a-verify-secret-key-at-least-32bytes" python3 -m unittest backend.tests.test_cold_start_engine -v` | **PASSED (13/13 tests in 0.084s)** | Artifact manifest & 365d exclusivity; byte-identical artifact rebuild determinism; skewed cohort proof (`median=1.0`, `mean=2.4 != 0.6*1.0`, unstocked zeroes); tampered SHA-256 rejection; Tiers 1–4 + `Premium supermarket` pooling; `DHA-01`/`DHA-06` zone invariance; Formula A exact score & unconditional quantity sizing; essential `1–2` fallback vs non-essential exclusion; all `12` perishable shelf-life edge cases (`None, -3, 0, 1, 2, 3, 4, 5, 7, 20, 21, 30`); `has_refrigeration=False` chilled exclusion (`28` SKUs); Pass 1 (`<=1`) & Pass 2 (`<=2`) subcategory limits; `budget_confirmed=True` guard, compression (`500 BDT`), incomplete basket (`120 BDT`), below-min (`5 BDT`), invalid cost (`0`) exclusion; provenance, `seasonal_uplift_applied=False`, and zero DB mutation across `outlets`, `products`, `outlet_products`, `inventory_batches`, `sales`. |
| **Phase 2 Core Workflow Regression Suite** | `JWT_SECRET_KEY="step22a-verify-secret-key-at-least-32bytes" python3 backend/tests/test_phase2_workflow.py` | **PASSED (6/6 test sections)** | Auth/401/403 isolation; product & FEFO batch creation; invalid-qty `422` & oversell `400`; 12 kg multi-batch FEFO sale + idempotency; dashboard KPI summary; live ML (`ml_hgb`), statistical fallback, & reorder recommendations untouched. |
| **Auth & Multi-Branch Regression Suite** | `JWT_SECRET_KEY="step22a-verify-secret-key-at-least-32bytes" python3 backend/tests/test_auth_and_branches.py` | **PASSED (13/13 tests in 0.524s)** | Password hashing, Argon2id upgrade, JWT lifecycle, branch creation, cross-outlet `403`/`404` isolation. |
| **Phase 3 Step 1 Registration Regression Suite** | `JWT_SECRET_KEY="step22a-verify-secret-key-at-least-32bytes" python3 backend/tests/test_phase3_step1_registration.py` | **PASSED (3/3 unittest cases + demo `owner` persistent login)** | Additive schema check; all 8 Dhaka zones & `422` neighbourhood validation; existing & new shopkeeper journeys + demo `owner` login. |

---

## 2. Artifact Reproducibility & Checksum Verification

Executed twice back-to-back with `python3 -m backend.scripts.build_cold_start_benchmark && shasum -a 256 backend/artifacts/cold_start_benchmark_365d.json backend/artifacts/cold_start_benchmark_365d.manifest.json`:

- **Run 1 & Run 2 `cold_start_benchmark_365d.json` SHA-256:** `7e521b14d9cf1a473d2540a168fce793f9c95edcf2bf6ad1f2ffb221066882b3` *(byte-for-byte identical)*
- **Run 1 & Run 2 `cold_start_benchmark_365d.manifest.json` SHA-256:** `de02846ff9b6cf7a74f6c8da311d9a73a0300dac758d26e0bbd21a7921a0b9e8` *(byte-for-byte identical)*

---

## 3. Scope Compliance & Database Integrity Check

- **Zero Existing Code / Schema / Frontend Edits:** Verified via `git status --short` — only Step 2.1 documentation files plus the new Step 2.2A files (`backend/scripts/build_cold_start_benchmark.py`, `backend/artifacts/`, `backend/services/cold_start_service.py`, `backend/tests/test_cold_start_engine.py`, and the two Step 2.2A reports) appear in the working tree.
- **Database Preservation:** `bazarbondhu.db` read-only check confirms catalog (`products`: `260`), catalog links (`outlet_products`: `13,432`), batches (`inventory_batches`: `81,288`), and sales (`sales`: `246,534`) remain completely untouched; `test_provenance_seasonal_disabled_and_zero_db_mutation` confirmed zero mutations during cold-start recommendation execution. *(Note: `test_phase2_workflow.py`, `test_auth_and_branches.py`, and `test_phase3_step1_registration.py` created isolated synthetic test `users`/`outlets` rows during their existing HTTP registration regression checks, as expected for those suites.)*

---

## 4. Readiness Statement

Step 2.2A backend recommendation engine and deterministic 365-day benchmark artifact are **verified and ready** for Step 2.2B (backend API routes & safe catalog application integration) upon Product Owner authorization.
