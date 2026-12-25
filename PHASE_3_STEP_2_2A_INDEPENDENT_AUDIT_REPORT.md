# Haalkhata Phase 3 — Step 2.2A Independent Source Code Audit Report

**Audit Date:** 2026-12-26  
**Audited Scope:** Direct line-by-line source code audit of Step 2.2A deliverables against the approved Step 2.1 specification (`RECOMMENDATION_METHODOLOGY`, `PRODUCT_DECISIONS`, `FINAL_REVIEW_REPORT`, `RECONCILIATION_REPORT`, `FINAL_MATHEMATICAL_CLARIFICATION_REPORT`).  
**Restrictions Enforced:** Zero changes to source code, tests, artifacts, schemas, database records, or prior reports.

**Files Audited:**
- [backend/scripts/build_cold_start_benchmark.py](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/backend/scripts/build_cold_start_benchmark.py) (`487` lines)
- [backend/services/cold_start_service.py](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/backend/services/cold_start_service.py) (`989` lines)
- [backend/artifacts/cold_start_benchmark_365d.manifest.json](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/backend/artifacts/cold_start_benchmark_365d.manifest.json) (`63` lines)
- [backend/artifacts/cold_start_benchmark_365d.json](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/backend/artifacts/cold_start_benchmark_365d.json) (`67,054` lines / `2,638,958` bytes)
- [backend/tests/test_cold_start_engine.py](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/backend/tests/test_cold_start_engine.py) (`737` lines)

---

## Executive Verdict: **PASS WITH REQUIRED FIXES**

The core mathematical, algorithmic, and isolation architecture is **sound and faithful to Step 2.1**:
- No Critical or High defects exist (no budget overruns, no DB mutations, no Phase 2 coupling, no metric conflation, no `>= 0.5 * shelf_life` perishable leakage, and no `zone_id` demand prediction leakage).
- Three **Medium** and several **Low** implementation/test items were uncovered in source code and require cleanup before or at the start of Step 2.2B.

---

## 1. Confirmed Compliant Requirements (With Exact Source Evidence)

### 1.1 Cohort Matching (`_resolve_cohort`, `cold_start_service.py:293-391`)
- **Strict Geographic `zone_id` Isolation (`L1`):** `generate_cold_start_recommendations` (`lines 700-709`) resolves `request.zone_id` solely into `location_context` (`"geographic_role_only": True`). `_resolve_cohort(artifact, canonical_area, canonical_size)` accepts only `area_type` and `business_size`; `zone_id` and `neighbourhood` never appear in cohort lookup, scoring, or sizing.
- **Tier Order & Minimum Threshold (`N = 5`, `L2`):**
  - **Tier 1 (`TIER_1_EXACT_PEER`, `lines 310-322`):** Exact `f"{area_type}||{business_size}"` cell selected only if `target_cell_count >= MIN_COHORT_OUTLETS (5)` -> `cohort_confidence = "STANDARD"`, `scale_ratio = 1.0`.
  - **Tier 2 (`TIER_2_AREA_SCALED`, `lines 324-357`):** Triggered when Tier 1 `< 5` and `by_area_type[area_type]["cohort_outlet_count"] >= 5`. Computes `raw_ratio = anchor_cogs / area_cogs`, clamped via `max(0.25, min(4.0, raw_ratio))`.
  - **Premium Supermarket Handling (`L2`):** In Tier 2 (`lines 328-337`), `Premium supermarket` uses `pooled_supermarket` (`N = 28`) as its scale anchor (`LOW_SAMPLE_POOLED_SCALE`) with explicit warning noting exact cell `< 5`, global `Premium supermarket` `= 4`, and *"not independently statistically reliable"*. In Tier 4 (`TIER_4_SUPERMARKET_POOLED`, `lines 359-374`), omitted/`"mixed"` `area_type` routes `Premium supermarket` to `pooled_supermarket` (`N = 28`, `LOW_SAMPLE_COHORT_FALLBACK`).
  - **Tier 3 (`TIER_3_GLOBAL_SIZE`, `lines 376-391`):** Runs for `Micro`/`Small`/`Medium`/`Large supermarket` when `area_type` is `None`/`"mixed"` (or `area_n < 5`), guarding `size_n < 5` with `BenchmarkArtifactError`.

