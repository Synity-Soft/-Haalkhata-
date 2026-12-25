# Haalkhata Phase 3 — Step 2.1: Smart Shop Starter Recommendation Methodology Design

**Date:** 2026-12-26  
**Prerequisite Audit:** [PHASE_3_STEP_2_1_DATA_AUDIT.md](./PHASE_3_STEP_2_1_DATA_AUDIT.md)  
**Scope:** Design-only specification for recommending initial grocery assortment, quantities, and budget allocation to a **New Shopkeeper** with zero inventory and zero sales history. Zero application code, schemas, or database rows were altered.

---

## 1. Design Principles & Guardrails

1. **Synthetic Benchmark Transparency:** All statistical priors come from the synthetic 200-outlet corpus (`OUT001`–`OUT200` in `bazarbondhu.db`). Every item and response must carry `"data_provenance": "synthetic_benchmark_cohort"` and explicitly separate *estimated peer demand* from *actual sales*, *recommended opening stock*, and *received batches*. Never insert fake `sales` rows.
2. **Strict Dimension Separation:**
   - `zone_id` (`DHA-01`–`DHA-08`): **Geographic pilot context only** (not a demand predictor; see Data Audit Section 4).
   - `area_type` (9 market environments) + `business_size` (5 shop scales): **Primary cohort matching keys**.
3. **Cold-Chain & Shelf-Life Safety First:** Enforce hard `has_refrigeration` eligibility (`storage_type == "Chilled"` blocked when `has_refrigeration == False`, overriding the 269 synthetic cold-chain errors observed in `bazarbondhu.db`), and cap perishable stock coverage strictly below shelf life.
4. **Calendar-Day Velocity (Zero Active-Day Inflation):** Compute cohort daily sales per stocked outlet over full calendar days (`sum(quantity_sold) / 107.0` in SQLite, or `/ 365.0` in offline pre-aggregation), never `/ active_days` (which inflates velocity ~6×).

---

## 2. Cohort Matching & Hierarchical Fallback

Because 19 of 45 cells in `(area_type × business_size)` have `< 5` outlets (9 have `0` outlets), cohort aggregation uses a **3-tier hierarchical fallback** with a minimum peer threshold **`MIN_COHORT_OUTLETS = 5`**:

| Tier | Cohort Filter | Condition | Scaling Factor | Disclosed Provenance String |
|---|---|---|---|---|
| **Tier 1 (Exact Peer)** | `area_type == target_area_type` AND `business_size == target_business_size` | `N >= 5` | `1.0` | `Exact Peer Cohort (area_type × business_size, N=...)` |
| **Tier 2 (Area + Scale Ratio)** | `area_type == target_area_type` (all sizes) | Tier 1 `N < 5` AND Area `N >= 5` | `clip(median_rev(target_size) / median_rev(area_cohort), 0.25, 4.0)` | `Area Cohort Scaled by Business Size (N=...)` |
| **Tier 3 (Global Size Anchor)** | `business_size == target_business_size` (all areas, prioritizing `is_essential_item`) | `area_type` missing/`"mixed"` or Area `N < 5` | `1.0` | `Global Scale Baseline (business_size, N=...)` |

---

## 3. Feature & Signal Evaluation + Scoring Comparison

### 3.1 Candidate Signals Audited Against Available Data

