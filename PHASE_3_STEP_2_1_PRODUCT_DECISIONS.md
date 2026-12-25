# Haalkhata Phase 3 — Step 2.1: Product & Architecture Decisions Log (Approved Baseline)

**Date:** 2026-12-26  
**Status:** **ALL PRODUCT DECISIONS APPROVED (D1–D4) & AUDIT INVARIANTS LOCKED (L1–L11)**  
**Evidence Basis:** [PHASE_3_STEP_2_1_DATA_AUDIT.md](./PHASE_3_STEP_2_1_DATA_AUDIT.md)  
**Methodology Spec:** [PHASE_3_STEP_2_1_RECOMMENDATION_METHODOLOGY.md](./PHASE_3_STEP_2_1_RECOMMENDATION_METHODOLOGY.md)  
**Review Summary:** [PHASE_3_STEP_2_1_FINAL_REVIEW_REPORT.md](./PHASE_3_STEP_2_1_FINAL_REVIEW_REPORT.md)

---

## 1. Mandatory Audit-Locked Invariants (L1–L11)

| # | Invariant | Status | Empirical Evidence |
|---|---|---|---|
| **L1** | **Keep Dhaka `zone_id` (`DHA-01`–`DHA-08`) strictly geographic; never use as a demand predictor.** | **LOCKED** | Only `56 / 200` Dhaka benchmark outlets map to `DHA-01`–`DHA-08`; `DHA-06` = `0`, `DHA-07` = `2`, `DHA-05` = `3`; `25 / 96` non-Dhaka rows carry Dhaka neighbourhood names. |
| **L2** | **Use `area_type × business_size` fallback (`MIN_COHORT_OUTLETS = 5`) and transparently handle `Premium supermarket` (`N = 4`).** | **LOCKED** | `19 / 45` cells have `< 5` outlets (`9` have `0`); `Premium supermarket` has `4` outlets globally (`OUT012`, `OUT021`, `OUT047`, `OUT167`). Pool `Supermarket` (`Large + Premium`, `N = 28`) and flag low sample reliability (`N < 5` in exact sub-segment). |
| **L3** | **Restrict benchmark cohorts strictly to `OUT001`–`OUT200`.** | **LOCKED** | `bazarbondhu.db` holds `43` non-benchmark user/demo outlets (`OUT-DEMO-ADMIN`, `OUT-DEMO-OWNER`, `area_type='mixed'`). Only `DataSets/` `OUT001`–`OUT200` rows may enter cohort stats. |
| **L4** | **Separate cohort size, stocking store count, penetration, conditional velocity, and unconditional demand; use calendar-day velocity only.** | **LOCKED** | Stocked pairs sell on a median of `72 / 365` days (`293` zero-sales days). Active-day rate (`5.493/day`) inflates calendar velocity (`0.9014/day`) by **~6.1×**. |
| **L5** | **Never silently combine the 365-day CSV (`2025-11-16..2026-11-15`) and 107-day SQLite (`2026-08-01..2026-11-15`) windows.** | **LOCKED** | Distinct date spans and seasonal exposure; **D2** locks exclusively the 365-day CSV window. |
| **L6** | **Enforce hard `has_refrigeration` gate (`Chilled` blocked when `False`) and strict `< 50%` perishable shelf-life cap.** | **LOCKED** | Benchmark seeding placed `269` `Chilled` SKUs in `has_refrigeration = False` stores. Cap perishables at `min(base_days, floor((typical_shelf_life_days - 1) / 2))` so effective coverage stays strictly `< 0.5 * shelf_life`; exclude & flag for manual review when `<= 2` days or missing/invalid shelf life. |
| **L7** | **Never use synthetic `inventory_batches.initial_quantity` as demand evidence.** | **LOCKED** | `inventory_batches` holds `2,299,169` expired units + `112,898` expired-yet-`In stock` units from synthetic bulk orders. |
| **L8** | **Never populate Phase 2 actual-demand fields with synthetic peer estimates.** | **LOCKED** | `forecasting_service.py:121, 420` reads `OutletProduct.average_daily_demand` as operational baseline when `history_days == 0`. Starter `OutletProduct` links MUST initialize `average_daily_demand = 0.0` (`0` fake `Sale` rows). |
| **L9** | **Enforce integer-poisha budget ceiling (`spent <= budget`), bad-cost exclusion, compression diagnostics, and purchasing-budget scope clarity.** | **LOCKED** | Zero float drift; SKUs with `cost <= 0`/`None` excluded; emit `COMPRESSED_COVERAGE` / `INCOMPLETE_ESSENTIAL_BASKET` / `BUDGET_BELOW_MINIMUM_SKU_COST`; explicitly clarify **product purchasing budget only != total business startup cost**. |
| **L10** | **Separate catalog assortment application (`stock = 0`) from actual stock receipt (`InventoryBatch`).** | **LOCKED** | Default application creates `OutletProduct` catalog entries only (`confirm_stock_received = False`). `InventoryBatch` creation requires explicit shopkeeper confirmation of physical purchase & receipt. |
| **L11** | **Keep seasonal uplift disabled for Step 2 MVP.** | **LOCKED** | `DataSets/methodology.md` classifies lunar festival demand multipliers as provisional synthetic assumptions without empirical retail backing. |

