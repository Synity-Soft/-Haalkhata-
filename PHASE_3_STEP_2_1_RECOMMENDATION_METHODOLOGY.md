# Haalkhata Phase 3 — Step 2.1: Smart Shop Starter Recommendation Methodology Design

**Date:** 2026-12-26  
**Prerequisite Audit:** [PHASE_3_STEP_2_1_DATA_AUDIT.md](./PHASE_3_STEP_2_1_DATA_AUDIT.md)  
**Product Decisions Record:** [PHASE_3_STEP_2_1_PRODUCT_DECISIONS.md](./PHASE_3_STEP_2_1_PRODUCT_DECISIONS.md)  
**Scope:** Design-only specification for recommending initial grocery assortment, purchase quantities, and budget allocation to a **New Shopkeeper** with zero inventory and zero sales history. Zero application code, database schemas, or records were altered.

---

## 1. Non-Negotiable Design Principles & Evidence-Based Invariants

1. **Strict Synthetic Benchmark Provenance & Zero Contamination of Live Phase 2 Fields:**
   - All benchmark priors come exclusively from the **200 synthetic outlets (`OUT001`–`OUT200`, generated with seed `20261116`)**.
   - Queries against `bazarbondhu.db` MUST explicitly filter to `OUT001`–`OUT200` (e.g., `outlet_id GLOB 'OUT[0-9][0-9][0-9]'`) so non-benchmark demo/test outlets (`43` outlets with `area_type = 'mixed'`, including `OUT-DEMO-ADMIN` and `OUT-DEMO-OWNER`, which carry `594` post-`2026-11-15` Phase 2 test sales each) are **never** included in benchmark cohorts.
   - Every response and item MUST carry `"data_provenance": "synthetic_benchmark_cohort"`.
   - **Phase 2 Isolation Rule:** Starter recommendations MUST NEVER insert fake `sales` rows, MUST NOT auto-create `InventoryBatch` rows unless stock is confirmed received, and **MUST NOT write synthetic peer velocity estimates into `OutletProduct.average_daily_demand`** (which Phase 2 `backend/services/forecasting_service.py` reads as an operational demand fallback when `history_days == 0`). New starter `OutletProduct` links MUST initialize `average_daily_demand = 0.0` (matching `inventory_service.py:328`), keeping Phase 2 live forecasting (`0` until real sales arrive) strictly separated from cold-start peer estimates.
2. **Strict Geographic vs. Market Dimension Separation (`zone_id` Is Never a Demand Predictor):**
   - `zone_id` (`DHA-01`–`DHA-08`) and `neighbourhood` are stored and echoed solely as **geographic pilot context** (`location_context`).
   - Empirical audit evidence (`PHASE_3_STEP_2_1_DATA_AUDIT.md` Section 4) proved only `56 / 200` Dhaka-district benchmark outlets map to `DHA-01`–`DHA-08`, **`DHA-06` (Mohammadpur) has `0` Dhaka matches**, `DHA-07` has `2`, `DHA-05` has `3`, mapped zones collapse to `1–2` `area_type`s, and `25 / 96` non-Dhaka outlets carry Dhaka neighbourhood names. Therefore, `zone_id` and `neighbourhood` MUST NEVER filter cohorts, weight scores, or scale quantities.
3. **Calendar-Day Velocity Only (Never Active-Sales-Day Velocity):**
   - Across `DataSets/sales.csv` (365 days), stocked `(outlet, product)` pairs have sales on a median of only `72 / 365` days (`293` zero-sales days/year). Dividing by active sales days yields a median of `5.493 units/day`, inflating demand by **~6.1×** vs. true calendar-day velocity (`0.9014 units/day`). All starter velocity calculations MUST divide total sold quantity by the full calendar day count of the chosen window ($W_{\text{calendar}}$).
