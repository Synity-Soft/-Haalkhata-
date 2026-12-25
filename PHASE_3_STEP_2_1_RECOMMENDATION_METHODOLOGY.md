# Haalkhata Phase 3 — Step 2.1: Smart Shop Starter Recommendation Methodology Design (Final Approved Baseline)

**Date:** 2026-12-26  
**Prerequisite Audit:** [PHASE_3_STEP_2_1_DATA_AUDIT.md](./PHASE_3_STEP_2_1_DATA_AUDIT.md)  
**Product Decisions Record:** [PHASE_3_STEP_2_1_PRODUCT_DECISIONS.md](./PHASE_3_STEP_2_1_PRODUCT_DECISIONS.md)  
**Final Review Report:** [PHASE_3_STEP_2_1_FINAL_REVIEW_REPORT.md](./PHASE_3_STEP_2_1_FINAL_REVIEW_REPORT.md)  
**Scope:** Approved design specification for recommending initial grocery assortment, purchase quantities, and product purchasing budget allocation to a **New Shopkeeper** with zero inventory and zero sales history. Zero application code, database schemas, database records, or runtime artifacts were modified or generated.

---

## 1. Non-Negotiable Design Principles & Audit-Locked Invariants (L1–L11)

1. **L1 — Dhaka `zone_id` Strictly Geographic:** `zone_id` (`DHA-01`–`DHA-08`) and `neighbourhood` serve exclusively as `location_context` metadata. Because only `56 / 200` Dhaka benchmark outlets map to `DHA-01`–`DHA-08`, `DHA-06` = `0`, `DHA-07` = `2`, `DHA-05` = `3`, mapped zones collapse to `1–2` `area_type`s, and `25 / 96` non-Dhaka rows carry Dhaka neighbourhood names, `zone_id` MUST NEVER filter cohorts, weight scores, or scale quantities.
2. **L2 — Hierarchical `area_type × business_size` Fallback (`MIN_COHORT_OUTLETS = 5`) & Explicit `Premium supermarket` Handling:** `19 / 45` cohort cells have `< 5` outlets (`9` have `0`) and `Premium supermarket` has only **`4` outlets globally** (`OUT012`, `OUT021`, `OUT047`, `OUT167`). Insufficient exact cohorts (`N < 5`) MUST NEVER be presented as independently statistically reliable.
3. **L3 — Strict Benchmark Store Isolation (`OUT001`–`OUT200`):** Cohort metrics derive solely from the `200` synthetic benchmark stores (`OUT001`–`OUT200`, seed `20261116`), strictly isolated from the `43` non-benchmark user/demo outlets in `bazarbondhu.db` (`OUT-DEMO-ADMIN`, `OUT-DEMO-OWNER`, `area_type='mixed'`).
4. **L4 — Strict Metric Separation & Calendar-Day Velocity Only:** Keep `cohort_outlet_count`, `product_stocking_outlet_count`, `stocking_penetration`, `conditional_daily_velocity`, and `unconditional_daily_demand_estimate` separate. Always divide by calendar days ($W_{\text{calendar}} = 365$), NEVER by active sales days (median `72 / 365` days; active-day rate inflates median velocity `5.493` vs. `0.9014/day` by **~6.1×**).
5. **L5 — Exclusive 365-Day Benchmark Window (`D2` Approved):** Cohort statistics come **exclusively** from `DataSets/sales.csv` (`2025-11-16`–`2026-11-15`, `834,819` rows, $W_{\text{calendar}} = 365$) paired with its companion CSV tables (`DataSets/outlets.csv`, `DataSets/outlet_products.csv`, `DataSets/products.csv`) via a **precomputed, reproducible benchmark artifact**. Never silently combine this 365-day window with the 107-day SQLite `sales` window (`2026-08-01`–`2026-11-15`).
6. **L6 — Hard Cold-Chain Gate & Strict Half-Shelf-Life Cap:** Exclude all `storage_type == "Chilled"` (`28` catalog SKUs) whenever `has_refrigeration == False` (overriding `269` erroneous benchmark links). Cap perishable coverage **strictly below half of shelf life** (`effective_coverage_days < 0.5 * typical_shelf_life_days`), excluding products with missing/invalid shelf life or `< 1` safe whole day (`<= 2` days) and flagging them in `manual_review_items`.
7. **L7 — Batch Quantities Excluded From Demand:** `inventory_batches` contain `2,299,169` expired synthetic units plus `112,898` expired-yet-`In stock` units and MUST NEVER inform starter demand or quantities.
8. **L8 — Zero Contamination of Phase 2 Actual-Demand Fields:** Starter assortment application MUST NEVER create fake `Sale` rows and MUST initialize `OutletProduct.average_daily_demand = 0.0` (matching `inventory_service.py:328`) so Phase 2 `forecasting_service.py` never treats synthetic peer baselines as live outlet sales history.
9. **L9 — Integer-Poisha Budget Cap & Edge-Case Safety:** All budget math runs in integer poisha (`spent_poisha <= budget_poisha`). Invalid/missing product costs (`<= 0` or `None`) are excluded, missing budgets require explicit confirmation (`D4`), and tight budgets emit explicit adequacy/omission diagnostics. Moreover, the **initial product purchasing budget** is strictly communicated as initial grocery stock capital — **not total business startup cost** (which excludes rent, advance deposits, shelving, refrigerators, licensing, and reserve cash).
10. **L10 — Stock Receipt Separated From Catalog Application:** Default assortment application (`confirm_stock_received = False`) creates `OutletProduct` catalog entries only (`stock = 0`). `InventoryBatch` rows are created ONLY when the shopkeeper explicitly confirms stock was actually purchased and physically received (`confirm_stock_received = True`).
11. **L11 — Seasonal Uplift Disabled for MVP:** Seasonal/festival demand multipliers remain disabled (`seasonal_uplift_applied = false`) because `DataSets/methodology.md` classifies lunar effects as provisional synthetic assumptions without real-world retail validation.