### 1.2 Independent Demand Metrics & Scoring (`build_cold_start_benchmark.py:85-157`, `cold_start_service.py:394-415, 725-787`)
Verified line by line:
- **Penetration (`build_cold_start_benchmark.py:114-119`):** `n_stock = len(stocking_oids)` vs `n_cohort = len(cohort_outlet_ids)`; `penetration = float(n_stock) / float(n_cohort)`.
- **Conditional Median Velocity (`lines 122-126`):** `stocking_daily_rates = [float(pair_total_qty.get((oid, pid), 0)) / 365.0 for oid in stocking_oids]` -> `conditional_vel = float(statistics.median(stocking_daily_rates))`. Includes `0.0` for stocked pairs with zero sales (`2 / 13,256` pairs).
- **Unconditional Mean Demand (`lines 128-140`):** `cohort_daily_rates = [(float(pair_total_qty.get((oid, pid), 0)) / 365.0) if pid in outlet_stock_map[oid] else 0.0 for oid in sorted_oids]` -> `sum(cohort_daily_rates) / float(n_cohort)`. Unstocked outlets explicitly contribute `0.0`. Self-check (`lines 137-140`) raises `ValueError` if positive sales produce `unconditional_demand <= 0.0`.
- **Scale Ratio Application (`cold_start_service.py:725-728`):** `cond_vel = float(stats["conditional_daily_velocity"]) * scale_ratio` and `uncond_demand = float(stats["unconditional_daily_demand_estimate"]) * scale_ratio` scale independently; neither is derived from `pen * cond_vel`.
- **Formula A (`lines 779-786`):** `0.45 * c["stocking_penetration"] + 0.30 * norm_vel + 0.20 * ess + 0.05 * shelf_safety` where `norm_vel = min(1.0, c["conditional_daily_velocity"] / p90_vel)`. Exact formula preserved.
- **Opening Quantity (`lines 405-415`):** `ceil(candidate["unconditional_daily_demand_estimate"] * eff_cov)` capped by `Q_CAP_BY_SIZE[business_size]` (`1` minimum). Essential `n_stock < 3` / `uncond_demand <= 0.0` fallback sets `1` (if `eff_cov == 1` or `cost_poisha >= 15000`) or `2` units; non-essentials excluded (`line 765`).

### 1.3 Integer-Poisha Budget & Two-Pass Allocation (`cold_start_service.py:231-247, 418-681`)
- `_validate_positive_budget` enforces `budget_confirmed == True` and `budget_poisha = int(round(float(budget_bdt) * 100)) > 0`. `BUDGET_SCOPE_NOTICE` (`lines 79-83`) explicitly separates product purchasing capital from total startup costs.
- Pass 1 covers `CORE_ESSENTIAL_CATEGORIES` breadth-first (`Stage 1A`) then remaining essentials (`Stage 1B`), strictly respecting `PASS_1_MAX_PER_SUBCATEGORY = 1`.
- Compression ladder (`lines 538-542`) steps through `(base_coverage_days, False)` -> `(3, False)` -> `(2, False)` -> `(1, False)` -> `(1, True)` (with `greedy_cheapest` category recovery in `lines 476-512`), selecting the first tier covering all `6` core categories or the highest-coverage partial tier.
- Pass 2 (`lines 650-660`) executes only when `not missing_core`, enforces `PASS_2_MAX_PER_SUBCATEGORY = 2`, and checks `spent + line_cost <= budget_poisha` in integer poisha (`assert spent <= budget_poisha` on `line 676`).

### 1.4 Strict Perishable Cap & Cold-Chain Gate (`cold_start_service.py:176-184, 730-757`)
- `compute_strict_perishable_cap(S)` returns `None` for `None` or `S <= 0`, and `(S - 1) // 2` otherwise (verified `<= 2` gives `0 < 1`, `3 -> 1 < 1.5`, `4 -> 1 < 2.0`, `5 -> 2 < 2.5`, `7 -> 3 < 3.5`, `20 -> 9 < 10`, `21 -> 10 < 10.5`, `30 -> 14 < 15`).
- `lines 736-757` exclude invalid/`<= 0` and `< 1` whole-day perishables (`7` `Tilapia fish` SKUs at `2d`), appending `ManualReviewItem` records to `manual_review_items`.
- `lines 730-733` exclude all `storage_type == "Chilled"` (`28` SKUs) when `has_refrigeration=False`.

