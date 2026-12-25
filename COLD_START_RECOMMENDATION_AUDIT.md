# Haalkhata (হালখাতা) — Product Vision Gap Audit: Cold-Start Smart Shop Starter & Two-Journey Onboarding Architecture

**Audit Date:** 2026-12-25  
**Scope:** Audit-only investigation of cold-start initial assortment & purchase recommendations for brand-new grocery shopkeepers, and onboarding separation between **Existing Shopkeepers** and **New Shopkeepers**.  
**Modification Policy:** Read-only inspection only. Zero source files, APIs, and SQLite records (`bazarbondhu.db`) were modified.

---

## 1. Executive Verdict

**Can Haalkhata currently recommend an initial product assortment and purchase quantities to a completely new shopkeeper with zero inventory and zero sales history?**

**No — not yet.** While the repository contains rich benchmark data across 200 synthetic outlets (`OUT001`–`OUT200`) and 260 Bangladesh-relevant grocery SKUs, **none of the current Phase 1 or Phase 2 operational pipelines handle zero-catalog / zero-history cold-start outlets**:

1. **Onboarding collects location text only (`Auth.tsx` / `backend/routers/auth.py`):** Registration asks for `district` and free-text `area`, hardcodes `Outlet.area_type = "mixed"` and `outlet_type = "Retail"`, and creates **0 `outlet_products` rows** for newly registered outlets. It does not ask whether the user is an **Existing Shopkeeper** or a **New Shopkeeper**, nor does it capture `area_type`, `business_size`, `has_refrigeration`, or `initial_budget_bdt`.
2. **Forecasting & Reorder Services assume registered SKUs (`backend/services/forecasting_service.py`):** Both `generate_outlet_forecasts` and `generate_reorder_recommendations` start by querying `OutletProduct` for the target `outlet_id`. For a new outlet with 0 `outlet_products`, both endpoints return `total_products = 0, items = []`.
3. **Trained ML Pipeline rejects unseen outlets/SKUs (`ml/inference/prediction_service.py`):** `PredictionService` requires every `(outlet_id, product_id)` pair to exist in the static 200-outlet CSV lookup (`feature_builder.pair_to_idx`) and relies on 28-day outlet-product lag features; even `forecasting_service.py`'s SQLite fallback outputs `0.0` forecast when an SKU has zero `Sale` rows and `average_daily_demand is None`.
4. **Frontend Purchase Engine scales existing sales only (`frontend/src/engines/purchase.ts`):** `AREA_MULTIPLIERS` multiplies `avgDailySales` computed from Dexie `sales` — producing `0` expected demand when `recentSales` is empty.
5. **Demo accounts mask the gap (`backend/routers/auth.py`):** Bootstrap accounts `admin` and `owner` appear populated only because `_seed_demo_outlet_inventory_if_empty` clones `OUT001` into `OUT-DEMO-*`. A real new user registering through `/login` lands on an empty dashboard, empty inventory, and empty purchase forecast page.

---

## 2. Two-Journey Product Architecture (Mandatory Clarification)

Haalkhata serves **two fundamentally different onboarding personas** that must converge onto the **same core Haalkhata platform** (`outlets`, `products`, `outlet_products`, `inventory_batches`, `sales`, `/inventory`, POS sales, `/purchase`, `/expiry`, `/`, and AI Copilot):