---

## 2. Exact Source & Date-Window Provenance (`DataSets/` 365-Day Artifact Specification)

Per approved decision **D2**, the runtime recommendation service will consume a **precomputed, reproducible JSON artifact** (to be built in Step 2.2 from read-only CSV inputs — **not generated during Step 2.1**) backed exclusively by the 365-day synthetic benchmark window:

- **Cohort Store Universe:** `DataSets/outlets.csv` (`200` stores, `OUT001`–`OUT200`)
- **Stocked Assortment Snapshot:** `DataSets/outlet_products.csv` (`13,256` store-SKU links)
- **Catalog Attributes & Costs:** `DataSets/products.csv` (`260` SKUs, cross-validated against SQLite `products` catalog IDs)
- **Sales History Window:** `DataSets/sales.csv` (`2025-11-16` through `2026-11-15`, `834,819` rows, $W_{\text{calendar}} = 365.0$)

| Metric / Field | Exact Source Files | Exact Date Window | Formula / Definition |
|---|---|---|---|
| `cohort_outlet_count` ($N_{\text{cohort}}$) | `DataSets/outlets.csv` | Static profile (`seed 20261116`) | Count of `OUT001`–`OUT200` in resolved tier |
| `product_stocking_outlet_count` ($N_{\text{stock}, p}$) | `DataSets/outlet_products.csv` + resolved `outlets.csv` | Static assortment snapshot | Count of cohort outlets stocking `product_id = p` |
| `stocking_penetration` ($\text{pen}_p$) | Derived (`outlet_products.csv` / `outlets.csv`) | Static assortment snapshot | $N_{\text{stock}, p} / N_{\text{cohort}} \in [0, 1]$ |
| `conditional_daily_velocity` ($\text{vel}^{\text{cond}}_p$) | `DataSets/sales.csv` joined to stocking pairs $i \in S_p$ | `2025-11-16`..`2026-11-15` ($W_{\text{calendar}} = 365$) | $\text{median}_{i \in S_p}\!\big(\frac{\sum \text{quantity\_sold}_{i,p}}{365.0}\big) \times r_{\text{scale}}$ (`0` included if stocked pair had `0` sales across the 365 days; `2 / 13,256` pairs had `0`) |
| `unconditional_daily_demand_estimate` ($\text{dem}^{\text{uncond}}_p$) | `DataSets/sales.csv` across **all** cohort outlets $i \in C$ | `2025-11-16`..`2026-11-15` ($W_{\text{calendar}} = 365$) | $\big(\frac{1}{N_{\text{cohort}}}\sum_{i \in C}\frac{\sum \text{quantity\_sold}_{i,p}}{365.0}\big) \times r_{\text{scale}}$ — independent **arithmetic mean** across all $N_{\text{cohort}}$ outlets, assigning `0.0` to unstocked outlets ($i \in C \setminus S_p$) and keeping all zero-sales days in `365.0` (not `pen_p × conditional_daily_velocity`) |
| `active_sales_day_velocity` *(BANNED)* | `DataSets/sales.csv` / `COUNT(DISTINCT sale_date)` | **Prohibited** | **Never used** (`~6.1×` inflation) |
| `estimated_unit_cost_bdt` / `cost_poisha` | `products.average_cost_price_poisha` (matches `products.csv` `average_cost_price_bdt`, `৳3.00–৳739.60`) | Seed catalog baseline | Integer poisha `> 0`; invalid/missing excluded |
| `cohort_5d_cogs_anchor` (Tier 2 scale & `D4` suggestions) | `DataSets/sales.csv` × `outlet_products.csv` (`purchase_cost_bdt`, fallback `products.csv`) | `2025-11-16`..`2026-11-15` (`365d` normalized to `5` days: `total_cogs / 365.0 * 5.0`) | Median 5-day COGS: `Micro` **৳10,849.75**, `Small` **৳30,241.73**, `Medium` **৳43,445.62**, `Large` **৳229,241.44**, `Premium` **৳237,963.50** (`N=4`), pooled `Supermarket` **৳230,430.92** (`N=28`) |