4. **Hard Cold-Chain & Conservative Shelf-Life Constraints:**
   - Benchmark seeding erroneously placed `269` `Chilled` SKU assignments inside `has_refrigeration = False` stores. The starter engine MUST hard-exclude all `storage_type == "Chilled"` (`28` catalog SKUs) whenever `has_refrigeration == False`, and cap perishable opening stock strictly below half of shelf life.
5. **Inventory Batches Are Excluded From Demand Signals:**
   - Benchmark `inventory_batches` contain `2,299,169` expired units plus `112,898` expired-yet-`In stock` units from synthetic bulk restocking (`initial_quantity` mean `135.3`). Batch stock quantities MUST NEVER be used as demand or opening-quantity evidence.
6. **Single-Window Integrity (Never Mix 365-Day CSV & 107-Day SQLite Windows):**
   - `DataSets/sales.csv` spans **365 calendar days (`2025-11-16`–`2026-11-15`)** (`834,819` rows), whereas SQLite `OUT001`–`OUT200` `sales` span **107 calendar days (`2026-08-01`–`2026-11-15`)** (`243,318` rows, post-monsoon/autumn baseline excluding Ramadan, Eid-ul-Fitr, Pohela Boishakh, and Eid-ul-Adha). Every metric MUST come from **one explicitly documented source and date window** — never blended or silently combined.
7. **Seasonal Uplift Disabled for MVP:**
   - Disabled unless independently justified by reliable real-world evidence (`DataSets/methodology.md` marks lunar calendar demand effects as provisional synthetic assumptions, and SQLite lacks major Eid/Ramadan windows).

---

## 2. Exact Source & Date-Window Provenance Specification

For MVP Step 2.2 runtime simplicity (zero live CSV file parsing), the **Authoritative Primary Source** is **`bazarbondhu.db` filtered strictly to benchmark outlets `OUT001`–`OUT200` (`outlet_id GLOB 'OUT[0-9][0-9][0-9]'`) and `sale_date BETWEEN '2026-08-01' AND '2026-11-15'` ($W_{\text{calendar}} = 107$ days)** — capturing a clean non-Eid baseline without seasonal over-inflation. *(Alternative: offline pre-aggregated 365-day `DataSets/sales.csv` artifact with $W_{\text{calendar}} = 365$, see Product Decisions; the two windows MUST NEVER be mixed.)*

| Metric / Field | Authoritative Source Table & Filter | Exact Date Window | Denominator / Formula |
|---|---|---|---|
| `cohort_outlet_count` ($N_{\text{cohort}}$) | `outlets` (`OUT001`–`OUT200` matching cohort tier) | Static profile snapshot (seed `20261116`) | Count of distinct `outlet_id` in resolved cohort |
| `product_stocking_outlet_count` ($N_{\text{stock}, p}$) | `outlet_products` joined to resolved cohort `outlets` | Static catalog snapshot (`is_active = True`) | Count of distinct cohort `outlet_id` stocking `product_id = p` |
| `stocking_penetration` ($\text{pen}_p$) | Derived from `outlet_products` + cohort `outlets` | Static catalog snapshot | $N_{\text{stock}, p} / N_{\text{cohort}} \in [0, 1]$ |
| `conditional_daily_velocity` ($\text{vel}^{\text{cond}}_p$) | `sales` (`OUT001`–`OUT200`) per stocking outlet $i \in S_p$ | `2026-08-01`..`2026-11-15` ($W_{\text{calendar}} = 107$ days) | $\text{median}_{i \in S_p}\!\big(\frac{\sum \text{quantity\_sold}_{i,p}}{107.0}\big) \times r_{\text{scale}}$ (`0` included for stocked pairs with 0 sales in window) |
| `unconditional_daily_demand_estimate` ($\text{dem}^{\text{uncond}}_p$) | `sales` (`OUT001`–`OUT200`) across **all** cohort outlets $i \in C$ | `2026-08-01`..`2026-11-15` ($W_{\text{calendar}} = 107$ days) | $\big(\frac{1}{N_{\text{cohort}}}\sum_{i \in C}\frac{\sum \text{quantity\_sold}_{i,p}}{107.0}\big) \times r_{\text{scale}}$ (includes unstocked outlets as `0` and all zero-sales days) |
| `active_sales_day_velocity` *(BANNED)* | `sales` divided by `COUNT(DISTINCT sale_date)` | **Prohibited** | **Never used** (`~6.1×` upward bias verified in audit) |
| `estimated_unit_cost_bdt` | `products.average_cost_price_poisha / 100.0` | Seed catalog baseline (`260` SKUs, `৳3.00–৳739.60`) | Validated `> 0`; never inferred from batches |
| `cohort_7d_cogs_anchor` (Tier 2 scale ratio) | `sales` (`quantity_sold * unit_selling_price_poisha` or catalog cost) across `OUT001`–`OUT200` | `2026-08-01`..`2026-11-15` (`107` days, normalized per 7d) | `median` weekly COGS by `business_size` / pooled `Supermarket` |
| `perishable_status` / `typical_shelf_life_days` / `storage_type` | `products` | Seed catalog baseline | Hard eligibility & shelf-life caps |