### 1.5 Artifact Integrity & Read-Only DB Isolation
- Independently executed `shasum -a 256` matches **100%** of all 6 SHA-256 digests in `cold_start_benchmark_365d.manifest.json`:
  - `DataSets/outlets.csv`: `457644532e989b2fcd0b18fe6bbbfb096d38b360165f9005381ed48328f25715` (`200` stores `OUT001..OUT200`)
  - `DataSets/products.csv`: `72f46135e4ffb98925a5363e4ef7bf53509d982610388de64d99806d30325d7f` (`260` SKUs)
  - `DataSets/outlet_products.csv`: `89fec05834775339268fef3bc18b7dea05bff2923eb9095666980bb22d58f676` (`13,256` links)
  - `DataSets/sales.csv`: `26048644222487aecfc09e694af1cc2dc180b43611a78e9cbdc28ef371ebf35a` (`834,819` rows, `2025-11-16..2026-11-15`)
  - `backend/artifacts/cold_start_benchmark_365d.json`: `7e521b14d9cf1a473d2540a168fce793f9c95edcf2bf6ad1f2ffb221066882b3`
  - `backend/artifacts/cold_start_benchmark_365d.manifest.json`: `de02846ff9b6cf7a74f6c8da311d9a73a0300dac758d26e0bbd21a7921a0b9e8`
- `grep` over `build_cold_start_benchmark.py` and `cold_start_service.py` confirmed **zero** imports or calls to `sqlite3`, SQLAlchemy `Session`, `models.py`, `forecasting_service.py`, `inventory_service.py`, `OutletProduct`, `InventoryBatch`, or `Sale`.

---

## 2. Defects, Risks & Missing Tests Found

| ID | Severity | Location | Finding & Technical Impact | Recommended Fix |
|---|---|---|---|---|
| **F1** | **Medium** | `cold_start_service.py:255-286` (`load_benchmark_artifact`, `_ARTIFACT_CACHE`) | **Silent manifest bypass & incomplete cache key:** `if manifest_path is not None and manifest_path.is_file(): ... if expected_sha` silently skips SHA-256 verification if `manifest_path` is missing on disk or lacks `"artifact_file_sha256"`. Additionally, `_ARTIFACT_CACHE` keys solely on `artifact_path.resolve()`, ignoring `manifest_path`. | When `manifest_path is not None`, raise `BenchmarkArtifactError` if the manifest file is missing or lacks `artifact_file_sha256`; key `_ARTIFACT_CACHE` by `(artifact_path.resolve(), manifest_path.resolve() if manifest_path else None)`. |
| **F2** | **Medium** | `cold_start_service.py:437-460, 515-528` (`try_pass1`) | **Unreachable code / unfinished comments & aggressive premature drop in intermediate budgets:** Lines `452-458` contain leftover comments (`# Check if picking cheapest...`) and unreachable `if spent + line_cost > budget_poisha: continue` (already filtered on `line 447`). Also, in `for cov_step` when `force_unit=False`, Stage 1A never retries `greedy_cheapest` if score-first leaves `covered_core` incomplete — so borderline budgets (~৳800–৳1,000) can jump directly from `5d/3d/2d` score-first down to `(1, True)` unit mode instead of covering all `6` categories cleanly at `2d`/`1d` with cheaper staples. Furthermore, when `missing_core` is non-empty (`INCOMPLETE_ESSENTIAL_BASKET`), `Stage 1B` (`lines 515-528`) still buys secondary subcategories (e.g. `Sugar` while `Cooking oil` is missing). | Remove dead comments/branch on lines `452-458`; decide cleanly whether `Stage 1B` should skip when `missing_core` is non-empty, and optionally add a cheapest-essential retry inside `(coverage_days, False)` when score-first leaves `covered_core` incomplete. |
| **F3** | **Medium** | `backend/tests/test_cold_start_engine.py` | **Important missing unit/negative test coverage:** While the 13 existing tests genuinely fail if core math breaks (not trivial/mocked away), key edge cases have **no automated test**: (1) `build_cold_start_benchmark` rejection tests (out-of-window date like `2026-11-16` / `107d`, non-benchmark outlet `OUT201`, `quantity_sold <= 0`, unstocked sale pair, missing CSV); (2) Tier 2 numerical `scale_ratio` scaling + `[0.25, 4.0]` clamping + `area_cogs == 0` guard; (3) `has_refrigeration=True` positive test verifying `Chilled` items (e.g. `Broiler chicken` `3d -> 1d`) ARE recommended and capped safely on the real artifact; (4) invalid budget bounds (`0`, `-50`, `NaN`, `inf`, `0.004` BDT -> `< 1` poisha) and invalid `base_coverage_days` (`2`, `15`). | Add dedicated negative builder tests, Tier 2 numerical scaling/clamp tests, `has_refrigeration=True` chilled verification, and boundary validation tests in `test_cold_start_engine.py`. |
| **F4** | **Low** | `cold_start_service.py:700` (`generate_cold_start_recommendations`) | **Inconsistent validation exception & unchecked neighbourhood pairing:** `resolve_dhaka_zone("DHA-99")` raises plain `ValueError` instead of `ColdStartValidationError`, and `request.neighbourhood` is accepted without `validate_zone_neighbourhood` (safe for demand isolation since neither enters cohort math, but inconsistent if Step 2.2B relies on catching `ColdStartValidationError` for HTTP `422` and validating temporary location overrides). | Wrap `resolve_dhaka_zone` (and optionally `validate_zone_neighbourhood` when `zone_id` is set) `ValueError` into `ColdStartValidationError`. |
| **F5** | **Low** | `cold_start_service.py:541-545, 651-656, 780` | **Ladder gap above 5d, Pass 2 low-stock essentials, & `p90` zero-inclusion:** (a) Compression ladder `(3, 2, 1)` omits `5` when `base_coverage_days > 5` (e.g., `10d -> 3d`); (b) Pass 2 includes `n_stock in (1, 2)` fallback essentials (`PRD160`, `PRD200`), triggering fallback warnings even in well-populated cohorts; (c) `p90_vel` at `line 780` includes `0.0` velocities from `n_stock = 0` essential fallbacks. | Add `5` to the step-down tuple `(5, 3, 2, 1)` filtered `< base_coverage_days`; filter `p90_vel` to `COHORT_ESTIMATE` SKUs when non-empty; consider restricting Pass 2 to `n_stock >= 3`. |

