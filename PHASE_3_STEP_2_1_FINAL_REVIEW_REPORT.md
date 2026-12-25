# Haalkhata Phase 3 — Step 2.1: Final Methodology Review Report

**Date:** 2026-12-26  
**Milestone:** Phase 3 Step 2.1 — Smart Shop Starter Engine (Data Audit & Methodology Approval)  
**Documents Finalized:**
- [PHASE_3_STEP_2_1_DATA_AUDIT.md](./PHASE_3_STEP_2_1_DATA_AUDIT.md)
- [PHASE_3_STEP_2_1_RECOMMENDATION_METHODOLOGY.md](./PHASE_3_STEP_2_1_RECOMMENDATION_METHODOLOGY.md)
- [PHASE_3_STEP_2_1_PRODUCT_DECISIONS.md](./PHASE_3_STEP_2_1_PRODUCT_DECISIONS.md)
- [PHASE_3_STEP_2_1_RECONCILIATION_REPORT.md](./PHASE_3_STEP_2_1_RECONCILIATION_REPORT.md)

---

## 1. Approved Product Decisions (D1–D4)

1. **D1 — Default Coverage Window (`5` Days):** Starter quantities default to `base_coverage_days = 5` (configurable within `[3, 14]`), using compression steps `5d -> 3d -> 2d -> 1d` for tight budgets. Perishable items obey the strict integer cap `effective_coverage_days = min(base_coverage_days, floor((typical_shelf_life_days - 1) / 2))` (`< 0.5 * shelf_life` strictly); SKUs with `typical_shelf_life_days <= 2` (`< 1` safe whole day) or missing/invalid shelf life are excluded and surfaced in `manual_review_items`.
2. **D2 — Exclusive 365-Day Benchmark Window (`DataSets/sales.csv`):** Cohort velocities and 5-day COGS scale anchors use **exclusively** the 365-day synthetic dataset (`2025-11-16` to `2026-11-15`, `834,819` rows, $W_{\text{calendar}} = 365$) paired with `DataSets/outlets.csv`, `DataSets/outlet_products.csv`, and `DataSets/products.csv` via a **precomputed, reproducible benchmark artifact** (to be built in Step 2.2). Never mixed with the 107-day SQLite `sales` window (`2026-08-01`–`2026-11-15`).
3. **D3 — Product Variant Caps:** Pass 1 enforces **maximum `1` SKU per subcategory** across essential staples; Pass 2 enforces **maximum `2` cumulative SKUs per subcategory**.
4. **D4 — Missing Initial Product Purchasing Budget:** Explicit shopkeeper budget confirmation (`budget_confirmed: true` and `> 0`) is required before generating recommendations. Business-size 5-day COGS benchmarks (`Micro`: `৳11,000`, `Small`: `৳30,000`, `Medium`: `৳43,500`, `Large / Pooled Supermarket`: `৳230,000`) appear strictly as **editable suggestions**, never silently assumed or applied. Consistently communicated as **initial product purchasing budget**, not total business startup cost.

---

## 2. Audit-Locked Invariants (L1–L11)

- **L1:** Dhaka `zone_id` (`DHA-01`–`DHA-08`) is strictly geographic (`location_context` only), never a demand predictor (`56/200` Dhaka-mapped outlets; `DHA-06` = `0`).
- **L2:** Hierarchical `area_type × business_size` cohort matching requires `MIN_COHORT_OUTLETS = 5`; `Premium supermarket` (`global_N = 4 < 5`) transparently pools with `Large supermarket` (`Supermarket`, `N = 28`) and flags `"LOW_SAMPLE"` reliability warnings.
- **L3:** Benchmark statistics include only `OUT001`–`OUT200` (`DataSets/`), strictly excluding the `43` non-benchmark user/demo outlets in `bazarbondhu.db`.
- **L4:** Separates `cohort_outlet_count`, `product_stocking_outlet_count`, `stocking_penetration`, `peer_conditional_daily_velocity` *(used for scoring/comparison)*, and `expected_new_shop_daily_demand` (`unconditional_daily_demand_estimate`, *used for opening quantities, with conservative `1–2` unit fallback for essential SKUs lacking peer demand*); enforces calendar-day denominator (`365.0`), banning active-day division (`~6.1×` bias).
- **L5:** Strict single-window isolation — `365d` CSV only (`D2`), zero silent mixing with `107d` SQLite.
- **L6:** Hard cold-chain exclusion (`storage_type == "Chilled"` blocked when `has_refrigeration == False`, preventing `269` benchmark anomalies) + conservative perishable shelf-life cap.
- **L7:** `inventory_batches.initial_quantity` (`2.30M` expired synthetic units) excluded from demand estimation.
- **L8:** Phase 2 actual-demand fields isolated (`OutletProduct.average_daily_demand = 0.0`, `0` fake `Sale` rows) so `forecasting_service.py` never treats synthetic estimates as live sales history.
- **L9:** Exact integer-poisha budget ceiling (`sum(qty * cost_poisha) <= budget_poisha`), invalid-cost SKU exclusion (`<= 0`/`None`), and explicit underfunded/incomplete-basket states (`COMPRESSED_COVERAGE`, `INCOMPLETE_ESSENTIAL_BASKET`, `BUDGET_BELOW_MINIMUM_SKU_COST`).
- **L10:** Assortment application defaults to catalog-only (`OutletProduct`, `stock = 0`); `InventoryBatch` rows are created **only** after explicit shopkeeper purchase/receipt confirmation (`confirm_stock_received = True`).
- **L11:** Seasonal uplift remains disabled (`seasonal_uplift_applied = false`) in MVP.