---

## 3. Cohort Matching, Hierarchical Fallback & `Premium supermarket` Handling

Across the `9` benchmark `area_type`s × `5` `business_size`s (`45` cells in `OUT001`–`OUT200`), **`9` cells have `0` outlets and `10` cells have `1–4` outlets** (`19/45` cells `< 5`). Crucially, **`Premium supermarket` has only `4` outlets globally** (`OUT012`, `OUT021`, `OUT047`, `OUT167`) — so it fails `MIN_COHORT_OUTLETS = 5` both per `area_type` (`0–2` outlets) and globally (`4 < 5`).

### 3.1 Four-Tier Cohort Resolution (`MIN_COHORT_OUTLETS = 5`)

| Tier | Filter & Trigger Condition | Cohort Size Check | Revenue Scale Ratio ($r_{\text{scale}}$) | Confidence & Provenance Label |
|---|---|---|---|---|
| **Tier 1 (`EXACT_PEER`)** | `area_type == target_area_type` AND `business_size == target_business_size` | Must satisfy **`N >= 5`** (`26/45` cells qualify) | `1.0` | `"STANDARD"` — `"Exact Peer Cohort (area_type × business_size)"` |
| **Tier 2 (`AREA_SCALED`)** | Tier 1 `N < 5`, and `area_type` is valid benchmark environment (`N = 10..35 >= 5`) | `area_cohort_N >= 5` AND scale anchor `N >= 5` (for `Premium supermarket`, scale anchor pools **`Large + Premium supermarket`, `N = 28`**) | $\text{clip}\!\left(\frac{\text{median\_7d\_cogs}(\text{size\_anchor})}{\text{median\_7d\_cogs}(\text{area\_cohort})},\ 0.25,\ 4.0\right)$ | `"SCALED_FALLBACK"` (or **`"LOW_SAMPLE_SIZE_POOLED"`** if `target_business_size == "Premium supermarket"`) |
| **Tier 3 (`GLOBAL_SIZE`)** | `area_type` missing/`"mixed"` (or invalid), `business_size` in `{Micro, Small, Medium, Large supermarket}` | Global `business_size_N >= 5` (`50`, `72`, `50`, `24`) | `1.0` | `"GLOBAL_SIZE_FALLBACK"` — `"Global Business-Size Baseline"` |
| **Tier 4 (`SUPERMARKET_POOLED`)** | `area_type` missing/`"mixed"` AND `business_size == "Premium supermarket"` (since global `Premium` has `N = 4 < 5`) | Pools `Large supermarket` + `Premium supermarket` (`N = 24 + 4 = 28 >= 5`) | `1.0` | **`"LOW_SAMPLE_COHORT_FALLBACK"`** — explicit disclaimer that `Premium supermarket` (`N=4`) is insufficient alone and pooled with `Large supermarket` (`N=28`) |