| # | Signal | Definition & Calculation | Supporting Source | Limitations & Handling | Availability |
|---|---|---|---|---|---|
| 1 | **Stocking Penetration (`pen_p`)** | `count(cohort_outlets stocking p) / cohort_N` | `outlet_products` joined with `outlets` | Synthetic probabilistic assortment weights; capped at `[0, 1]`. | Available in SQLite |
| 2 | **Median Daily Sales Velocity (`vel_p`)** | `median(qty_sold_i / calendar_days)` across stocking outlets `i` in cohort (multiplied by Tier 2 scale ratio if applicable) | `sales` (`107d` DB or `365d` CSV) | Stockout-truncated in synthetic data (`median = 0.90/d`); omit zero-history unstocked outlets from median denominator so penetration & velocity aren't double-penalized. | Available in SQLite |
| 3 | **Essential Item Priority (`ess_p`)** | `1.0` if `Product.is_essential_item == True`, else `0.0` | `products.is_essential_item` (`84` staple SKUs) | Only covers 6 staple categories; non-essential fast movers (`Spices`, `Beverages`, `Snacks`, `Toiletries`) score `0.0`. | Available in SQLite |
| 4 | **Category & Subcategory Diversity (`div_p`)** | Soft penalty after `k` SKUs from the same `subcategory` (`Rice`, `Eggs`, `Cooking oil`) are already picked | `products.category`, `products.subcategory` | Prevents 3 pack sizes of `Farm egg` (`PRD092`, `PRD130`, `PRD168`) from crowding out salt/dal/oil on tight budgets. | Available in SQLite |
| 5 | **Shelf-Life Turnover Safety (`shelf_p`)** | `min(1.0, typical_shelf_life_days / 30.0)` | `products.typical_shelf_life_days` | Penalizes ultra-short `2–5d` perishables slightly when competing with stable staples on opening day. | Available in SQLite |
| 6 | **Refrigeration Eligibility (`elig_p`)** | Hard binary gate: `0` (exclude) if `storage_type == "Chilled"` and `not has_refrigeration` | `products.storage_type` + `Outlet.has_refrigeration` | Must override the 269 synthetic cold-chain errors present in benchmark `outlet_products`. | Available (Profile + DB) |
| 7 | **Business Size (`business_size`)** | Sets Tier 1 cohort, fallback scale ratio, and default SKU count ceiling (`Micro <= 35`, `Small <= 50`, `Medium <= 75`, `Supermarket <= 120`) | `Outlet.business_size` + benchmark COGS table | Some `(area_type, business_size)` cells sparse; handled via Tier 2. | Available (Registration) |
| 8 | **Initial Startup Budget (`initial_budget_poisha`)** | Hard spending cap in two-pass allocation | `Outlet.initial_budget_poisha` (`new` shopkeepers) | Optional via API override; default benchmark target if omitted. | Available (Registration) |
| 9 | **Inventory Turnover & Expiry Risk** | Used as **negative exclusion/penalty check**: high cohort wastage (`wasted / (sold + wasted)`) triggers shelf-life coverage caps instead of rewarding high `initial_quantity` | `wastage_records`, `sales` | `inventory_batches` holds huge expired synthetic leftovers (`2.30M` units); batch `initial_quantity` MUST NOT be used as a positive signal. | Available in SQLite |

### 3.2 Scoring Formula Comparison

1. **Formula A — Weighted Additive Score (Recommended for MVP):**
   $$\text{Score}(p) = 0.45 \cdot \text{pen}_p + 0.30 \cdot \text{norm\_vel}_p + 0.20 \cdot \text{ess}_p + 0.05 \cdot \text{shelf\_safety}_p$$
   where $\text{norm\_vel}_p = \min\left(1.0,\ \frac{\text{vel}_p}{\text{cohort\_p90\_vel}}\right)$.
   - *Pros:* Bounded `[0, 1]`, monotonically rewards proven cohort demand + staple importance, completely transparent in JSON reasons, easy to tune with product-owner feedback.
   - *Cons:* Linear combination does not automatically balance subcategories — easily solved by a **Subcategory Diversity Constraint** (`max_per_subcategory = 1` in Pass 1, `2` in Pass 2).
2. **Formula B — Multiplicative Revenue-Weighted Score:** $\text{pen}_p \cdot \log(1 + \text{vel}_p \cdot \text{margin}_p)$.
   - *Rejected for MVP:* Heavily biases recommendations toward expensive items (`Cooking oil`, `Meat`, `Breakfast cereal`) and drains limited `Micro`/`Small` startup budgets on high-ticket SKUs before basic staples (`Salt`, `Eggs`, `Dal`) are covered.
3. **Formula C — Revenue/Profit Margin Maximization (Knapsack by Margin %):**
   - *Rejected:* Ranks slow-moving high-margin non-essentials (`40%` margin toiletries) above fast-turning daily staples (`12–20%` margin rice/dal/oil), hurting Day-1 footfall.

**Empirical Check on `(University / student areas, Small, N=5)`:** Under Formula A + Subcategory Diversity (`max 1` per subcategory in Pass 1), top picks span `Eggs` (`PRD092`, `pen=0.80`), `Rice` (`PRD003`, `pen=0.60`), `Lentils` (`PRD119`, `pen=0.60`), `Cooking oil` (`PRD044`, `pen=0.40`), `Maida/Flour` (`PRD047`, `pen=0.40`) — avoiding duplicate pack-variant crowding.

---

## 4. Starter Quantity Estimation Methodology

For each candidate SKU `p` passing refrigeration/eligibility gates:

1. **Configurable Base Coverage (`base_coverage_days`):** Default **`7` days** (configurable `3`–`14` days; aligns with observed benchmark restock cadence `average_restock_frequency_days ≈ 8` in `outlets.csv`).
2. **Perishable Shelf-Life Safety Cap (`effective_coverage_days`):**
   $$\text{effective\_coverage\_days}(p) = \begin{cases} \min(\text{base\_coverage\_days},\ \max(2,\ \lfloor 0.5 \cdot \text{typical\_shelf\_life\_days}_p \rfloor)) & \text{if Perishable} \\ \text{base\_coverage\_days} & \text{if Non-perishable} \end{cases}$$
   *Prevents stocking >50% of a short-life item's shelf life (e.g., a 4-day vegetable or bread SKU is capped at `2` days coverage, never 7–30 days).*
3. **Initial Demand & Purchase Quantity:**
   $$\hat{D}_{\text{init}}(p) = \text{vel}_p \cdot \text{effective\_coverage\_days}(p)$$
   $$Q_{\text{init}}(p) = \max\left(1,\ \min\left(Q_{\text{cap}}(\text{size}),\ \text{ceil}\big(\hat{D}_{\text{init}}(p)\big)\right)\right)$$
   - **Unit & Package Practicality:** All `products.csv` quantities are already denominated in retail purchase units (`kg`, `litre`, `packet`, `bottle`, `piece`, `box`, `dozen`). Non-perishable high-velocity staples (`Rice`, `Dal`, `Flour`) may optionally round up to practical whole integers; `Q_init` is capped at `cohort_max_stock_level` (or a conservative ceiling by `business_size`, e.g., `<= 25` units per SKU for `Micro`) so one outlier velocity never buys 100 kg of a single item.
4. **Insufficient Historical Evidence Fallback:**
   If a product has `< 3` stocking outlets in Tier 1/2/3 (`insufficient_cohort_evidence`), do **not** invent a high quantity: either skip it in favor of well-supported cohort SKUs (`>= 30%` penetration) or, if `is_essential_item == True`, assign a minimal safe baseline `1–2` units (`"Minimal staple baseline — insufficient peer velocity"`).

---

## 5. Budget Allocation Methodology (Two-Pass + Compression)

### 5.1 Two-Pass Allocation Strategy (Recommended)
Given `budget_bdt = initial_budget_poisha / 100.0` (if `None`, default to target size median: `Micro` `৳15,000`, `Small` `৳40,000`, `Medium` `৳65,000`, `Large/Premium` `৳250,000`):

- **Pass 1 — Essential Staple Spine (`is_essential_item == True`):**
  1. Sort eligible essential SKUs by $\text{Score}(p)$ descending with `max_per_subcategory = 1`.
  2. Pick top essential items across core staple categories (`Rice and grains`, `Lentils and pulses`, `Cooking oil`, `Sugar and salt`, `Flour and baking ingredients`, `Eggs`) while `spent + line_cost <= budget_bdt` and `sku_count < size_max_skus`.
- **Pass 2 — High-Turnover Category Expansion:**
  1. Using remaining budget (`budget_bdt - spent`), iterate over remaining ranked SKUs (allowing non-essential fast movers: `Spices`, `Biscuits and snacks`, `Beverages`, `Instant noodles`, `Household cleaning`, `Toiletries`, and `max_per_subcategory = 2` for `area_type` favorites).
  2. Include each SKU that fits cleanly within remaining budget without exceeding `budget_bdt` (`strict_budget_cap = True` by default; user can manually edit quantities afterward).

### 5.2 Handling Very Small Budgets (Underfunded Essential Coverage)
If `budget_bdt` cannot afford 7-day coverage across the core 6 staple categories (e.g., `৳5,000`–`৳8,000` micro startup):
1. **Automatic Coverage Compression:** Re-run Pass 1 with reduced `coverage_days` (`7d -> 4d -> 3d -> 2d`) so the shopkeeper still opens with a balanced core basket (`rice + dal + oil + salt + sugar + eggs`) in smaller lots rather than spending the entire budget on 2 items.
2. **Explicit Warning Flag:** Set `budget_adequacy = "COMPRESSED_COVERAGE"` (or `"INSUFFICIENT_FOR_FULL_BASKET"`) with an explicit Bangla/English advisory explaining that stock covers `N` days and rapid restock will be needed.