---

## 3. Test Quality Assessment (`backend/tests/test_cold_start_engine.py`)

Evaluated every test method for real bug-catching power:
- **`test_deterministic_builder_with_skewed_cohort_and_unstocked_zeros` (`lines 207-296`):** **Strong.** Builds skewed quantities `[1, 1, 10]` across `3` stockists + `2` unstocked stores (`OUT004`, `OUT005`), asserting exact `median = 1.0`, `mean = 2.4`, `unconditional != penetration * conditional_median`, and byte-identical SHA-256 across 2 runs. Would immediately catch median/mean swap, missing unstocked zeroes, or non-deterministic serialization.
- **`test_formula_a_scoring_and_unconditional_opening_quantity` (`lines 422-468`):** **Strong.** Uses diverging velocities (`cond=10.0`, `uncond=0.4`) on `N1` so swapping metrics yields `qty = 50` instead of `2` (immediate failure), and checks exact 6-decimal Formula A score (`p90 = 6.5`).
- **`test_perishable_shelf_life_edge_cases` (`lines 500-559`):** **Strong.** Parametrizes all `12` cases (`None, -3, 0, 1, 2, 3, 4, 5, 7, 20, 21, 30`) through full `generate_cold_start_recommendations`, explicitly catching the `S = 2` / `S = 4` `floor(0.5*S)` bug (`assertLess(eff, 0.5 * shelf_life)`).
- **`test_cohort_tiers_min_size_and_premium_supermarket_pooling` (`lines 310-385`) & `test_dhaka_zone_is_purely_geographic` (`lines 387-417`):** **Good**, though Tier 2 numerical `scale_ratio` scaling/clamping lacks an explicit synthetic assertion (`F3`).
- **`test_budget_confirmation_integer_poisha_cap_and_compression` (`lines 616-679`), `test_subcategory_diversity_caps_pass1_and_pass2` (`lines 576-614`), `test_essential_fallback_vs_non_essential_exclusion` (`lines 470-498`), `test_invalid_product_costs_excluded_safely` (`lines 681-701`), `test_tampered_artifact_checksum_rejected` (`lines 298-308`), `test_provenance_seasonal_disabled_and_zero_db_mutation` (`lines 703-733`):** **Effective**, exercising real code paths (only `_make_mini_artifact` is used cleanly for boundary cases not present in `DataSets/`). Missing negative cases are cataloged under **F3**.

---

## 4. Recommended Pre-Step-2.2B Action List

1. Fix **F1** (`load_benchmark_artifact`: fail closed on missing/incomplete `manifest_path`; include `manifest_path` in cache key).
2. Clean up **F2** (remove dead comments/branch on `lines 452-458`; verify intended `Stage 1B` behavior when `missing_core` is non-empty).
3. Add **F3** unit tests (builder invalid-input rejections, Tier 2 `r_scale` clamping, `has_refrigeration=True` chilled verification, `budget_bdt <= 0` / `NaN` / out-of-range `base_coverage_days`).
4. Optionally address **F4** & **F5** alongside Step 2.2B schema/router wiring.

With F1–F3 addressed cleanly, Step 2.2A is completely solid for Step 2.2B API and catalog integration.