- **Strict Statistical Reliability Honesty Rule:** Whenever `exact_cell_outlet_count < 5` OR `target_business_size == "Premium supermarket"` (`global_N = 4 < 5`), the API and UI MUST explicitly display an advisory stating that the exact sub-segment cohort contains `< 5` synthetic outlets and is **not independently statistically reliable** (showing both `target_cell_outlet_count` and the fallback `cohort_outlet_count >= 5`).

---

## 4. Metric Separation, Candidate Signal Design & Scoring

### 4.1 Five Strictly Separated Demand & Coverage Quantities
1. **Cohort outlet count (`cohort_outlet_count`, $N_{\text{cohort}}$):** Total `OUT001`–`OUT200` stores in the resolved tier (`>= 5`).
2. **Product-stocking outlet count (`product_stocking_outlet_count`, $N_{\text{stock}, p}$):** Stores in that cohort carrying SKU $p$ in `outlet_products`.
3. **Stocking penetration (`stocking_penetration`, $\text{pen}_p$):** $N_{\text{stock}, p} / N_{\text{cohort}}$ (`0.0` to `1.0`). Measures assortment prevalence among peers.
4. **Conditional daily velocity (`conditional_daily_velocity`, $\text{vel}^{\text{cond}}_p$):** Median calendar-day sales per day **among stocking outlets** ($\text{median}_{i \in S_p}(\text{qty}_{i,p} / 107.0) \times r_{\text{scale}}$). Estimates expected daily sales *given the new shop decides to stock SKU $p$*.
5. **Unconditional daily demand estimate (`unconditional_daily_demand_estimate`, $\text{dem}^{\text{uncond}}_p$):** Cohort-wide calendar-day average across **all** $N_{\text{cohort}}$ outlets (assigning `0` to unstocked outlets and preserving all `0`-sales calendar days). Prevents misreading high-velocity niche SKUs (`N_stock = 1`) as universally high market demand.

### 4.2 Scoring Signals & Formula Selection
- **Eligibility & Hygiene Gates (Applied Before Scoring):**
  1. Block `storage_type == "Chilled"` when `has_refrigeration == False`.
  2. Exclude SKUs with missing or invalid cost (`average_cost_price_poisha is None or <= 0`) or missing `unit`.
  3. Exclude SKUs with `product_stocking_outlet_count < 2` (single-store noise) unless Tier 3/4 essential staple fallback needs them.
- **Recommended Scoring Formula (Weighted Additive Score):**
  $$\text{Score}(p) = 0.45 \cdot \text{pen}_p + 0.30 \cdot \text{norm\_vel}_p + 0.20 \cdot \text{ess}_p + 0.05 \cdot \text{shelf\_safety}_p$$
  where $\text{norm\_vel}_p = \min\!\big(1.0,\ \text{vel}^{\text{cond}}_p / \text{cohort\_p90\_vel}\big)$, $\text{ess}_p \in \{0, 1\}$ (`is_essential_item`), and $\text{shelf\_safety}_p = \min(1.0,\ \text{typical\_shelf\_life\_days}_p / 30.0)$.
- **Subcategory Diversity Constraint:** Enforce `max_per_subcategory = 1` in Pass 1 (essential staples) and `2` in Pass 2 so multiple pack sizes (e.g., `PRD092`, `PRD130`, `PRD168` Farm eggs) do not crowd out distinct staple categories (`Rice`, `Lentils`, `Oil`, `Salt/Sugar`, `Flour`, `Eggs`).

---

## 5. Starter Quantity Estimation (Calendar-Day + Shelf-Life Safety)