### 5.3 Supplier MOQs
- Audited `DataSets/suppliers.csv` (`minimum_order_value_bdt` `৳1,000–৳20,000`, `"Fictional business contact"`) is synthetic and unverified for Dhaka wholesale markets. Therefore, **do not enforce synthetic supplier MOQs as hard blockers** in the MVP; track `supplier_constraint_applied: false` cleanly.

---

## 6. Recommendation Output Contract Design

### Response Envelope (`ColdStartRecommendationResponse`)
- `outlet_id`, `outlet_name`, `shopkeeper_type`
- `location_context`: `{ country, city, zone_id, zone_name, neighbourhood }` *(geographic only)*
- `matching_profile`: `{ area_type, business_size, has_refrigeration, cohort_tier, cohort_sample_size, fallback_reason }`
- `budget_summary`: `{ initial_budget_bdt, estimated_total_investment_bdt, remaining_budget_bdt, coverage_days_applied, budget_adequacy }`
- `data_provenance`: `"synthetic_benchmark_cohort"`
- `provenance_notice`: Honest disclaimer distinguishing cohort estimates from actual shop sales.
- `items`: List of `StarterProductRecommendation`

### Per-Product Fields (`StarterProductRecommendation`)
| Field | Example / Meaning |
|---|---|
| `product_id`, `product_name`, `product_name_bn`, `category`, `subcategory` | Canonical `products` catalog reference |
| `priority_tier` | `"ESSENTIAL_CORE"` (Pass 1) or `"HIGH_TURNOVER_EXPANSION"` (Pass 2) |
| `recommended_initial_qty`, `unit` | Recommended opening stock (editable by owner before applying) |
| `estimated_unit_cost_bdt`, `estimated_total_cost_bdt` | From `Product.average_cost_price_poisha / 100` (editable) |
| `expected_daily_demand_estimate` | Cohort median unconditional daily demand (distinct from actual sales!) |
| `suggested_coverage_days` | Effective coverage window after shelf-life safety cap |
| `stocking_penetration_pct` | Percentage of peer cohort outlets stocking this item |
| `storage_warning` | `null`, `"Perishable — short shelf life (capped)"`, or `"Chilled storage required"` |
| `explanation` | Plain English/Bangla reason (peer penetration, daily demand, coverage days, cost) |
| `data_provenance` | `"synthetic_benchmark_cohort"` |
| `cohort_sample_size` | Exact integer `N` of peer outlets used |

---

## 7. Integration Architecture with Phase 3 Step 1 & Phase 2

1. **Reuse Existing Phase 3 Step 1 Columns (Zero Schema Changes Needed):**
   - Reads `User.shopkeeper_type`, `Outlet.zone_id`, `Outlet.zone_name`, `Outlet.neighbourhood`, `Outlet.area_type`, `Outlet.business_size`, `Outlet.has_refrigeration`, and `Outlet.initial_budget_poisha`.
2. **Service Boundaries:**
   - New read/computation module `backend/services/cold_start_service.py`: caches/pre-computes benchmark cohort statistics (`OUT001`–`OUT200` `outlet_products` + `sales`) lazily in memory (zero runtime changes to `forecasting_service.py` or `ml/inference/`).
   - Dedicated persistence method in `inventory_service.py` (`apply_starter_assortment`): saves user-confirmed starter items into `outlet_products` (storing `average_daily_demand = expected_daily_demand_estimate` so Phase 2 statistical fallback forecasting can assist Day 1 restock!), optionally records opening `InventoryBatch` rows **only when the shopkeeper confirms stock has actually been purchased/received** (`record_as_received_batches: bool = False` by default), marks `User.onboarding_completed = True`, and **never inserts fake `Sale` rows**.
3. **Proposed API Endpoints (All Guarded by `Depends(verify_outlet_access)`):**
   - `POST /api/v1/outlets/{outlet_id}/cold-start-recommendations` — Generates/recalculates starter basket (supports temporary UI edits to `budget_bdt`, `coverage_days`, `area_type`, `business_size`, `has_refrigeration`).
   - `POST /api/v1/outlets/{outlet_id}/starter-assortment/apply` — Persists confirmed/edited SKUs into `outlet_products` (+ optional received batches) and completes onboarding.
4. **Frontend Integration (`OnboardingStarter.tsx` -> `/purchase` & `/inventory`):**
   - Renders the starter wizard directly inside `/onboarding/starter`, lets the shopkeeper toggle SKUs or adjust quantities/unit costs with live budget progress, and upon confirmation redirects smoothly to `/inventory` or `/` Dashboard.

