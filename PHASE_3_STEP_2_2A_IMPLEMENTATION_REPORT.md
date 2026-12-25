# Haalkhata Phase 3 — Step 2.2A: Implementation Report
## Backend Recommendation Engine & 365-Day Benchmark Artifact

**Date:** 2026-12-26  
**Authoritative Spec:** Phase 3 Step 2.1 Approved Baseline (`RECOMMENDATION_METHODOLOGY`, `PRODUCT_DECISIONS`, `FINAL_REVIEW_REPORT`, `RECONCILIATION_REPORT`, `FINAL_MATHEMATICAL_CLARIFICATION_REPORT`)  
**Scope:** Backend deterministic 365-day benchmark artifact builder, precomputed JSON artifact + SHA-256 manifest, pure read-only cold-start recommendation engine, and unit test suite. Zero API routes, frontend code, database schemas, or Phase 2 services were modified.

---

## 1. Files Created & Modified

### New Files Created in Step 2.2A
1. [backend/scripts/build_cold_start_benchmark.py](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/backend/scripts/build_cold_start_benchmark.py) — Deterministic 365-day artifact builder, CSV validator, and manifest SHA-256 generator.
2. [backend/artifacts/cold_start_benchmark_365d.json](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/backend/artifacts/cold_start_benchmark_365d.json) — Precomputed 365-day synthetic benchmark artifact (`2,638,958` bytes).
3. [backend/artifacts/cold_start_benchmark_365d.manifest.json](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/backend/artifacts/cold_start_benchmark_365d.manifest.json) — Source CSV checksums, artifact SHA-256 digest, and validation audit summary.
4. [backend/services/cold_start_service.py](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/backend/services/cold_start_service.py) — Read-only cold-start cohort matcher, Formula A scorer, shelf-life/cold-chain filter, and integer-poisha two-pass budget allocator.
5. [backend/tests/test_cold_start_engine.py](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/backend/tests/test_cold_start_engine.py) — `unittest` suite covering cohort fallback tiers, metric independence, shelf-life strict `< 50%` limits, refrigeration gates, budget caps, determinism, and zero DB mutation.
6. [PHASE_3_STEP_2_2A_IMPLEMENTATION_REPORT.md](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/PHASE_3_STEP_2_2A_IMPLEMENTATION_REPORT.md) & [PHASE_3_STEP_2_2A_VERIFICATION_REPORT.md](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/PHASE_3_STEP_2_2A_VERIFICATION_REPORT.md).

### Existing Files Modified
- **None.** All existing application modules (`backend/routers/`, `backend/main.py`, `backend/models.py`, `backend/services/forecasting_service.py`, `backend/services/inventory_service.py`, `frontend/`, and `bazarbondhu.db`) remain completely untouched.

---

## 2. Benchmark Artifact Checksums & Validation Summary

### Source Files (`DataSets/`, Exclusive 365-Day Window `2025-11-16`..`2026-11-15`)

| File | Row Count | Byte Size | SHA-256 |
|---|---:|---:|---|
| `DataSets/outlets.csv` | `200` (`OUT001`–`OUT200`) | `50,985` | `457644532e989b2fcd0b18fe6bbbfb096d38b360165f9005381ed48328f25715` |
| `DataSets/products.csv` | `260` | `51,816` | `72f46135e4ffb98925a5363e4ef7bf53509d982610388de64d99806d30325d7f` |
| `DataSets/outlet_products.csv` | `13,256` (all active) | `882,336` | `89fec05834775339268fef3bc18b7dea05bff2923eb9095666980bb22d58f676` |
| `DataSets/sales.csv` | `834,819` (`365` distinct dates) | `105,699,661` | `26048644222487aecfc09e694af1cc2dc180b43611a78e9cbdc28ef371ebf35a` |

### Generated Artifact & Manifest Checksums
- **`backend/artifacts/cold_start_benchmark_365d.json`:**
  - File SHA-256: `7e521b14d9cf1a473d2540a168fce793f9c95edcf2bf6ad1f2ffb221066882b3`
  - Canonical JSON SHA-256: `421562ff2f271d06fa6eec0f84216df186112468ceea31e15086ea8498b5afb2`
  - Reproducibility: Repeating `python3 -m backend.scripts.build_cold_start_benchmark` produced the exact identical file SHA-256 (`7e521b14...`).
- **`backend/artifacts/cold_start_benchmark_365d.manifest.json`:**
  - File SHA-256: `de02846ff9b6cf7a74f6c8da311d9a73a0300dac758d26e0bbd21a7921a0b9e8`

### Cohort Statistics & Exclusions Detected During Validation
- **Orphan / Invalid Keys:** `0` orphan outlets, `0` orphan products, `0` sales outside `outlet_products.csv`, `0` `quantity_sold <= 0`, `0` dates outside `2025-11-16..2026-11-15`.
- **Exact Cohort Cells (`9 area_types × 5 business_sizes = 45`):**
  - `19` exact cells meet `MIN_COHORT_OUTLETS = 5`.
  - `26` exact cells have `< 5` outlets (`9` cells with `0` outlets, `17` cells with `1–4` outlets) and trigger Tier 2/3/4 fallback.