| Dimension | Journey 1: Existing Shopkeeper (Already in Business) | Journey 2: New Shopkeeper (Starting a New Shop) |
|---|---|---|
| **Starting Reality** | Has existing shelf stock, supplier prices, regular customers, and optionally manual khata/POS sales history. | Zero inventory, zero sales history, uncertain product mix, constrained initial capital (`initial_budget_bdt`). |
| **Registration Capture** | `shopkeeper_type = "existing"`, shop name, district, area, `area_type`, `business_size`, `has_refrigeration`. | `shopkeeper_type = "new"`, shop name, district, target `area_type`, `business_size`, `has_refrigeration`, `initial_budget_bdt`, `planning_days`. |
| **Onboarding Priority** | **Digitize existing reality fast:** pick/import existing SKUs from the 260-product catalog (or add custom SKUs), enter current batch quantities & expiry dates, and optionally upload/enter recent daily sales averages. | **Cold-Start Starter Assortment Wizard:** generate an area- and scale-matched starter basket ranked by peer-cohort penetration & velocity, sized to `initial_budget_bdt`. |
| **Forbidden Shortcut** | Do **not** overwrite their real shop with synthetic starter items or fake historical sales. | Do **not** fabricate fake past sales ledger rows in `sales` (keep sales ledger empty until real sales occur). |
| **Activation Path** | Registers SKUs -> enters opening batches -> live Phase 2 inventory/sales/forecasting activates immediately (statistical fallback -> ML HGB once >=14d span & >=3 active days accumulate). | Reviews/edits recommended starter basket -> confirms selected SKUs into `outlet_products` (with `average_daily_demand` priors & initial purchase order checklist / received batches) -> transitions into exact same Phase 2 workflow. |

```text
                    ┌─────────────────────────┐
                    │   User Registration     │
                    │  Select Shopkeeper Type │
                    └───────────┬─────────────┘
                                │
             ┌──────────────────┴──────────────────┐
             ▼                                     ▼
┌─────────────────────────┐           ┌─────────────────────────┐
│  EXISTING SHOPKEEPER    │           │     NEW SHOPKEEPER      │
│ • Catalog multi-select  │           │ • Target area_type &    │
│   / custom SKU entry    │           │   business_size         │
│ • Opening batch &       │           │ • Refrigeration &       │
│   expiry import         │           │   initial_budget_bdt    │
│ • Optional historical   │           │ • Cold-Start Starter    │
│   sales / baseline rate │           │   Assortment Engine     │
└────────────┬────────────┘           └────────────┬────────────┘
             │                                     │
             └──────────────────┬──────────────────┘
                                ▼
       ┌────────────────────────────────────────────────┐
       │   Shared Authoritative SQLite Core Platform    │
       │  outlets · outlet_products · inventory_batches │
       │  sales (FEFO) · dashboard · forecasts/reorder  │
       └────────────────────────────────────────────────┘
```

---

## 3. Dataset & Database Audit (Verified Read-Only Facts)

### 3.1 Provenance Warning (Synthetic vs. Real Data)
As explicitly stated in `DataSets/README.md` and `DataSets/methodology.md`:
> *"All records are synthetic; not actual Bangladesh retailer/customer/supplier data or a representative survey. Date range: 2025-11-16 to 2026-11-15 (365 days)... fixed seed 20261116... Area, payday, season and event relationships are synthetic hypotheses and must be tested against real local data before operational use."*

- **No live nearby-shop market intelligence exists:** `frontend/src/pages/ShopNetwork.tsx` operates on local browser/mock data; there is no live neighbourhood POS network telemetry.
- Therefore, all cold-start numbers derived from `OUT001`–`OUT200` must be presented strictly as **Synthetic Benchmark Cohort Estimates**, never as live local market surveys.

### 3.2 Audited SQLite Counts (`bazarbondhu.db`, read-only inspection)

| Table / Source | Audited Count | Notes & Scope |
|---|---|---|
| `outlets` | **225** rows | **200** benchmark outlets (`OUT001`–`OUT200`) + **25** demo/user/test outlets (`OUT-DEMO-*`, `OUT-*`). |
| `products` | **260** rows | **25** categories; **84** SKUs flagged `is_essential_item = 1` across 6 staple categories. |
| `outlet_products` | **13,432** rows | Store-specific active assortments, prices (`poisha`), `reorder_point`, `minimum_stock_level`, `maximum_stock_level`, `average_daily_demand`. |
| `inventory_batches` | **81,288** rows | Batch-level costs, prices, initial/remaining quantities, expiry dates. |
| `sales` | **246,534** rows | `243,318` rows across `OUT001`–`OUT200` covering **2026-08-01 to 2026-11-15** (107 days; seeded via `backend/scripts/seed_db.py`). Full 365 days (`834,819` rows) remain in `DataSets/sales.csv`. |
| `suppliers` / `wastage_records` | **120** / **3,269** | Supplier metadata and spoilage records. |
| `DataSets/area_profiles.csv` | **200** rows | CSV-only (not loaded into SQLite); 12 districts, 43 neighbourhoods, 9 `area_type`s; **`preferred_product_categories` column is empty in all 200/200 rows**. |
| `DataSets/calendar_events.csv` | **10** events | Synthetic seasonal/festival windows (Ramadan, Eid-ul-Fitr, Eid-ul-Adha, Pohela Boishakh, Durga Puja, Winter/Summer/Monsoon, University break, Payday). |