1. **Base Coverage Window (`base_coverage_days`):** Default **`7` days** (pending PO decision `7` vs `5` days; configurable `3`–`14` days).
2. **Conservative Shelf-Life Safety Cap (`effective_coverage_days`):**
   $$\text{effective\_coverage\_days}(p) = \begin{cases} \min\!\big(\text{base\_coverage\_days},\ \max(1,\ \lfloor 0.5 \cdot \text{shelf\_life}_p \rfloor)\big) & \text{if } \text{perishable\_status} = \text{"Perishable"} \\ \text{base\_coverage\_days} & \text{otherwise} \end{cases}$$
   *(If a perishable product has missing or `<= 0` `typical_shelf_life_days`, clamp safely to `1–2` days and emit a warning; e.g., a `2`-day item gets `max(1, floor(1.0)) = 1` day coverage, a `4`-day item gets `2` days.)*
3. **Quantity Formula (`recommended_initial_qty`):**
   - Uses **conditional calendar-day velocity** ($\text{vel}^{\text{cond}}_p$) scaled by effective coverage days — **never** active-sales-day velocity and **never** batch `initial_quantity`:
     $$\hat{D}_{\text{init}}(p) = \text{vel}^{\text{cond}}_p \cdot \text{effective\_coverage\_days}(p)$$
     $$Q_{\text{init}}(p) = \max\!\big(1,\ \min\big(Q_{\text{cap}}(\text{size}),\ \lceil \hat{D}_{\text{init}}(p) \rceil\big)\big)$$
   - **Insufficient Evidence Rule:** If `product_stocking_outlet_count < 3` or $\text{vel}^{\text{cond}}_p = 0$, never extrapolate high stock: omit non-essential SKUs, and cap any included `is_essential_item == True` fallback SKU to `1–2` units (`reason = "Minimal essential staple baseline — limited peer sales history"`).

---

## 6. Budget Allocation, Strict Cap Enforcement & Edge-Case Handling

### 6.1 Exact Integer Poisha Accounting (Budget Never Exceeded)
- All affordability checks MUST operate in integer **poisha** (`budget_poisha = int(round(initial_budget_bdt * 100))`), with line cost `qty * cost_poisha`. `sum(item.qty * item.cost_poisha) <= budget_poisha` is a **hard invariant** across Pass 1, Pass 2, and compressed passes.
- Invalid budgets (`budget_bdt is None` when required, or `<= 0`) are rejected cleanly (`422 Unprocessable Entity`); if a new shopkeeper omitted budget at registration (`initial_budget_poisha is None`), the API requires either an explicit `budget_bdt > 0` input or explicit acceptance of the UI prefilled size median before generating/applying.

### 6.2 Two-Pass Allocation Strategy
- **Core Staple Categories (`6` categories covering the `84` `is_essential_item` SKUs):** `Rice and grains`, `Lentils and pulses`, `Cooking oil`, `Flour and baking ingredients`, `Sugar and salt`, `Eggs`.
- **Pass 1 (Essential Staple Spine):** Select highest-scoring eligible `is_essential_item` SKUs with `max_per_subcategory = 1`, prioritizing **category breadth first** (best SKU in each of the 6 staple categories first, then additional staple subcategories up to Pass 1 ceiling) while preserving `spent_poisha + line_cost_poisha <= budget_poisha`.
- **Pass 2 (High-Turnover Expansion):** With `budget_poisha - spent_poisha`, add top-scoring eligible remaining SKUs (`Spices`, `Beverages`, `Snacks`, `Household cleaning`, `Toiletries`, etc., `max_per_subcategory = 2`, total SKUs capped by `size_max_skus`: e.g. `Micro <= 35`, `Small <= 50`, `Medium <= 75`, `Supermarket <= 120`) while `spent_poisha + line_cost_poisha <= budget_poisha`.