> **Artifact Reproducibility Requirements (for Step 2.2):** The precomputed JSON artifact must store `schema_version`, `source_files`, `sales_window_start: "2025-11-16"`, `sales_window_end: "2026-11-15"`, `calendar_days: 365`, `source_sha256_manifest` (of the input CSVs), and `window_isolation_policy: "exclusive_365d_csv_no_sqlite_mix"`. Never read SQLite `sales` rows into this artifact.

---

## 3. Cohort Matching, Hierarchical Fallback & `Premium supermarket` Handling

### 3.1 Four-Tier Cohort Resolution (`MIN_COHORT_OUTLETS = 5`)

| Tier | Filter & Trigger Condition | Sample Threshold Guard | Revenue Scale Ratio ($r_{\text{scale}}$) | Confidence & Provenance Flag |
|---|---|---|---|---|
| **Tier 1 (`EXACT_PEER`)** | `area_type == target_area_type` AND `business_size == target_business_size` | Must satisfy **`N >= 5`** (`26/45` cells qualify) | `1.0` | `"STANDARD"` — `"Exact Peer Cohort (area_type × business_size)"` |
| **Tier 2 (`AREA_SCALED`)** | Tier 1 `N < 5`, and `area_type` is valid (`N = 10..35 >= 5`) | `area_cohort_N >= 5` AND scale anchor `N >= 5` (**`Premium supermarket` pools `Large + Premium supermarket`, `N = 28`**) | $\text{clip}\!\left(\frac{\text{median\_5d\_cogs}(\text{size\_anchor})}{\text{median\_5d\_cogs}(\text{area\_cohort})},\ 0.25,\ 4.0\right)$ | `"SCALED_FALLBACK"` (or **`"LOW_SAMPLE_POOLED_SCALE"`** when `business_size == "Premium supermarket"`) |
| **Tier 3 (`GLOBAL_SIZE`)** | `area_type` missing/`"mixed"`, `business_size` in `{Micro, Small, Medium, Large supermarket}` | Global `business_size_N >= 5` (`50`, `72`, `50`, `24`) | `1.0` | `"GLOBAL_SIZE_FALLBACK"` |
| **Tier 4 (`SUPERMARKET_POOLED`)** | `area_type` missing/`"mixed"` AND `business_size == "Premium supermarket"` (`global_N = 4 < 5`) | Pools `Large supermarket` + `Premium supermarket` (`N = 24 + 4 = 28 >= 5`) | `1.0` | **`"LOW_SAMPLE_COHORT_FALLBACK"`** — explicit warning that `Premium supermarket` (`N=4`) is insufficient alone and pooled with `Large supermarket` (`N=28`) |