### 3.3 Benchmark Outlet Breakdown (`OUT001`–`OUT200`)

**By Area / Environment (`area_type`, all 9 populated):**

| `area_type` | Outlets | Avg Daily Customers (Min–Max) | 107d Units Sold (SQLite) |
|---|---|---|---|
| `Middle-income residential` | 35 | 296.6 (38–1,129) | 409,277 |
| `Lower-income / dense urban residential` | 30 | 141.6 (42–1,012) | 179,332 |
| `Garment / industrial worker areas` | 25 | 139.3 (36–650) | 145,146 |
| `Commercial / office areas` | 20 | 321.9 (70–1,036) | 242,210 |
| `Mixed-income urban neighbourhoods` | 20 | 262.4 (57–1,070) | 214,383 |
| `Premium / affluent residential` | 20 | 548.1 (160–1,201) | 375,443 |
| `Semi-urban / small-town markets` | 20 | 268.4 (39–1,157) | 221,368 |
| `University / student areas` | 20 | 170.3 (35–448) | 97,668 |
| `Rural-market or peri-urban areas` | 10 | 151.2 (38–414) | 47,336 |

**By District & Shop Size:**
- **12 Districts:** Dhaka (104), Chattogram (17), Rajshahi (17), Narayanganj (14), Gazipur (10), Bogura (8), Sylhet (8), Khulna (7), Mymensingh (6), Cumilla (5), Barishal (2), Rangpur (2).
- **5 `(outlet_type, business_size)` profiles (with empirical 7-day SQLite COGS):**
  - `('Grocery shop', 'Micro')` (50): avg **37.8** stocked SKUs, avg **৳15,424.29** 7-day COGS (range ৳8,428.62–৳26,247.96)
  - `('Grocery shop', 'Small')` (72): avg **51.1** stocked SKUs, avg **৳43,526.61** 7-day COGS (range ৳23,506.43–৳79,706.56)
  - `('Grocery store', 'Medium')` (50): avg **80.0** stocked SKUs, avg **৳62,377.68** 7-day COGS (range ৳37,159.91–৳97,658.01)
  - `('Supermarket', 'Large supermarket')` (24): avg **126.4** stocked SKUs, avg **৳322,264.52** 7-day COGS
  - `('Supermarket', 'Premium supermarket')` (4): avg **124.5** stocked SKUs, avg **৳324,111.27** 7-day COGS

**Verified Cross-Area Assortment Differences:**
Sales joined across `sales -> outlets -> products` show measurable SKU & category differences by `area_type`:
- *University / student areas:* higher unit rank for `Biscuits and snacks` (`9,170` units), `Beverages and bottled water` (`7,541`), and `Farm egg` packs alongside `Rice and grains` (`10,500`).
- *Garment / industrial worker areas:* dominated by `Rice and grains` (`25,993`), `Cooking oil` (`19,163`), and `Lentils and pulses` (`18,934`).
- *Premium / affluent residential:* broad volume across `Flour and baking ingredients` (`33,788`), `Beverages and bottled water` (`33,391`), `Sugar and salt` (`31,972`), and `Lentils and pulses` (`30,118`).

---

## 4. Existing Architecture Audit & Gaps