### 6.3 Explicit Handling of Insufficient Budgets, Bad Costs & Incomplete Essential Baskets
1. **Missing / Invalid Product Cost (`<= 0` or `None`):** Filtered out prior to ranking and tracked in diagnostics (`excluded_invalid_cost_count`). Currently `260 / 260` catalog SKUs have valid positive costs (`৳3.00–৳739.60`; essentials `৳10.00–৳430.00`), but runtime code MUST guard defensively.
2. **Tight Budget Coverage Compression:** If `budget_poisha` cannot fund at least 1 SKU from all 6 core staple categories at `base_coverage_days`, automatically re-run Pass 1 across stepped coverage horizons (`base -> 4d -> 3d -> 2d -> 1d`, then minimum `qty = 1` cheapest eligible essential SKU per category) until all 6 staple categories fit within `budget_poisha`.
3. **Incomplete Essential Basket Handling (`budget_adequacy` States):**
   - `"ADEQUATE"`: Full `base_coverage_days` Pass 1 essential spine fits within budget + room for Pass 2.
   - `"COMPRESSED_COVERAGE"`: All 6 core essential categories fit only after reducing `coverage_days_applied < base_coverage_days` (Pass 2 skipped or minimal).
   - `"INCOMPLETE_ESSENTIAL_BASKET"`: Even at `1` unit of the cheapest eligible SKU per staple category, budget cannot cover all 6 essential categories. Allocate greedily across affordable essential categories by highest utility-per-cost strictly inside `budget_poisha`, and populate **`essential_categories_covered`**, **`essential_categories_missing`**, and a prominent user warning explaining which staple categories were omitted due to budget.
   - `"BUDGET_BELOW_MINIMUM_SKU_COST"`: `budget_poisha` is lower than the cheapest eligible essential SKU (`e.g. < ৳10`). Return `items = []`, `estimated_total_investment_bdt = 0.0`, and explicit guidance on the minimum capital required.
4. **Supplier MOQs:** `DataSets/suppliers.csv` uses `"Fictional business contact"` and synthetic MOQs (`৳1,000–৳20,000`), so synthetic supplier MOQs are **not** enforced as blockers (`supplier_constraint_applied = false`).

---

## 7. Integration Architecture & Output Contract

### 7.1 Output Fields (`ColdStartRecommendationResponse`)
- **Profile & Provenance:** `outlet_id`, `location_context` (`{ country, city, zone_id, zone_name, neighbourhood }` — geographic only), `matching_profile` (`{ area_type, business_size, has_refrigeration, cohort_tier, target_cell_outlet_count, cohort_outlet_count, cohort_confidence, fallback_reason }`), `source_window` (`"bazarbondhu.db:OUT001-OUT200:2026-08-01..2026-11-15:107d"`), `data_provenance` (`"synthetic_benchmark_cohort"`), `seasonal_uplift_applied: false`.
- **Budget & Completeness:** `budget_summary` (`{ initial_budget_bdt, estimated_total_investment_bdt, remaining_budget_bdt, base_coverage_days, coverage_days_applied, budget_adequacy, essential_categories_covered, essential_categories_missing, excluded_invalid_cost_count }`).
- **Per-Item Contract (`StarterProductRecommendation`):** Includes `product_id`, `product_name`, `product_name_bn`, `category`, `subcategory`, `priority_tier`, `cohort_outlet_count`, `product_stocking_outlet_count`, `stocking_penetration_pct`, `conditional_daily_velocity`, `unconditional_daily_demand_estimate`, `suggested_coverage_days`, `recommended_initial_qty`, `unit`, `estimated_unit_cost_bdt`, `estimated_total_cost_bdt`, `storage_warning`, `explanation`, `data_provenance`.