- **Statistical Honesty Rule:** Whenever `target_cell_outlet_count < 5` OR `target_business_size == "Premium supermarket"` (`global_N = 4 < 5`), the response MUST include both `target_cell_outlet_count` (`0–4`) and resolved `cohort_outlet_count` (`>= 5`) with an explicit warning that the exact sub-segment cohort is too small to be independently reliable.

---

## 4. Metric Separation, Signal Design & Variant-Capped Scoring (`D3`)

### 4.1 Five Distinct Sample & Demand Fields
Each recommended item exposes separately:
1. `cohort_outlet_count` ($N_{\text{cohort}}$): Benchmark outlets in resolved cohort (`>= 5`).
2. `product_stocking_outlet_count` ($N_{\text{stock}, p}$): Cohort outlets carrying SKU $p$ in `DataSets/outlet_products.csv`.
3. `stocking_penetration` ($\text{pen}_p = N_{\text{stock}, p} / N_{\text{cohort}}$): Cohort prevalence (`0.0–1.0` / `%`).
4. **`peer_conditional_daily_velocity` (`conditional_daily_velocity`, $\text{vel}^{\text{cond}}_p$):** **Median** 365-day calendar velocity across **stocking outlets** $i \in S_p$, scaled by $r_{\text{scale}}$. Represents *skew-robust peer sales velocity among stores that carry SKU $p$* and is used **solely for peer comparison and scoring** (`Formula A`).
5. **`expected_new_shop_daily_demand` (`unconditional_daily_demand_estimate`, $\text{dem}^{\text{uncond}}_p$):** Independently computed **arithmetic mean** of 365-day calendar daily sales across **all** $N_{\text{cohort}}$ cohort outlets $i \in C$, assigning `0.0` to unstocked outlets ($i \in C \setminus S_p$) and dividing every store's total sales by `365.0`, scaled by $r_{\text{scale}}$. Because `vel^cond_p` is a conditional **median** ($S_p$) while `dem^uncond_p` is a cohort-wide **arithmetic mean** ($C$), these two metrics are distinct and mathematically non-interchangeable ($\text{dem}^{\text{uncond}}_p \neq \text{pen}_p \cdot \text{vel}^{\text{cond}}_p$). Used **solely for estimating opening purchase quantities**.

### 4.2 Eligibility Gates, Scoring Formula & `D3` Variant Caps
- **Pre-Scoring Gates:** (a) Block `storage_type == "Chilled"` if `has_refrigeration == False`; (b) Exclude SKUs with `average_cost_price_poisha is None or <= 0` or missing `unit`; (c) Exclude perishable SKUs with missing/`<= 0` `typical_shelf_life_days` or `< 1` safe whole-day coverage (`<= 2` days, flagged in `manual_review_items`); (d) Exclude non-essential SKUs with `product_stocking_outlet_count < 3` or $\text{dem}^{\text{uncond}}_p \le 0$.
- **Scoring Formula (`Formula A` — Unchanged):**
  $$\text{Score}(p) = 0.45 \cdot \text{pen}_p + 0.30 \cdot \text{norm\_vel}_p + 0.20 \cdot \text{ess}_p + 0.05 \cdot \text{shelf\_safety}_p$$
  where $\text{norm\_vel}_p = \min\!\big(1.0,\ \text{vel}^{\text{cond}}_p / \text{cohort\_p90\_vel}\big)$ deliberately uses the stocking-outlet **median** **`conditional_daily_velocity`** ($\text{vel}^{\text{cond}}_p$) rather than cohort-wide **mean** $\text{dem}^{\text{uncond}}_p$, keeping store adoption breadth ($\text{pen}_p$, `0.45` weight) separate from outlier-resistant sales velocity when stocked ($\text{vel}^{\text{cond}}_p$) and preserving Formula A unchanged; $\text{ess}_p \in \{0, 1\}$, and $\text{shelf\_safety}_p = \min(1.0,\ \text{typical\_shelf\_life\_days}_p / 30.0)$.