| Component | Current Role | Cold-Start Readiness Gap |
|---|---|---|
| `backend/models.py` (`Outlet`, `OutletProduct`, `Product`, `User`) | Core relational schema (`poisha` integers, FKs, `is_essential_item`, `has_refrigeration`). | `users` has no `shopkeeper_type` or onboarding state; `outlets` lacks `area_id`, `socioeconomic_segment`, `initial_budget_poisha`; `area_profiles` table is not in SQLite. |
| `backend/routers/auth.py` | Registers user + creates `Outlet`, hashes password (Argon2id), issues JWT. | Hardcodes `area_type="mixed"`, `outlet_type="Retail"`; does not accept `area_type`, `business_size`, `has_refrigeration`, `shopkeeper_type`, or `initial_budget_bdt`; creates 0 `outlet_products`. |
| `backend/services/inventory_service.py` | CRUD for outlet products, batches, atomic FEFO sales. | Clean & reusable! Needs bulk starter-kit / existing-stock import helper so onboarding can persist confirmed SKUs without duplicating `products`. |
| `backend/services/forecasting_service.py` | Live SQLite 7d/30d ML (`ml_hgb`) + statistical fallback + reorder rules. | Only operates on existing `OutletProduct` rows; zero-product outlets return `[]`. |
| `backend/routers/predictions.py` | Serves `/forecasts`, `/reorder-recommendations`, `/predict`. | No endpoint for cohort-based starter assortment generation when `outlet_products` is empty. |
| `frontend/src/pages/Auth.tsx` | Login & multi-branch registration UI. | Only captures `district` and free-text `area`; no `existing` vs `new` selector, no `area_type` dropdown, no `business_size` or budget input. |
| `frontend/src/pages/Purchase.tsx` | Live backend reorder view + mock distributor/price comparison tabs. | Only displays existing outlet SKUs; has no Cold-Start Starter Assortment mode or budget allocator. |

---

## 5. Cold-Start Feasibility Assessment

1. **Area-Based Aggregated Demand — FEASIBLE (with Cohort Fallback):** All 9 `area_type`s have 10–35 benchmark outlets in SQLite with 107 days of SKU-level `sales` (`243,318` rows; 365 days in `DataSets/sales.csv`). Grouping by `area_type` is reliable; grouping by specific `district` + `neighbourhood` is **too sparse** (43 neighbourhoods across 200 outlets -> 1–5 outlets each, e.g., Barishal & Rangpur have only 2 outlets total).
2. **Similar-Shop Cohort Matching (`area_type × business_size`) — PARTIALLY SPARSE, NEEDS HIERARCHICAL FALLBACK:** Some cells in the 9×5 matrix have 0–2 outlets (e.g., `Rural-market` has 0 supermarkets; `Premium / affluent` has 0 `Micro` and 2 `Small`; `Commercial` has 2 `Micro`). A practical engine must fall back cleanly:
   - Tier 1: Exact `(area_type, business_size)` peer cohort if `cohort_outlets >= 5`.
   - Tier 2: Same `area_type` cohort scaled by `(target_business_size_median_daily_rev / area_cohort_median_daily_rev)` if `< 5` exact matches.
   - Tier 3: Global `business_size` cohort + `Product.is_essential_item == True` anchor if `area_type` is `"mixed"` or unknown.
3. **Product Popularity by Area — FEASIBLE:** Measurable per SKU within a cohort via **stocking penetration rate** (`cohort_outlets_stocking / cohort_outlets`), **active-day frequency**, and **median daily units sold per stocking outlet** (using median/trimmed mean rather than raw mean so outlier supermarkets do not distort micro-shop quantities).
4. **Seasonal & Festival Demand — FEASIBLE WITH CONFIGURABLE WINDOWS:** `frontend/src/engines/festival.ts` and `DataSets/calendar_events.csv` already define category multipliers (`Ramadan`, `Eid-ul-Fitr`, `Eid-ul-Adha`, `Pohela Boishakh`, `Durga Puja`, `Winter`/`Summer`/`Monsoon`). At cold-start, any upcoming festival within `preparationDays` can apply a transparently labelled **configurable category multiplier** (capped conservatively, e.g. `1.15x–1.40x`, to avoid tying up initial capital in perishable excess).
5. **Storage & Perishability Constraints — FEASIBLE:** `Product.has_refrigeration` vs `Outlet.has_refrigeration` and `typical_shelf_life_days` (`Perishable` vs `Non-perishable`) already exist in SQLite! If `has_refrigeration == False`, chilled/frozen SKUs (`storage_type` / short-shelf-life dairy/meat/frozen fish) must be excluded or flagged automatically.

