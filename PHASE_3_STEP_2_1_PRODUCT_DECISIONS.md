# Haalkhata Phase 3 — Step 2.1: Product & Architecture Decisions Log

**Date:** 2026-12-26  
**Evidence Basis:** [PHASE_3_STEP_2_1_DATA_AUDIT.md](./PHASE_3_STEP_2_1_DATA_AUDIT.md) & [PHASE_3_STEP_2_1_RECOMMENDATION_METHODOLOGY.md](./PHASE_3_STEP_2_1_RECOMMENDATION_METHODOLOGY.md)  
**Scope:** Records mandatory audit-locked design invariants vs. open product-owner decisions required before Phase 3 Step 2.2 implementation.

---

## 1. Mandatory Decisions Locked by Empirical Audit Evidence

These constraints are **non-negotiable** for Step 2.2 implementation because violating them causes documented mathematical, geographic, or data-integrity failures:

| # | Decision | Status | Empirical Audit Evidence |
|---|---|---|---|
| **L1** | **Keep Dhaka `zone_id` (`DHA-01`–`DHA-08`) strictly geographic; never use it as a demand predictor.** | **LOCKED** | Only `56 / 200` benchmark `Dhaka` outlets map to `DHA-01`–`DHA-08`; `DHA-06` = `0`, `DHA-07` = `2`, `DHA-05` = `3`; `25 / 96` non-Dhaka rows have Dhaka neighbourhood names (`Mymensingh + Banani`). |
| **L2** | **Cohort matching uses `area_type × business_size` with `MIN_COHORT_OUTLETS = 5` and explicit `Premium supermarket` (`N = 4`) pooling + low-sample warning.** | **LOCKED** | `19 / 45` `area_type × business_size` cells have `< 5` outlets (`9` have `0`); `Premium supermarket` has only `4` outlets globally (`OUT012`, `OUT021`, `OUT047`, `OUT167`). Pooled `Supermarket` (`Large + Premium`, `N = 28`) shares `outlet_type = "Supermarket"` and ~৳322k–৳324k 7d COGS, while flagging low confidence (`< 5` in exact sub-segment). |
| **L3** | **Filter benchmark cohort queries strictly to `OUT001`–`OUT200` (`OUT[0-9][0-9][0-9]`).** | **LOCKED** | `bazarbondhu.db` contains `243` total outlets (`43` non-benchmark user/test rows with `area_type='mixed'`, including `OUT-DEMO-ADMIN` & `OUT-DEMO-OWNER` with `594` post-`2026-11-15` sales each). Naive `LIKE 'OUT%'` corrupts cohorts and dates. |
| **L4** | **Separate cohort count, stocking count, penetration, conditional velocity, and unconditional demand; always use calendar-day velocity.** | **LOCKED** | Stocked pairs sell on a median of only `72 / 365` days (`293` zero-sales days). Dividing by active sales days yields `5.493/day` vs. `0.9014/day` calendar-day velocity (`~6.1×` inflation). |
| **L5** | **Never silently mix 365-day CSV (`2025-11-16..2026-11-15`) and 107-day SQLite (`2026-08-01..2026-11-15`) windows.** | **LOCKED** | Windows cover different durations and festival exposure (`107d` excludes Ramadan/Eid/Pohela Boishakh). Every metric must come from one single declared source & window. |
| **L6** | **Enforce hard `has_refrigeration` gate + conservative perishable shelf-life cap (`<= 50%` of shelf life).** | **LOCKED** | Benchmark seeding assigned `269` `Chilled` SKUs to `has_refrigeration = False` stores. `28` `Chilled` SKUs must be excluded when `has_refrigeration = False`; perishables (`2–30+` days) capped at `min(base_days, max(1, floor(0.5 * shelf_life)))`. |
| **L7** | **Never use `inventory_batches.initial_quantity` as demand evidence.** | **LOCKED** | Synthetic quarterly/monthly batches left `2,299,169` expired units + `112,898` expired-yet-`In stock` units in `bazarbondhu.db`. |
| **L8** | **Isolate synthetic starter estimates from Phase 2 live demand fields (`OutletProduct.average_daily_demand = 0.0`, `0` fake `Sale` rows).** | **LOCKED** | `backend/services/forecasting_service.py:121, 420` feeds `OutletProduct.average_daily_demand` directly into Phase 2 `_statistical_forecast` & reorder calculations when `history_days == 0`, whereas `inventory_service.py:328` initializes real added products at `0.0`. |
| **L9** | **Enforce strict integer-poisha budget ceiling (`spent <= budget`), bad-cost exclusion, compression, and incomplete-essential warnings.** | **LOCKED** | Guaranteed zero over-budget drift; invalid/missing SKU costs (`<= 0` or `None`) skipped; insufficient budgets report `COMPRESSED_COVERAGE`, `INCOMPLETE_ESSENTIAL_BASKET` (with `essential_categories_missing`), or `BUDGET_BELOW_MINIMUM_SKU_COST`. |
| **L10** | **Separate assortment application (`OutletProduct` catalog only, `stock = 0`) from actual stock receipt (`InventoryBatch` only upon explicit shopkeeper receipt confirmation).** | **LOCKED** | Applying a starter recommendation list must **not** fabricate received stock. Opening `InventoryBatch` creation requires explicit shopkeeper confirmation (`confirm_stock_received = True`) that stock was physically purchased and received. |
| **L11** | **Keep seasonal uplift DISABLED in Step 2 MVP.** | **LOCKED** | `DataSets/methodology.md` states lunar dates/demand effects are unverified synthetic assumptions, and SQLite lacks Ramadan/Eid windows. Re-evaluate only if real pilot evidence justifies it. |