- **Approved Subcategory Variant Caps (`D3`):**
  - **Pass 1 (Essential Core):** Strictly **`max_per_subcategory = 1`** SKU per subcategory.
  - **Pass 2 (High-Turnover Expansion):** Strictly **`max_per_subcategory = 2`** cumulative SKUs per subcategory across the recommended basket (so a subcategory picked once in Pass 1 can gain at most 1 complementary pack size/variant in Pass 2 if budget permits).

---

## 5. Starter Quantity Estimation (`D1` Approved: 5-Day Default + Strict Half-Shelf-Life Cap)

1. **Approved Default Coverage Window (`D1`):** **`base_coverage_days = 5`** days (configurable within safe bounded range **`3` to `14` days**). Lower Day-1 capital footprint (`~29%` less upfront cash than `7` days) makes starter baskets more accessible for `Micro` and `Small` shopkeepers while maintaining practical multi-day buffer.
2. **Strict Half-Shelf-Life Safety Rule (`effective_coverage_days`):**
   - For `perishable_status == "Non-perishable"`: `effective_coverage_days = base_coverage_days`.
   - For `perishable_status == "Perishable"`:
     1. **Missing or Invalid Shelf Life (`typical_shelf_life_days is None` or `<= 0`):** **Exclude from automatic recommendations** and append to `manual_review_items` (`reason = "Missing or invalid shelf_life_days — manual review required before stocking perishable item"`). Never guess a default coverage window.
     2. **Strict `< 0.5 * shelf_life` Integer Cap:** Compute the greatest whole-day count strictly below half of shelf life:
        $$\text{safe\_whole\_days\_cap}(S) = \left\lfloor \frac{S - 1}{2} \right\rfloor = \lceil 0.5 \cdot S \rceil - 1$$
        For every positive integer $c \le \lfloor (S - 1)/2 \rfloor$, $2c \le S - 1 < S \implies c < 0.5 \cdot S$ strictly (never reaches or exceeds `50%` of shelf life).
     3. **Insufficient Safe Whole-Day Coverage (`safe_whole_days_cap(S) < 1`, i.e., $S \in \{1, 2\}$):** **Exclude from automatic recommendations** and append to `manual_review_items` (`reason = "Shelf life <= 2 days cannot maintain strictly < 50% whole-day opening coverage; order manually on delivery day"`). In `DataSets/products.csv` (`70` perishables, `0` invalid shelf lives), this excludes the `7` `Tilapia fish` SKUs (`S = 2`, where `0.5 * 2 = 1.0`, so `1` day would reach `50%`).
     4. **Safe Perishable Coverage ($S \ge 3$):**
        $$\text{effective\_coverage\_days}(p) = \min\!\big(\text{base\_coverage\_days},\ \text{safe\_whole\_days\_cap}(\text{typical\_shelf\_life\_days}_p)\big)$$

   **Verified Perishable Shelf-Life Schedule (All `70` Catalog Perishables):**
   - `S <= 0` or `None` (`0` SKUs): Excluded -> `manual_review_items`
   - `S = 2` (`7` `Tilapia fish` SKUs): `floor((2-1)/2) = 0 < 1` -> Excluded -> `manual_review_items`
   - `S = 3` (`7` `Broiler chicken` SKUs): `min(5, 1) = 1` day (`< 1.5`, `33.3%` of shelf life)
   - `S = 4` *(boundary check)*: `min(5, floor((4-1)/2)) = 1` day (`< 2.0`, `25.0%` of shelf life)
   - `S = 5` (`21` vegetable/bakery/dairy SKUs): `min(5, 2) = 2` days (`< 2.5`, `40.0%` of shelf life)
   - `S = 7` (`7` SKUs): `min(5, 3) = 3` days (`< 3.5`, `42.9%` of shelf life)
   - `S = 20` (`7` SKUs): `min(5, 9) = 5` days (`< 10.0`, `25.0%` of shelf life)
   - `S = 21` (`7` `Eggs` SKUs — only perishable essentials): `min(5, 10) = 5` days (`< 10.5`, `23.8%` of shelf life)
   - `S = 30` (`14` SKUs): `min(5, 14) = 5` days (`< 15.0`, `16.7%` of shelf life)