---

## 6. Recommended Cold-Start Methodology (Transparent & Budget-Aware)

Explicitly distinguish **Benchmark Cohort Data** (from synthetic `OUT001`–`OUT200`), **Configurable Assumptions** (coverage days, margin/buffer, seasonal flags), and **Business Rules** (budget knapsack & storage constraints):

### Step 1: Eligible Catalog Filtering (Hard Constraints)
- Start with `Product` table (`260` SKUs).
- Exclude chilled/frozen items (`storage_type in ('Refrigerated', 'Frozen', 'Chilled')`) if `outlet.has_refrigeration == False`.
- Filter/cap target SKU count by `business_size` (`Micro`: 25–40 SKUs, `Small`: 40–60, `Medium`: 60–90, `Supermarket`: 90–140).

### Step 2: Cohort Product Ranking Score
For each eligible SKU `p` in cohort `C` (`N >= 5` outlets via hierarchical fallback):
- **Penetration (`pen`):** fraction of cohort outlets stocking `p` (`0.0–1.0`).
- **Median Daily Demand (`med_daily_qty`):** median daily units sold across cohort outlets stocking `p` (over 107d SQLite or 365d CSV window), scaled by business-size factor if Tier 2 fallback was used.
- **Perishable Safety & Essential Priority:** boost `Product.is_essential_item == True` (staples: rice, dal, oil, sugar/salt, flour, eggs) and compute turn-over friendliness (`typical_shelf_life_days >= coverage_days` gets higher initial priority than 2–5 day perishables).
- **Rank Score:**  
  `score(p) = 0.50 * pen + 0.30 * normalized_velocity + 0.20 * (1.0 if is_essential_item else 0.0)`  
  *(with optional configurable festival uplift multiplier if a major Bangladeshi festival starts within 14 days).*

### Step 3: Initial Purchase Quantity & Cost Estimation
- Choose **configurable initial stock coverage window** (`coverage_days`, default `7` days for non-perishables, capped at `min(coverage_days, max(2, floor(typical_shelf_life_days * 0.5)))` for perishables so initial stock does not spoil before selling!).
- Apply optional festival uplift (`1.0` default, or `<= 1.35x` for affected categories when `include_seasonal_boost=True`).
- `estimated_demand_qty = med_daily_qty * effective_coverage_days`
- `suggested_initial_qty = max(1, ceil(estimated_demand_qty))` (capped by `Cohort_max_stock_level` or scale limit)
- `unit_cost_bdt = Product.average_cost_price_bdt` (synthetic reference cost; user-editable before checkout)
- `estimated_line_cost_bdt = suggested_initial_qty * unit_cost_bdt`

### Step 4: Budget-Aware Assortment Selection (Two-Pass Allocation)
Given `initial_budget_bdt` (optional; if omitted, uses `business_size` benchmark 7-day range):
1. **Pass 1 (Essential Staple Coverage):** Reserve budget for top essential staples (`Rice and grains`, `Cooking oil`, `Lentils and pulses`, `Sugar and salt`, `Eggs`, `Flour and baking ingredients`) up to a minimum viable lot (e.g., 3–5 days coverage if budget is very tight, e.g., `< ৳15,000`).
2. **Pass 2 (High-Score Expansion):** Greedily add highest `score(p)` non-essential fast movers (`Biscuits and snacks`, `Beverages and bottled water`, `Spices and condiments`, `Household cleaning`, `Toiletries`) while `running_cost + line_cost <= initial_budget_bdt`.
3. **Graceful Shrinkage:** If full `coverage_days` exceeds `initial_budget_bdt` even for top staples, proportionally compress coverage from `7d -> 4d -> 3d` (clearly notifying the owner that initial stock covers `3–4 days` and quick restocking will be needed) rather than returning an empty basket.
4. **Transparent Reason String per Item:** e.g., `[Synthetic Peer Cohort Estimate: University / student areas, Small shop (N=5)] Stocked by 80% of similar stores; median ~4.2 units/day -> 5d starter stock (capped for shelf life) = 21 packets (~৳714).`