---

## 8. Validation & Evaluation Strategy (Pre-Demo Suite)

| Check Category | Verification Criteria | Example Test Scenario |
|---|---|---|
| **Budget Compliance** | `sum(item.estimated_total_cost_bdt) <= budget_bdt`; no negative remainder | `Micro`, `৳15,000` -> total cost `<= ৳15,000` |
| **Underfunded Robustness** | Tight budget compresses coverage (`7d -> 3d/2d`) instead of returning empty or crashing | `Micro`, `৳3,000` -> `budget_adequacy="COMPRESSED_COVERAGE"`, >=4 essential categories covered |
| **Essential Priority & Diversity** | Pass 1 includes `is_essential_item` staples across multiple categories before snacks/toiletries; max 1 pack variant per subcategory in Pass 1 | `Small`, `৳25,000` -> does not allocate 3 `Farm egg` variants before adding rice/oil/salt/dal |
| **Cold-Chain Safety** | Zero `Chilled` SKUs recommended when `has_refrigeration == False` | `has_refrigeration=False` -> `all(item.storage_type != "Chilled")` |
| **Expiry Risk Safety** | `suggested_coverage_days <= max(2, floor(0.5 * typical_shelf_life_days))` for perishables | 4-day perishable SKU -> capped at `2` days |
| **Cohort Fallback & Sample Size** | Sparse `(area_type, business_size)` cells cleanly trigger Tier 2/3 and report accurate `cohort_sample_size >= 5` | `(Rural-market, Large supermarket)` (`N=0`) -> falls back cleanly |
| **Zero Fake Sales & Tenant Security** | Applying assortment writes `0` rows to `sales`; cross-user access returns HTTP `403` | Owner B calling Owner A's `/cold-start-recommendations` -> `403` |

*(Accuracy of future demand vs. live Dhaka stores cannot be claimed until real pilot POS transactions accumulate over 14+ days.)*

---

## 9. Recommended Implementation Sequence & Decisions Needed

### Implementation Sequence (Starting Step 2.2)
1. **Step 2.2A (Backend Service & Unit Tests):** Implement `backend/services/cold_start_service.py` with in-memory benchmark cohort cache, Formula A scoring, subcategory diversity, shelf-life/refrigeration safety, and two-pass budget allocator + compression.
2. **Step 2.2B (Backend API & Integration):** Add Pydantic schemas in `backend/schemas/business.py`, `apply_starter_assortment` in `inventory_service.py`, and the two `verify_outlet_access`-protected endpoints in `backend/routers/predictions.py` (or dedicated `onboarding` router).
3. **Step 2.2C (Frontend Wizard UI):** Upgrade `frontend/src/pages/OnboardingStarter.tsx` and `frontend/src/lib/api.ts` with editable quantities, budget tracker, storage/provenance badges, and one-click catalog setup.
4. **Step 2.2D (Step 2 Verification):** Run all scenario tests (budget caps, cold-chain block, compression, security, zero fake sales) + Phase 2 regression.

### Open Decisions Requiring Product-Owner Approval Before Step 2.2
1. **Default Coverage Window (`base_coverage_days`):** Should default starter coverage be **`7` days** (recommended balance for weekly restock) or **`5` days** (lower upfront capital requirement)?
2. **Opening Batch Behavior on "Apply":** When a new shopkeeper confirms the starter basket, should it register **catalog SKUs only (`outlet_products`, stock = 0 until received)** by default, or offer a checkbox *"আমি এই পণ্যগুলো ইতোমধ্যে কিনে দোকানে তুলেছি (Mark as Opening Stock)"* to create `InventoryBatch` records immediately? *(Recommended: catalog + optional checkbox, default unchecked so unpurchased plans do not inflate inventory value.)*
3. **Variant Deduplication Strictness:** In Pass 1, should Haalkhata limit each `subcategory` (e.g., `Eggs`, `Soybean oil`) strictly to **1 canonical pack SKU** so starter baskets stay clean and understandable for a real grocer? *(Recommended: Yes, `max_per_subcategory = 1` in Pass 1.)*
4. **Seasonal Uplift Toggle at Onboarding:** Should starter budgets include an optional toggle for upcoming Bangladeshi festivals (`festival.ts`, capped `<= 1.25×`) or stay strictly off by default to minimize startup cash risk? *(Recommended: Off by default, optional toggle when a major festival is `<= 14` days away.)*