3. **Quantity Sizing (`recommended_initial_qty` Using `unconditional_daily_demand_estimate`):**
   - When `product_stocking_outlet_count >= 3` and $\text{dem}^{\text{uncond}}_p > 0$:
     $$\hat{D}_{\text{init}}(p) = \text{dem}^{\text{uncond}}_p \cdot \text{effective\_coverage\_days}(p)$$
     $$Q_{\text{init}}(p) = \max\!\big(1,\ \min\big(Q_{\text{cap}}(\text{size}),\ \lceil \hat{D}_{\text{init}}(p) \rceil\big)\big)$$
   - **Zero or Insufficient Peer Demand Fallback:**
     - **Non-essential SKUs:** Excluded when `product_stocking_outlet_count < 3` or $\text{dem}^{\text{uncond}}_p \le 0$.
     - **Essential SKUs (`is_essential_item == True`):** Retain a conservative **`1–2` unit baseline** (`qty = 1` when `effective_coverage_days == 1` or high unit price; `qty = 2` otherwise when `effective_coverage_days >= 2` and budget allows) with `demand_confidence = "INSUFFICIENT_PEER_DEMAND_FALLBACK"` and explicit warning (`"Minimal 1–2 unit essential baseline — zero or insufficient peer cohort demand"`).

---

## 6. Explicit Budget Confirmation (`D4`), Integer-Poisha Cap & Two-Pass Allocation

### 6.1 Explicit Shopkeeper Budget Confirmation (`D4` Approved)
- **No Silent Budget Assumption:** Neither the backend recommendation service nor the frontend wizard may silently assign or execute with an assumed budget if `initial_budget_poisha` is missing (`None` or `<= 0`).
- **Editable Business-Size Suggestions (Product Purchasing Budget Only):** When `initial_budget_bdt` was omitted at registration, `OnboardingStarter.tsx` may display a **non-binding editable suggestion** grounded in the 365-day CSV 5-day COGS median (`Micro`: `৳11,000`, `Small`: `৳30,000`, `Medium`: `৳43,500`, `Large supermarket` / pooled `Supermarket`: `৳230,000`) with a required user confirmation action (`budget_confirmed: true` + explicit positive `initial_product_budget_bdt`) before calling `/cold-start-recommendations`.
- **Scope Clarity Disclosure:** Every UI screen, tooltip, and API response summary MUST state that **`initial_product_budget_bdt` represents initial product purchasing capital only — NOT total business startup cost** (which excludes rent, advance deposits, racks/fixtures, refrigeration equipment, utility/license fees, and operating cash reserves).

### 6.2 Integer-Poisha Two-Pass Allocation & Tight-Budget Handling
- **Hard Integer-Poisha Ceiling:** Compute `budget_poisha = int(round(budget_bdt * 100))` and enforce `sum(qty * cost_poisha) <= budget_poisha` at every step (zero float drift).
- **Pass 1 (`is_essential_item == True`, max `1` per subcategory):** Cover the **6 staple categories** (`Rice and grains`, `Lentils and pulses`, `Cooking oil`, `Flour and baking ingredients`, `Sugar and salt`, `Eggs`) in breadth-first highest-score order, then additional staple subcategories up to Pass 1 ceiling.
- **Pass 2 (High-Turnover Expansion, max `2` cumulative per subcategory):** Allocate `budget_poisha - spent_poisha` across eligible non-essential high-turnover SKUs up to `size_max_skus` (`Micro <= 35`, `Small <= 50`, `Medium <= 75`, `Supermarket <= 120`).
- **Compressed & Incomplete Essential Basket Fallback (`coverage_days_applied` ladder: `5d -> 3d -> 2d -> 1d`):**
  - If `budget_poisha` cannot afford at least 1 SKU in all 6 staple categories at `base_coverage_days` (`5d`), automatically compress `coverage_days` (`5 -> 3 -> 2 -> 1`, then `qty = 1` cheapest eligible essential SKU per category).
  - Return explicit **`budget_adequacy`** status:
    - `"ADEQUATE"`: Full requested `base_coverage_days` essential spine fits + optional Pass 2 room.
    - `"COMPRESSED_COVERAGE"`: All 6 essential categories covered only via reduced coverage (`coverage_days_applied < base_coverage_days`).
    - `"INCOMPLETE_ESSENTIAL_BASKET"`: Even at `1` unit per staple category, budget cannot cover all 6 essential categories. Fill highest utility-per-cost affordable essentials strictly inside `budget_poisha`, and report **`essential_categories_covered`**, **`essential_categories_missing`**, and an explicit warning banner.
    - `"BUDGET_BELOW_MINIMUM_SKU_COST"`: `budget_poisha` is below the cheapest eligible essential SKU (`e.g. < ৳10`). Return `items = []`, `estimated_total_investment_bdt = 0.0`, and minimum required purchasing budget guidance.