---

## 2. Officially Approved Product Decisions (D1–D4)

| Decision ID | Topic | Approved Choice | Exact Step 2.2 Specification & Constraints |
|---|---|---|---|
| **D1** | **Default Coverage Window (`base_coverage_days`)** | **5 days** | Default starter horizon is **`5` days** (configurable within approved safe range **`3`–`14` days**). Compression ladder uses **`5d -> 3d -> 2d -> 1d`**. Perishables obey stricter `min(base_coverage_days, floor((typical_shelf_life_days - 1) / 2))` limits (`strictly < 0.5 * shelf_life`); SKUs with `< 1` safe whole day (`<= 2` days) or missing/invalid shelf life are excluded and flagged for manual review. |
| **D2** | **Benchmark Source & Date Window** | **Exclusive 365-day `DataSets/sales.csv` (`2025-11-16` to `2026-11-15`)** | Use exclusively `DataSets/sales.csv` (`834,819` rows, $W_{\text{calendar}} = 365$) paired with `outlets.csv`, `outlet_products.csv`, and `products.csv`. Step 2.2 will generate and load a **precomputed, reproducible benchmark artifact** (with checksum manifest). **Never silently mix with the 107-day SQLite sales window (`2026-08-01`–`2026-11-15`).** |
| **D3** | **Product Variant Deduplication Rules** | **Pass 1: max `1` SKU / subcategory; Pass 2: max `2` SKUs / subcategory** | Pass 1 enforces `max_per_subcategory = 1` so staple pack variants (`PRD092`/`PRD130`/`PRD168` Farm eggs) do not crowd out distinct core staples. Pass 2 enforces `max_per_subcategory = 2` cumulative SKUs across the entire recommended basket. |
| **D4** | **Missing Initial Product Purchasing Budget** | **Explicit shopkeeper confirmation required; editable size-based suggestions only** | Never silently assume or apply a budget. If `initial_budget_bdt` was omitted at registration, UI displays editable 5-day COGS suggestions derived from `DataSets/sales.csv` (`Micro`: **৳11,000**, `Small`: **৳30,000**, `Medium`: **৳43,500**, `Large / Pooled Supermarket`: **৳230,000**) and requires explicit confirmation (`budget_confirmed: true`, `> 0`) before generating recommendations. Clearly label as **initial product purchasing budget**, not total business startup cost. |

---

## 3. Remaining Limitations & Working Assumptions

1. **100% Synthetic Benchmark Origin:** `DataSets/` (`seed 20261116`) does not measure real Dhaka neighbourhood purchasing behaviour; live calibration awaits Phase 4 pilot POS collection (`14+` days).
2. **Annualized Demand Without Active Seasonal Multipliers:** The 365-day CSV includes all calendar months in baseline velocity averages (`0.9014/day` median), while runtime seasonal/festival uplift remains disabled (`L11`).
3. **`Premium supermarket` Low Sample Size (`N = 4`):** Exact cohort reliability is unsupported; recommendations rely on pooled `Supermarket` (`N = 28`) with explicit low-sample notices.
4. **Unit-Level Wholesale Costs vs. Bulk Pack MOQs:** `average_cost_price_poisha` excludes wholesale carton/sack MOQs (`50 kg` sacks), supplier credit (`DataSets/suppliers.csv` MOQs ignored), and weekly wholesale price changes.
5. **Product Purchasing Scope Only:** Recommendations model Day-1 merchandise outlay only, excluding rent, advance deposits, racks, cold-storage hardware, trade licenses, and cash reserves.