### 7.2 Backend Separation & Receipt Rules (`cold_start_service.py` & `inventory_service.py`)
- **Read-only Recommendation Endpoint:** `POST /api/v1/outlets/{outlet_id}/cold-start-recommendations` (`Depends(verify_outlet_access)`). Computes and returns candidate starter basket in memory without writing `OutletProduct`, `InventoryBatch`, or `Sale` rows.
- **Explicit Apply Assortment Endpoint:** `POST /api/v1/outlets/{outlet_id}/starter-assortment/apply` (`Depends(verify_outlet_access)`):
  1. Registers selected `OutletProduct` rows with **`average_daily_demand = 0.0`** (NEVER writing synthetic peer demand into Phase 2 `OutletProduct.average_daily_demand`) and validated `purchase_cost_poisha > 0`.
  2. **Batch Creation Guard (`confirm_stock_received: bool = False`):** Default is `False` — **no `InventoryBatch` rows are created** (`stock = 0` until the shopkeeper logs actual purchases). Only when `confirm_stock_received == True` (requiring explicit user confirmation in the UI that stock has actually been purchased and physically received) are `InventoryBatch` records created for items with `received_qty > 0`.
  3. **Zero Fake Sales:** Never writes any row to `sales`. Marks `User.onboarding_completed = True`.

---

## 8. Evaluation Plan & Unresolved Limitations / Assumptions

### 8.1 Pre-Demo Validation Matrix
Verify via unit & API integration tests before UI sign-off:
1. Cohort isolation (`OUT001`–`OUT200` only; `OUT-DEMO-*` and `area_type='mixed'` user outlets excluded) and `zone_id` invariance (changing `DHA-01` to `DHA-06` leaves recommendations identical).
2. `Premium supermarket` (`global_N = 4 < 5`) triggers Tier 2/4 pooled supermarket scaling and explicit `"LOW_SAMPLE"` warning, never `"STANDARD"` reliability.
3. Calendar-day velocity matches `qty / 107.0` (`>= 10`× test check proving active-day denominator is not used).
4. Strict cold-chain block (`has_refrigeration=False` -> `0` `Chilled` items), batch exclusion, shelf-life cap (`2d` perishable -> `1d`), `OutletProduct.average_daily_demand == 0.0`, `0` fake `Sale` rows, and `confirm_stock_received=False` -> `0` `InventoryBatch` rows.
5. Integer-poisha budget invariant (`spent_poisha <= budget_poisha`) tested across `৳50`, `৳2,000`, `৳15,000`, and `৳40,000`, plus `<= 0` budget rejection and mocked `cost_poisha <= 0` exclusion.
6. Multi-tenant `403` isolation across outlets.

### 8.2 Unresolved Limitations & Explicit Assumptions
1. **100% Synthetic Baseline:** All benchmark cohort demand distributions come from a synthetic generator (`seed 20261116`), not verified Dhaka POS data. Real-world predictive accuracy is **unverified** until live Dhaka pilot transactions accumulate (`14+` days).
2. **Seasonal Blindness in SQLite 107-Day Window:** `2026-08-01`–`2026-11-15` excludes Ramadan, Eid-ul-Fitr, Eid-ul-Adha, and Pohela Boishakh; with seasonal uplift disabled in MVP, merchants onboarding immediately before major Eid weeks must adjust opening quantities manually.
3. **`Premium supermarket` Sample Scarcity:** Only `4` `Premium supermarket` stores exist in the entire synthetic corpus (`0–2` per `area_type`); recommendations for this tier rely on pooling with `Large supermarket` (`N = 28`).
4. **Wholesale Pack Sizes & Loose Bulk Purchasing:** Catalog costs and units (`kg`, `litre`, `packet`, `dozen`) represent unit-level wholesale costs, not Dhaka wholesale sack/carton MOQs (`50 kg` rice sack, `20L` oil drum) or supplier credit terms; real wholesale prices fluctuate weekly.
5. **Cold-Chain & Storage Space Unknown Beyond Boolean Refrigeration:** `has_refrigeration` captures chiller availability only, not shelf/floor square footage or ambient humidity constraints.
6. **Zero Dhaka Zone Differentiation Yet:** Real consumer differences between e.g. Old Dhaka (`DHA-05`) and Gulshan (`DHA-03`) are captured only insofar as the shopkeeper picks an accurate `area_type`; real zone-level differentiation requires Phase 4 post-launch pilot sales collection.