---

## 7. Integration Contract & Receipt Isolation (`D1`–`D4` + `L8`/`L10`)

- **Request / Confirmation (`POST /api/v1/outlets/{outlet_id}/cold-start-recommendations`):**
  - Requires `Depends(verify_outlet_access)`, explicit positive `initial_product_budget_bdt` with `budget_confirmed: true` (returns explicit HTTP `422` if unconfirmed or `<= 0`), optional `base_coverage_days` (default `5`, bounded `[3, 14]`), plus temporary UI overrides for `area_type`, `business_size`, `has_refrigeration`. Read-only in DB.
- **Response (`ColdStartRecommendationResponse`):**
  - Echoes `location_context` (geographic only), `matching_profile` (`cohort_tier`, `target_cell_outlet_count`, `cohort_outlet_count`, `cohort_confidence`, `fallback_reason`), `benchmark_source` (`"DataSets/sales.csv:2025-11-16..2026-11-15:365d_precomputed_artifact"`), `data_provenance` (`"synthetic_benchmark_cohort"`), `seasonal_uplift_applied: false`, `budget_scope_notice` (*"Initial product purchasing budget only; excludes rent, fixtures, equipment, and working capital"*), `budget_summary` (including `budget_adequacy`, `essential_categories_covered`, `essential_categories_missing`, `excluded_invalid_cost_count`), `manual_review_items` *(excluded `<= 2d` / missing-shelf-life perishables)*, and `items` (separating `peer_conditional_daily_velocity`, `expected_new_shop_daily_demand`, and `demand_confidence` per SKU).
- **Apply Assortment (`POST /api/v1/outlets/{outlet_id}/starter-assortment/apply`):**
  - Creates user-confirmed `OutletProduct` rows with **`average_daily_demand = 0.0`** (never synthetic peer demand) and `purchase_cost_poisha > 0`.
  - Default `confirm_stock_received: bool = False` creates **`0` `InventoryBatch` rows** (`stock = 0`). Creates `InventoryBatch` rows **only** when `confirm_stock_received == True` for items with confirmed `received_qty > 0`.
  - Writes **`0` rows to `sales`**. Marks `User.onboarding_completed = True`.

---

## 8. Remaining Limitations & Assumptions

1. **Synthetic 365-Day Benchmark Corpus:** Derived from seed `20261116` (`OUT001`–`OUT200`), not real Dhaka shopkeeper POS history; real-world accuracy remains unverified until live Dhaka pilot transactions accumulate (`14+` days).
2. **Seasonal Effects Excluded in MVP:** Although the 365-day `DataSets/sales.csv` window spans Ramadan/Eid/Boishakh in its annual average, active seasonal/festival uplift multipliers remain disabled (`L11`) due to unverified synthetic calendar assumptions.
3. **`Premium supermarket` Sample Scarcity:** Global `Premium supermarket` has `N = 4 < 5` synthetic stores; estimates rely on pooled `Supermarket` (`Large + Premium`, `N = 28`) and carry mandatory low-sample disclosure.
4. **Wholesale Pack Units & Market Pricing:** Catalog costs reflect unit-level wholesale estimates (`kg`, `litre`, `packet`, `dozen`) and exclude actual Dhaka wholesale carton/sack MOQs (`50 kg` sacks), supplier credit terms (`DataSets/suppliers.csv` MOQs ignored as synthetic), and weekly price volatility.
5. **Product Purchasing Budget Only:** Excludes non-inventory startup capital (rent, deposits, shelving, refrigerator purchase, licensing, cash reserves).
6. **Runtime Artifact Pending Step 2.2:** The precomputed 365-day cohort JSON artifact and build/verification script are specified here for Step 2.2 implementation and have not been generated yet.