---

## 7. Proposed System Design (Zero Breaking Changes to Phase 1/2)

### 7.1 Minimal Schema Additions (Backward-Compatible)
- **`User`** (`users`): add optional `shopkeeper_type` (`'existing'` | `'new'`, default `'existing'` for legacy rows) and `onboarding_completed` (`Boolean`, default `True` for legacy rows).
- **`Outlet`** (`outlets`): add optional `initial_budget_poisha` (`Integer`, nullable) — all other needed fields (`area_type`, `business_size`, `outlet_type`, `has_refrigeration`, `district`, `neighbourhood`) **already exist** on `Outlet`!
- **`cold_start_recommendations` (no extra DB table required for MVP):** Computed dynamically on SQLite cohort queries (fast over 243k indexed `sales` rows or pre-aggregated in memory on startup in `<1s`).

### 7.2 Proposed API Endpoints (To Be Built in Phase 3)
1. **Update `POST /api/auth/register`:** Accept `shopkeeper_type` (`existing` | `new`), `area_type`, `business_size`, `has_refrigeration`, `initial_budget_bdt`. Persist them on `User` and `Outlet` instead of hardcoding `area_type="mixed"`.
2. **`POST /api/v1/outlets/{outlet_id}/cold-start-recommendations`** *(Auth: `verify_outlet_access`)*:
   - Accepts optional overrides (`area_type`, `business_size`, `budget_bdt`, `coverage_days`, `has_refrigeration`, `include_seasonal_boost`).
   - Returns ranked starter assortment, cohort metadata (`cohort_size`, `fallback_tier`, `data_provenance = "synthetic_benchmark_cohort"`), per-SKU `estimated_daily_demand`, `suggested_initial_qty`, `estimated_cost_bdt`, total allocated cost vs remaining budget, and explicit `reason`.
3. **`POST /api/v1/outlets/{outlet_id}/starter-assortment/apply`** *(Auth: `verify_outlet_access`)*:
   - Persists user-confirmed/edited starter items into `outlet_products` (with `average_daily_demand = cohort_med_daily_qty` so `statistical_fallback` reorder rules work immediately on Day 1!) and optionally creates opening `InventoryBatch` records if the owner bought the starter stock, or exports a distributor purchase list — **without fabricating fake `Sale` rows**.
4. **`POST /api/v1/outlets/{outlet_id}/onboarding/existing-stock`** *(Auth: `verify_outlet_access`)*:
   - Bulk-registers existing shopkeepers' current SKUs, batch stock, expiry dates, and optional observed average daily sales (`average_daily_demand`) into `outlet_products` + `inventory_batches`.

### 7.3 Proposed Frontend Workflow
1. **Registration (`Auth.tsx`):** Add a clear 2-card selector:
   - *"আমার আগে থেকেই মুদি দোকান আছে (Existing Shopkeeper)"*
   - *"আমি নতুন মুদি দোকান শুরু করছি (New Shopkeeper — Starter Guide Needed)"*
   plus `area_type` (9 Bangladesh environments), `business_size` (`Micro` / `Small` / `Medium` / `Supermarket`), `has_refrigeration` toggle, and `initial_budget_bdt` (for new shopkeepers).
