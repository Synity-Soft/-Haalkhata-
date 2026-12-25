# Haalkhata Phase 3 — Step 2.2A: Audit Findings Remediation Report (F1–F5)

**Date:** 2026-12-26  
**Basis:** [PHASE_3_STEP_2_2A_INDEPENDENT_AUDIT_REPORT.md](./PHASE_3_STEP_2_2A_INDEPENDENT_AUDIT_REPORT.md) (`PASS WITH REQUIRED FIXES`)  
**Verification Companion:** [PHASE_3_STEP_2_2A_REMEDIATION_VERIFICATION_REPORT.md](./PHASE_3_STEP_2_2A_REMEDIATION_VERIFICATION_REPORT.md)  
**Scope:** Resolved findings **F1–F5** in `backend/services/cold_start_service.py` and `backend/tests/test_cold_start_engine.py` while keeping **D1–D4**, **L1–L11**, and **Formula A** unchanged. Zero API routes, frontend code, database schemas, or Phase 2 services were modified.

---

## 1. Exact Changed Files & Functions

1. **[backend/services/cold_start_service.py](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/backend/services/cold_start_service.py)**
   - `_ARTIFACT_CACHE` & `load_benchmark_artifact` (`F1`)
   - `_run_two_pass_allocation` (`F2`, `F5.A`, `F5.B`)
   - `generate_cold_start_recommendations` (`F4`, `F5.C`, combined chilled+perishable storage warning)
2. **[backend/tests/test_cold_start_engine.py](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/backend/tests/test_cold_start_engine.py)**
   - Expanded from `13` to `22` real unit/integration tests covering **F1–F5** (`_write_valid_mini_csv_dir`, `test_f1_*`, `test_f2_*`, `test_f3_*`, `test_f4_*`, `test_f5_*`) plus updated compression & budget assertions.