- **`Premium supermarket` Scarcity:** Global `Premium supermarket` cohort has `4` stores (`meets_min_cohort_threshold = False`); pooled `Supermarket` cohort (`Large + Premium`) contains `28` stores.
- **Zero-Sales Stocked Pairs:** `2 / 13,256` stocked `(outlet, product)` pairs recorded `0` sales over the 365-day window and contribute `0.0` to both conditional median velocity and unconditional cohort mean demand.
- **Cold-Chain & Catalog Hygiene Findings:** `269` benchmark `outlet_products` rows link `Chilled` SKUs to `has_refrigeration = False` stores (blocked at recommendation time via `L6`); `0` invalid catalog costs and `0` missing/non-positive perishable shelf lives detected in `products.csv`.

---

## 3. Architecture Implemented (`cold_start_service.py`)

1. **Geographic Isolation (`L1`):** `zone_id` / `neighbourhood` populate `location_context` (`geographic_role_only: true`) via `resolve_dhaka_zone` and never touch `_resolve_cohort`, Formula A scoring, or quantity math.
2. **4-Tier Cohort Hierarchy (`L2`, `L3`):** `TIER_1_EXACT_PEER` (`N >= 5`) -> `TIER_2_AREA_SCALED` (clipped `[0.25, 4.0]` using `by_business_size` or `pooled_supermarket` for `Premium supermarket` with `LOW_SAMPLE_POOLED_SCALE` warning) -> `TIER_3_GLOBAL_SIZE` (`N >= 5`) -> `TIER_4_SUPERMARKET_POOLED` (`N = 28`, `LOW_SAMPLE_COHORT_FALLBACK` for `Premium supermarket` without `area_type`).
3. **Independent Metrics & Unchanged Formula A (`L4`):**
   - `peer_conditional_daily_velocity` (`median` over stocking outlets $S_p$, scaled by $r_{\text{scale}}$) feeds `norm_vel_p` in Formula A (`0.45 * pen + 0.30 * norm_vel + 0.20 * ess + 0.05 * shelf_safety`).
   - `expected_new_shop_daily_demand` (`unconditional_daily_demand_estimate`, arithmetic mean across all $N_{\text{cohort}}$ outlets assigning `0.0` to unstocked outlets, scaled by $r_{\text{scale}}$) feeds `ceil(expected_demand * eff_cov)`. Never derived from `pen * conditional_median`.
   - Non-essentials with `n_stock < 3` or `unconditional == 0` are excluded; essentials use conservative `1–2` unit fallback flagged `INSUFFICIENT_PEER_DEMAND_FALLBACK`.
4. **Hard Refrigeration Gate & Strict Shelf-Life Safety (`L6`):** Excludes all `28` `Chilled` SKUs when `has_refrigeration = False`. Uses `compute_strict_perishable_cap(S) = (S - 1) // 2` (`< 0.5 * S` strictly); missing/`<= 0` shelf lives and `S <= 2` (`7` `Tilapia fish` SKUs at `2d`) are excluded from automatic recommendations and returned in `manual_review_items`.
5. **Explicit Budget Confirmation, Purchasing Scope & Integer-Poisha Allocator (`D1`, `D3`, `D4`, `L9`):**
   - Enforces `budget_confirmed = True` and `initial_product_budget_bdt > 0`; provides `get_editable_budget_suggestion(business_size)` (`Micro: 11000`, `Small: 30000`, `Medium: 43500`, `Supermarket: 230000`) with `BUDGET_SCOPE_NOTICE`.
   - Pass 1 covers the `6` core essential categories (`max_per_subcategory = 1`); Pass 2 expands (`max_per_subcategory = 2` cumulative, excluding `0`-stocking fallbacks); compression ladder `5d -> 3d -> 2d -> 1d -> unit_qty` ensures `spent_poisha <= budget_poisha` and emits exact adequacy statuses (`ADEQUATE`, `COMPRESSED_COVERAGE`, `INCOMPLETE_ESSENTIAL_BASKET`, `BUDGET_BELOW_MINIMUM_SKU_COST`).
6. **Zero Phase 2 / Database Side Effects (`L7`, `L8`, `L10`, `L11`):** Engine operates purely in memory from the verified 365-day JSON artifact with `seasonal_uplift_applied = False` and `data_provenance = "synthetic_benchmark_cohort"`.

---

## 4. Limitations & Deferred Scope

- **API & UI Deferred to Step 2.2B/2.2C:** No HTTP routes (`/cold-start-recommendations`, `/starter-assortment/apply`), database receipt flows, or `OnboardingStarter.tsx` changes were implemented here.
- **Synthetic Cohort Origin:** Real-world predictive performance awaits Phase 4 Dhaka POS data.
- **Unit-Level Costs:** Wholesale bulk sack/carton MOQs remain outside catalog metadata.