2. **Post-Registration Guided Flow (`/onboarding` or Banner/Drawer on `/purchase` & `/inventory`):**
   - **Existing Shopkeeper:** Bulk catalog quick-picker (checkboxes from 260 SKUs + custom SKU modal) + opening stock & expiry entry -> straight to live Dashboard & POS.
   - **New Shopkeeper:** Launches **Smart Shop Starter Wizard** showing budget bar (`ব্যবহৃত বাজেট / মোট বাজেট`), storage safety notice, category breakdown, editable SKU quantities/prices, transparent `Cohort Estimate` badge & `reason` per row, and **"দোকানের তালিকায় যোগ করুন (Apply Starter Catalog)"** button.

---

## 8. Recommended MVP Implementation Strategy (Next Phase)

1. **MVP Scope (High Value, Low Risk):**
   - **Step 1:** Extend `/api/auth/register` + `Auth.tsx` to collect `shopkeeper_type`, `area_type`, `business_size`, `has_refrigeration`, and `initial_budget_bdt`.
   - **Step 2:** Build `backend/services/cold_start_service.py` using SQLite cohort aggregation over `OUT001`–`OUT200` (`outlets`, `outlet_products`, `sales`, `products`) with startup/cached cohort summary (`< 0.5s` query) + two-pass budget allocator + perishable cap + transparent labels.
   - **Step 3:** Add `/cold-start-recommendations`, `/starter-assortment/apply`, and `/onboarding/existing-stock` endpoints guarded by `verify_outlet_access`.
   - **Step 4:** Add the two-journey onboarding screen/tab in frontend (`Purchase.tsx` / `Inventory.tsx` / `/onboarding`) allowing one-click catalog setup and clean handoff into Phase 2 sales/forecasting.
2. **Explicitly Defer Beyond MVP:**
   - Do **not** train a separate deep learning/collaborative-filtering recommender when 200 outlets × 260 SKUs is cleanly and transparently solved by hierarchical cohort statistics + constrained optimization.
   - Do **not** claim hyper-local street/thana competition intelligence or real-time nearby store inventory sharing without verified partner data.

---

## 9. Technical Risks & Limitations

| Risk / Limitation | Impact | Mitigation Strategy |
|---|---|---|
| **Synthetic Benchmark Bias** | `OUT001`–`OUT200` reflect synthetic generation assumptions (`methodology.md`), not verified Bangladesh field surveys. | Label every cold-start suggestion explicitly as `"Synthetic Peer Cohort Estimate (Configurable)"`, allow full manual quantity/cost edits, and hand off control to the store's own `Sale` ledger as soon as live sales start. |
| **Sample Size Sparsity in `area_type × business_size`** | Several cells have 0–2 outlets (e.g., `Rural-market` supermarkets, `Premium` micro shops). | Enforce hierarchical cohort fallback (`exact cell` if `N >= 5` -> `area_type` scaled by business size -> global essentials baseline) and disclose cohort sample size `N`. |
| **107d SQLite Window Misses Ramadan / Eid-ul-Fitr** | `bazarbondhu.db` `sales` covers `2026-08-01..2026-11-15` (missing `2026-02-18..2026-03-19` Ramadan/Eid-ul-Fitr present in `DataSets/sales.csv`). | Keep baseline demand derived from non-holiday SQLite days and apply `festival.ts` / `calendar_events.csv` multipliers only as an explicit, toggleable seasonal option (or precompute full 365d seasonal priors from `DataSets/sales.csv` cleanly labelled as synthetic). |
| **Working-Capital Lock-In & Perishability** | Over-recommending slow or short-life perishables wastes a new shopkeeper's limited startup cash. | Prioritize `is_essential_item` staples first, cap perishable coverage at `<= 50%` of `typical_shelf_life_days`, and strictly block refrigerated items when `has_refrigeration == False`. |
| **Missing `preferred_product_categories` in `area_profiles.csv`** | `area_profiles.csv` has an empty `preferred_product_categories` column (`0/200` populated). | Compute category weights directly from actual `sales` × `products` × `outlets` joins instead of relying on the empty CSV column. |