3. **Documentation Added:**
   - [PHASE_3_STEP_2_2A_REMEDIATION_REPORT.md](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/PHASE_3_STEP_2_2A_REMEDIATION_REPORT.md)
   - [PHASE_3_STEP_2_2A_REMEDIATION_VERIFICATION_REPORT.md](file:///Users/mdshahriarrahman/Documents/HaalKhata/-Haalkhata-/PHASE_3_STEP_2_2A_REMEDIATION_VERIFICATION_REPORT.md)

---

## 2. Finding-by-Finding Resolution Summary

### F1 — Artifact Manifest Integrity (`load_benchmark_artifact`)
- **Resolution:**
  - Verification now fails closed with `BenchmarkArtifactError` whenever a `manifest_path` is provided (including `DEFAULT_MANIFEST_PATH`) and any of the following occur: missing manifest file, invalid JSON or non-dict root, missing/non-hex/non-64-char `artifact_file_sha256`, or artifact SHA-256 mismatch. Verification is skipped only when `manifest_path=None` is passed explicitly.
  - `_ARTIFACT_CACHE` key changed from `Path` to `(resolved_artifact, resolved_manifest)` so a previously cached valid artifact never bypasses checks when another manifest is supplied.
- **Test Added:** `test_f1_missing_invalid_empty_manifest_and_cache_isolation`.

### F2 — Budget Allocator Cleanup & Essential Coverage (`_run_two_pass_allocation`)
- **Resolution:**
  - Removed leftover inline comments and unreachable `if spent + line_cost > budget_poisha: continue` inside `try_pass1`.
  - Generalized cheapest-essential category recovery in `try_pass1`: at **every** `(coverage_days, force_unit)` tier (`5d`, `3d`, `2d`, `1d`, `(1d, True)`), if score-first leaves `len(covered_core) < len(available_core_cats)`, the allocator retries cheapest-affordable SKUs across core categories at that same coverage tier before stepping down. On borderline budgets (`৳800–৳1,000`), all `6` core staple categories now fit cleanly at `5d` (`ADEQUATE`).
  - Gated **Stage 1B** (secondary essential subcategories such as `Sugar` after `Salt`) strictly behind `if len(covered_core) == len(available_core_cats):` (alongside excluding insufficient-peer fallbacks from Stage 1B) so secondary subcategories are never bought while any core staple category remains uncovered.
- **Tests Added/Updated:** `test_f2_borderline_800_1000_and_incomplete_essential_basket_no_stage1b_leak` and `test_budget_confirmation_integer_poisha_cap_and_compression`.

### F3 — Missing Negative & Behavioral Coverage
- **Resolution:** Added full non-mocked unit tests exercising:
  - Builder invalid-input rejections (`test_f3_builder_rejects_invalid_inputs`): missing CSV (`FileNotFoundError`), `OUT201` non-benchmark outlet, out-of-window `sale_date` (`2026-11-16`), zero and negative `quantity_sold` (`0`, `-2`), and unstocked pair sales.
  - Tier 2 scaling (`test_f3_tier2_scale_ratio_clamping_and_zero_cogs_guard`): exact `2.5` scaling of both velocities, `[0.25, 4.0]` clamping, and `area_cogs == 0.0 -> 1.0` guard.
  - Refrigeration positive path (`test_f3_refrigeration_true_recommends_safe_chilled_items_on_real_artifact`): verifies `Chilled` SKUs ARE recommended when `has_refrigeration=True` with `excluded_refrigeration_count == 0`, strict `< 0.5 * shelf_life` capping, and combined `"Chilled storage required"` + perishable warning text.
  - Invalid budgets & coverage bounds (`test_f3_invalid_budget_and_coverage_bounds`): rejects `0.0`, `-50.0`, `NaN`, `inf`, `0.004` BDT and `base_coverage_days` `2` / `15`.

### F4 — Location Validation Consistency (`generate_cold_start_recommendations`)
- **Resolution:** Imported `validate_zone_neighbourhood` and wrapped both `resolve_dhaka_zone(request.zone_id)` and `validate_zone_neighbourhood(resolved_zone_id, request.neighbourhood)` in `try ... except ValueError as exc: raise ColdStartValidationError(str(exc)) from exc`, preserving canonical Phase 3 Step 1 zone-area validation while maintaining strict `L1` geographic isolation.
- **Test Added:** `test_f4_invalid_zone_and_neighbourhood_raise_cold_start_validation_error` (`DHA-99`, missing neighbourhood, cross-zone `"Banani"` in `DHA-01`, unsupported `"Motijheel"` in `DHA-01`).

### F5 — Audited Design Review & Resolution
- **F5.A (Coverage Ladder > 5d):** Updated the ladder to `(5, 3, 2, 1)` filtered `< base_coverage_days` (preserving `5d -> 3d -> 2d -> 1d -> (1d, unit)` at default `5d`, while stepping `10d -> 5d -> 3d...` when configured `> 5d` within D1's `[3, 14]` range). Verified by `test_f5_coverage_ladder_steps_through_5d_from_10d`.
- **F5.B (Pass 2 & Stage 1B Fallback Essentials Exclusion):**
  - *Decision & Evidence:* `n_stock < 3` / `unconditional <= 0` essential SKUs (`INSUFFICIENT_PEER_DEMAND_FALLBACK`) exist strictly as a `Stage 1A` safety net when a core staple category lacks well-supported peers. Previously, letting `n_stock in (1, 2)` fallbacks enter `Pass 2` (`HIGH_TURNOVER_EXPANSION`) selected `PRD160` & `PRD200` in `Middle-income residential x Small` (`N=14`, `৳30,000`), triggering spurious fallback warnings despite `138` well-supported `COHORT_ESTIMATE` SKUs existing.
  - *Resolution:* Restricted **Stage 1B** and **Pass 2** to `demand_confidence == "COHORT_ESTIMATE"` (`n_stock >= 3` and `unconditional > 0`). Real cohort check confirmed `Middle-income residential x Small @ ৳30,000` now expands cleanly to `50` peer-validated SKUs with `0` fallback items/warnings, while Stage 1A preserves essential fallback protection (`test_essential_fallback_vs_non_essential_exclusion`).
- **F5.C (Formula A `p90` Input Population):**
  - *Decision & Evidence:* On `Middle-income residential x Small`, `p90` across all `180` items (including `42` fallback essentials with `0.0`s and noisy `n_stock < 3` extremes) shifted `p90_vel` from `1.553287` (`138` `COHORT_ESTIMATE` SKUs) to `1.717397`, whereas synthetic cohorts with many `0.0` essentials deflate `p90` downward.
  - *Resolution:* Kept Formula A unchanged and computed `p90_vel` over `COHORT_ESTIMATE` SKUs (falling back to all eligible SKUs only if zero `COHORT_ESTIMATE` SKUs exist). Verified by `test_f5_pass2_excludes_low_stock_fallbacks_and_p90_ignores_fallback_distortion`.

---

## 3. Unresolved Limitations

- Real-world Jakarta/Dhaka retail validation remains pending Phase 4 live POS history (`DataSets/` is 100% synthetic `seed 20261116`).
- Bulk wholesale sack/carton MOQs (`50 kg` sacks) and credit terms remain outside unit-level catalog pricing.
- HTTP endpoints (`/cold-start-recommendations`, `/starter-assortment/apply`) and `OnboardingStarter.tsx` UI remain deferred to Step 2.2B/2.2C as scoped.