---

## 2. Open Product-Owner Decisions Required Before Step 2.2

The following **4 product/configuration choices** cannot be deduced from code/data alone and require Product-Owner confirmation before building `cold_start_service.py` and `OnboardingStarter.tsx`:

### Decision D1 — Default Base Coverage Window (`base_coverage_days`)
- **Options:**
  - **Option A (`7` days — Recommended):** Aligns closely with `outlets.csv` median restock cadence (`average_restock_frequency_days ≈ 8`), reducing trip frequency for a new owner.
  - **Option B (`5` days):** Reduces Day-1 upfront cash outlay per SKU (`~29%` smaller lots), fitting tighter `Micro` budgets without needing immediate compression.
- **Impact:** Changes default Pass 1 quantities and when tight-budget compression (`COMPRESSED_COVERAGE`) triggers. *(Easily configurable via `coverage_days` UI/API parameter afterward.)*

### Decision D2 — Authoritative Benchmark Window for Runtime Cohort Aggregation
- **Options:**
  - **Option A (`bazarbondhu.db` SQLite 107-day baseline `2026-08-01..2026-11-15`, `W = 107` — Recommended for MVP):** Zero runtime CSV file dependencies (`OUT001`–`OUT200` already in SQLite), naturally captures an uninflated non-Eid baseline (`median = 0.9065/day` vs `365d` `0.9014/day`), and keeps backend deployment self-contained.
  - **Option B (`DataSets/sales.csv` offline-precomputed 365-day JSON/table `2025-11-16..2026-11-15`, `W = 365`):** Covers all 12 calendar months (average across Ramadan/Eid + off-peak), avoiding autumn-only bias (`Durga Puja` included, Ramadan/Eid excluded), at the cost of maintaining a pre-aggregated static artifact derived from `DataSets/sales.csv`.
- **Constraint:** Whichever source is selected MUST be used exclusively (never combined).

### Decision D3 — Pass 1 Essential Subcategory Variant Strictness
- **Options:**
  - **Option A (`max_per_subcategory = 1` in Pass 1, `2` in Pass 2 — Recommended):** Ensures one canonical pack size per essential subcategory (e.g., 1 Farm egg SKU, 1 Soybean oil SKU) so Pass 1 covers all 6 staple categories quickly without variant duplication (`PRD092`/`PRD130`/`PRD168`).
  - **Option B (Allow `max_per_subcategory = 2` for selected liquids/grains in Pass 1):** Lets a shopkeeper open with both a small pouch (`500ml`/`1L` oil) and larger bottle (`5L` oil) inside Pass 1 before expanding into snacks/spices, at higher staple budget consumption.

### Decision D4 — Handling Omitted `initial_budget_bdt` at Cold-Start Recommendation Time
- **Options:**
  - **Option A (Require explicit budget input in `OnboardingStarter.tsx` prefilled with editable size-median placeholder — Recommended):** `backend/routers/auth.py` currently allows `initial_budget_bdt` to be `None` during registration. Prefilling an *editable* benchmark placeholder (`Micro`: `৳15,000`, `Small`: `৳40,000`, `Medium`: `৳65,000`, `Supermarket`: `৳250,000`) and requiring the user to confirm/adjust it before generating keeps budget awareness explicit.
  - **Option B (Allow `/cold-start-recommendations` to run automatically with size-median benchmark default when omitted):** Reduces one click if omitted, with banner disclosing the assumed budget. *(Never allowed on `/apply` without showing the exact total investment cost.)*

---

## 3. Unresolved Limitations & Working Assumptions (Summary)

1. **Synthetic Training/Cohort Origin:** `OUT001`–`OUT200` (`seed 20261116`) cannot measure true neighbourhood purchasing power in Dhaka (`DHA-01`–`DHA-08`).
2. **Retail Unit Costs vs. Wholesale Case/Sack MOQs:** Product unit prices (`৳3.00–৳739.60`) do not enforce real Dhaka wholesale pack MOQs (e.g., `50 kg` rice bags) or supplier credit terms; real wholesale price verification remains manual during shopkeeper review.
3. **Post-Launch Calibration Loop Needed:** Real pilot POS sales over the first `14–30` days (`bazarbondhu.db` live `sales`) will be required in Phase 4 to replace synthetic cohort priors with observed Dhaka zone & `area_type` telemetry.
4. **No Shelf-Space / Foot-Traffic Inputs:** Store scale relies strictly on self-selected `business_size` (`Micro`–`Premium supermarket`) and `has_refrigeration`.