---

## 3. Summary of Methodology Changes Made in This Final Review

1. Switched default coverage horizon (`base_coverage_days`) from `7` days to **`5` days** (`D1`) and aligned tight-budget compression ladder (`5d -> 3d -> 2d -> 1d`).
2. Replaced the 107-day SQLite runtime cohort baseline with the **exclusive 365-day `DataSets/sales.csv` precomputed artifact design** (`2025-11-16`–`2026-11-15`, $W_{\text{calendar}} = 365$, checksum manifest, `D2`), eliminating runtime CSV dependency while capturing full-year averages.
3. Updated editable business-size purchasing budget suggestions (`D4`) using verified 365-day CSV 5-day COGS medians (`Micro`: `৳10,850` -> `৳11,000`, `Small`: `৳30,242` -> `৳30,000`, `Medium`: `৳43,446` -> `৳43,500`, `Pooled Supermarket`: `৳230,431` -> `৳230,000`) and explicitly barred silent budget assumption (`budget_confirmed: true` required).
4. Added explicit **purchasing-budget scope disclosure** (`initial_product_budget_bdt` = merchandise purchase budget only, NOT total business startup cost).
5. Formalized all 11 invariants (`L1`–`L11`) and 4 approved decisions (`D1`–`D4`) across both [PHASE_3_STEP_2_1_RECOMMENDATION_METHODOLOGY.md](./PHASE_3_STEP_2_1_RECOMMENDATION_METHODOLOGY.md) and [PHASE_3_STEP_2_1_PRODUCT_DECISIONS.md](./PHASE_3_STEP_2_1_PRODUCT_DECISIONS.md).
6. Reconciled final mathematical consistency in [PHASE_3_STEP_2_1_RECONCILIATION_REPORT.md](./PHASE_3_STEP_2_1_RECONCILIATION_REPORT.md): opening quantities now use `unconditional_daily_demand_estimate` (`peer_conditional_daily_velocity` reserved for Formula A scoring), and perishable shelf-life capping enforces `floor((typical_shelf_life_days - 1) / 2)` (`strictly < 0.5 * shelf_life`, excluding & flagging `<= 2d` / invalid items for manual review).

---

## 4. Data Sources & Date Windows

| Role | Exact File / Source | Exact Window | Records | Status in MVP |
|---|---|---|---|---|
| **Primary Cold-Start Demand & COGS Source (`D2`)** | `DataSets/sales.csv`, `DataSets/outlets.csv`, `DataSets/outlet_products.csv`, `DataSets/products.csv` | `2025-11-16`..`2026-11-15` (`365` calendar days) | `834,819` sales rows; `200` stores (`OUT001`–`OUT200`); `13,256` store-SKUs; `260` products | **Approved exclusive cohort source** (precomputed JSON artifact to be built in Step 2.2) |
| **Live Operational DB (Excluded from Cohort Priors)** | `bazarbondhu.db` (`sales`, `outlets`, `inventory_batches`) | Benchmark slice `2026-08-01`..`2026-11-15` (`107d`) + demo sales `..2026-12-24` | `243,318` benchmark sales + `1,188` demo sales; `81,288` batches | **Isolated (`L3`, `L5`, `L7`, `L8`)** — never mixed into cold-start cohort metrics; live Phase 2 destination for confirmed catalog/receipts |
| **Excluded Synthetic Supplier & Calendar Files** | `DataSets/suppliers.csv`, `DataSets/calendar_events.csv` | Static / 2025–2026 provisional | `120` suppliers; `10` events | **Excluded (`L11` & unverified MOQs)** |

---

## 5. Remaining Limitations & Assumptions

1. Benchmark cohort data (`seed 20261116`) is 100% synthetic; real-world Dhaka store performance is unverified until Phase 4 pilot POS history (`14+` days) is collected.
2. `Premium supermarket` (`N = 4`) lacks independent statistical power and relies on pooling with `Large supermarket` (`N = 28`) plus explicit UI/API warnings.
3. Active festival/seasonal uplift remains disabled (`L11`) even though the 365-day baseline blends annual seasonality.
4. Product costs reflect unit-level catalog prices (`৳3.00–৳739.60`), omitting real Dhaka wholesale sack/carton MOQs, vendor credit terms, and intra-month price fluctuations.
5. Recommendations budget **initial product purchase only**, excluding rent, deposits, shelving, cooling hardware, licensing, and working reserves.
6. The precomputed 365-day artifact itself has **not** been generated yet (deferred strictly to Step 2.2).

---

## 6. Confirmation of Zero Code, Schema, Data, or Artifact Modifications

Verified at completion of Step 2.1:
- **Zero** changes to `backend/`, `frontend/`, `ml/`, or `mcp_server/` application source code.
- **Zero** changes to API routes, contracts, schemas, or SQLAlchemy models.
- **Zero** modifications to `bazarbondhu.db` schema or rows.
- **Zero** changes to Phase 2 forecasting (`forecasting_service.py`), FEFO sales deduction (`sales_service.py`), or inventory logic (`inventory_service.py`).
- **Zero** runtime benchmark artifacts generated or modified in Step 2.1.

---

## 7. Step 2.1 Approval Status

**STATUS: READY FOR STEP 2.2 IMPLEMENTATION APPROVAL.**  
All empirical audits (`PHASE_3_STEP_2_1_DATA_AUDIT.md`), invariants (`L1`–`L11`), and Product Owner decisions (`D1`–`D4`) are reconciled and documented. Implementation will begin in Step 2.2 only after Product Owner review confirms approval of this final specification.
