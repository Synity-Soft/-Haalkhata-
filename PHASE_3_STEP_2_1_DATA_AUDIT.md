# Haalkhata Phase 3 — Step 2.1: Cold-Start Data & Dhaka Zone Availability Audit

**Audit Date:** 2026-12-26  
**Scope:** Strictly read-only empirical audit of `DataSets/` CSVs, `bazarbondhu.db` SQLite tables, ML artifacts (`ml/`), and Phase 3 Step 1 location models (`backend/locations.py`, `backend/models.py`) to determine data readiness for the **Smart Shop Starter Engine (New Shopkeeper cold-start)**.  
**Zero Modifications Policy:** No application code, API contracts, schemas, or database rows were modified.

---

## 1. Executive Summary of Audit Findings

1. **All 200 Benchmark Outlets Are 100% Synthetic (`OUT001`–`OUT200`):** Generated with fixed random seed `20261116` (`DataSets/README.md`, `DataSets/methodology.md`). All cold-start estimates derived from them must be explicitly labelled as **Synthetic Benchmark Cohort Estimates**, never real-world Bangladesh market surveys.
2. **Dhaka 8-Zone Mapping Is Too Sparse & Cross-Wired for Independent Zone Recommendations:** Only **56 of 200** benchmark outlets (`district == 'Dhaka'`) map to `DHA-01`–`DHA-08`, **`DHA-06` (Mohammadpur Zone) has 0 Dhaka-district matches** (all 5 `"Mohammadpur"` outlets are assigned to `Khulna`, `Cumilla`, `Rajshahi`, `Gazipur`), `DHA-05` has only 3, `DHA-07` has 2, and `25/96` non-Dhaka outlets carry Dhaka neighbourhood names (`Mymensingh + Banani`, `Rangpur + Uttara Sector 4`). Therefore, **`zone_id` MUST serve solely as geographic context**, while assortment and velocity must come from **`area_type` × `business_size` cohorts** (with hierarchical fallback).
3. **True Daily Velocity Must Divide by Calendar Days (Not Active Sales Days):** In the 365-day `DataSets/sales.csv`, stocked `(outlet, product)` pairs sell on a median of only **72 / 365 days** (`293` zero-sales days/year). Using active-day conditional mean (`qty / active_days`, median `5.49/day`) overestimates unconditional calendar velocity (`qty / 365`, median `0.90/day`) by **~6.1×**.
4. **Synthetic Batches & Cold-Chain Anomalies Require Explicit Business Guards:**
   - Benchmark outlets with `has_refrigeration = False` contain **269 `outlet_products` links for `Chilled` SKUs**. The recommender must filter `storage_type == "Chilled"` (`28` SKUs) when `has_refrigeration == False`.
   - `inventory_batches` reflect large synthetic quarterly/monthly bulk orders (`initial_quantity` mean `135.3`), leaving **2,299,169 units expired (`49,406` batches)** plus **112,898 expired-but-`In stock` units**. Batch stock quantities must **never** be used as starter demand estimates.

---

## 2. Dataset & Table Inventory

### 2.1 Authoritative SQLite (`bazarbondhu.db`) vs. `DataSets/` CSVs

| Source | Record Count | Coverage & Key Notes |
|---|---|---|
| `outlets` / `outlets.csv` | **225** DB / **200** CSV | `OUT001`–`OUT200` benchmark stores + 25 demo/test user outlets in DB. CSV contains extra columns not in SQLite (`socioeconomic_segment`, `average_transaction_value_bdt`, `average_monthly_revenue_bdt`, `average_restock_frequency_days`, `supplier_count`, lat/lng). |
| `products` / `products.csv` | **260** DB & CSV | **25** categories, **7** physical units, **84** `is_essential_item = True` SKUs. CSV contains extra metadata (`minimum_margin_percentage`, `demand_volatility`, `seasonal_sensitivity`, `product_popularity`) not in SQLite `products`. |
| `outlet_products` / CSV | **13,432** DB / **13,256** CSV | Benchmark stores hold 13,256 active pair definitions (`Micro` avg `37.8` SKUs -> `Large supermarket` avg `126.4` SKUs). Includes `selling_price_poisha`, `purchase_cost_poisha`, `reorder_point`, `minimum_stock_level`, `maximum_stock_level`, `average_daily_demand`. |
| `sales` / `DataSets/sales.csv` | **246,534** DB / **834,819** CSV | DB (`OUT001`–`OUT200` = `243,318`) covers **107 days** (`2026-08-01`..`2026-11-15`); CSV covers **365 days** (`2025-11-16`..`2026-11-15`). `834,819` rows == `834,819` distinct `transaction_id`s (1:1 daily outlet-product-batch line aggregates, NOT multi-item baskets). |
| `inventory_batches` / CSV | **81,288** DB / **80,216** CSV | Granular batch stock; shows heavy synthetic expiry accumulation (`49,406` expired batches). |
| `wastage_records` / CSV | **3,269** DB / **3,237** CSV | `1,647` `Spoilage` records (`3,419` units) + `1,590` `Unsold seasonal stock` records (`4,465` units) across `OUT001`–`OUT200`. |
| `suppliers` / `purchase_order_items` | **120** / **53,024** CSV | `suppliers.csv` uses `"Fictional business contact"`; `minimum_order_value_bdt` `1,000–20,000` (median `5,000`); `quantity_ordered` median `117` (3–1,190). |
| `area_profiles.csv` | **200** CSV only | Not loaded into SQLite; `preferred_product_categories` column is **empty in all 200/200 rows**. |
| `calendar_events.csv` | **10** CSV only | Synthetic 2025–2026 seasonal/festival windows (Ramadan, Eid-ul-Fitr, Eid-ul-Adha, Pohela Boishakh, Durga Puja, Winter/Summer/Monsoon, University break, Payday). |

---

## 3. Detailed Component Audits

### A. Product Catalog (`products` / `products.csv`)
- **Totals & Completeness:** `260` SKUs across `25` categories. `0` missing `product_name_bn`, `0` missing `brand`, `0` cost `>=` selling price anomalies.
- **Pricing & Margins:** Cost < selling price across 100% of SKUs; gross margin `(sell - cost) / sell` ranges **10.4% to 40.0%** (median **20.0%**).
- **Physical Units (`7` distinct):** `kg` (`105`), `packet` (`75`), `litre` (`21`), `bottle` (`20`), `piece` (`19`), `box` (`13`), `dozen` (`7`).
- **Storage & Perishability:**
  - `storage_type`: **`Ambient` (`232` SKUs)** vs **`Chilled` (`28` SKUs)** (`Dairy products`: 7, `Meat and poultry`: 7, `Fish and frozen foods`: 7, `Fruits`: 7).
  - `perishable_status`: `Non-perishable` (`190` SKUs) vs `Perishable` (`70` SKUs).
  - `typical_shelf_life_days`: **min `2` days**, **median `365` days**, **max `730` days**.
- **Essential Priority (`is_essential_item`):** **`84` SKUs** (`True`) spanning **6 staple categories** (`Rice and grains`, `Lentils and pulses`, `Cooking oil`, `Flour and baking ingredients`, `Sugar and salt`, `Eggs`), representing **33.3%** of `outlet_products` rows (`4,414 / 13,256`) yet driving **49.7%** of total unit volume (`960,937 / 1,932,163` units in SQLite) with **2× higher mean velocity** (`2.035` vs `1.045 units/day`).
- **Catalog Gaps:** No `minimum_order_quantity` (MOQ) per SKU; `minimum_margin_percentage`, `demand_volatility`, `seasonal_sensitivity`, `product_popularity` exist in `products.csv` only (not persisted in SQLite `products` table).

### B. Sales Dataset (`DataSets/sales.csv` & SQLite `sales`)
- **Scale & Granularity:** `834,819` CSV rows over `365` consecutive days (`2025-11-16`..`2026-11-15`), `243,318` benchmark rows in SQLite over `107` days (`2026-08-01`..`2026-11-15`). Every row has a unique `transaction_id`, confirming **daily outlet-product-batch line aggregates**, not customer-level checkout baskets.
- **Quantity Distribution & Data Hygiene:** `quantity_sold`: min `1`, p50 `5`, p90 `18`, p99 `40`, max `76`. Zero rows have `quantity_sold <= 0` or `unit_selling_price_bdt <= 0`. `334,070` lines (`40.0%`) carry `discount_percentage > 0`.
- **Zero-Sales Days & Active-Day Bias:**
  - Across `13,256` registered `(outlet, product)` pairs, `13,254` recorded >=1 sale over 365 days.
  - Active sales days per pair: min `1`, **p25 `65`**, **median `72`**, **p75 `77`**, max `92` (median **293 zero-sales days/year**).
  - Realized calendar daily rate (`qty / 365`): p25 `0.370`, **median `0.901`**, p90 `3.386`, max `8.570` units/day.
  - Conditional active-day rate (`qty / active_days`): **median `5.493`**, max `46.687` units/day (**~6.1× higher**, dangerous for starter sizing).
- **Important SQLite Window Limitation:** SQLite `sales` (`2026-08-01`..`2026-11-15`, 107 days) excludes **Ramadan (`2026-02-18..03-19`), Eid-ul-Fitr (`03-19..03-23`), Pohela Boishakh (`04-14`), and Eid-ul-Adha (`05-26..05-31`)**. Baseline SQLite demand reflects post-monsoon/autumn non-Eid demand (plus `Durga Puja` Oct 20–21).
- **Realized Sales vs Catalog Priors:** In `OUT001`, catalog `average_daily_demand` (e.g. `1.078`, `0.837`) is frequently higher than realized SQLite 107d daily sales (`0.243`, `0.075`) due to synthetic batch stockouts/truncation.

### C. Outlet & Business Profile Dataset (`outlets` / `outlets.csv`)
- **9 `area_type` Market Environments (`OUT001`–`OUT200`):** `Middle-income residential` (35), `Lower-income / dense urban residential` (30), `Garment / industrial worker areas` (25), `Commercial / office areas` (20), `Mixed-income urban neighbourhoods` (20), `Premium / affluent residential` (20), `Semi-urban / small-town markets` (20), `University / student areas` (20), `Rural-market or peri-urban areas` (10).
- **5 `(outlet_type, business_size)` Profiles & 7-Day Realized COGS Benchmarks (SQLite 107d):**

| `outlet_type` | `business_size` | Outlets (`N`) | Avg Stocked SKUs | Avg 7d Realized COGS (BDT) | Min–Max 7d COGS (BDT) |
|---|---|---:|---:|---:|---:|
| Grocery shop | `Micro` | 50 | 37.8 | ৳15,424.29 | ৳8,428.62 – ৳26,247.96 |
| Grocery shop | `Small` | 72 | 51.1 | ৳43,526.61 | ৳23,506.43 – ৳79,706.56 |
| Grocery store | `Medium` | 50 | 80.0 | ৳62,377.68 | ৳37,159.91 – ৳97,658.01 |
| Supermarket | `Large supermarket` | 24 | 126.4 | ৳322,264.52 | ৳249,899.02 – ৳467,075.00 |
| Supermarket | `Premium supermarket` | 4 | 124.5 | ৳324,111.27 | ৳302,443.71 – ৳339,184.79 |

- **Matrix Sparsity (`area_type × business_size`):** Out of 45 theoretical cells (`9 × 5`), **9 cells have 0 outlets** (e.g., `Rural-market` has 0 Large/Premium supermarkets; `Premium / affluent residential` has 0 Micro) and **10 cells have only 1–4 outlets** (`Commercial + Micro` = 2; `Premium + Small` = 2; `Lower-income + Large` = 1). A minimum peer threshold (`N >= 5`) with hierarchical fallback is mandatory.
- **Refrigeration Availability:** `141` benchmark outlets (`70.5%`) have `has_refrigeration = True`, `59` (`29.5%`) have `False` — yet synthetic seeding placed **269 `Chilled` SKU assignments** inside `has_refrigeration = False` stores.

### D. Inventory & Batch Data (`inventory_batches`, `wastage_records`)
- **Total Volume & Excess Expiry:** Across `OUT001`–`OUT200`, `1,932,163` units were sold over 107 days while `1,916,193` units remain `In stock` (`30,613` batches) and `2,299,169` units sit in `Expired` batches (`49,406` batches), plus `112,898` units in `1,786` batches still labelled `In stock` despite `expiry_date < 2026-11-16`.
- **Wastage Value:** `৳407,080.63` lost across `Perishable` SKUs (`3,419` units) and `৳568,850.39` across `Non-perishable` seasonal leftovers (`4,465` units).
- **Conclusion:** Inventory batch quantities represent synthetic quarterly/monthly bulk restocking, **not consumer demand**. Starter quantities must be driven by **realized sales velocity capped by shelf life**, never batch `initial_quantity`.

### E. Dataset Provenance
- **Source:** Synthetic data generated programmatically (`random seed 20261116`), per `DataSets/README.md` & `DataSets/methodology.md`.
- **Impact:** Cannot claim real-world neighbourhood accuracy or live competitor intelligence; must surface `"synthetic_benchmark_cohort"` provenance transparently in UI & API responses.

---

## 4. Dhaka Eight-Zone Availability Audit

Evaluating how `OUT001`–`OUT200` map to Haalkhata's 8 Dhaka Pilot Zones (`DHA-01`–`DHA-08` from `backend/locations.py`):

| Zone ID | Zone Name | Pilot Areas | Dhaka-District Benchmark Outlets (`N`) | Benchmark `area_type` Spread Inside Mapped Rows | Statistically Defensible for Independent Zone Prediction? |
|---|---|---|---:|---|---|
| `DHA-01` | Central Dhaka | Dhanmondi, Kalabagan, New Market | **10** (all `Dhanmondi`) | `Middle-income`: 10 | **No** (`Kalabagan`/`New Market` 0; single `area_type`) |
| `DHA-02` | North Dhaka | Uttara, Airport, Khilkhet | **7** (`Uttara`: 5, `Uttara Sector 4`: 2) | `Middle-income`: 5, `Premium`: 2 | **No** (`Airport`/`Khilkhet` 0; `N=7`) |
| `DHA-03` | Gulshan Zone | Gulshan, Banani, Baridhara | **11** (`Banani`: 5, `Baridhara`: 4, `Gulshan`: 2) | `Premium`: 11 | **No** (single `area_type` only) |
| `DHA-04` | Mirpur Zone | Mirpur 1–14, Pallabi | **12** (`Mirpur 10`: 7, `Pallabi`: 5) | `Middle-income`: 7, `Lower-income`: 5 | **No** (only 2 `area_type`s) |
| `DHA-05` | Old Dhaka | Chawkbazar, Lalbagh, Bangshal | **3** (`Chawkbazar`: 3) | `University`: 3 | **No** (`N=3`; misclassified as student area; `4` more say generic `"Old Dhaka"`) |
| `DHA-06` | Mohammadpur Zone | Mohammadpur, Adabor | **0** | None (`5` `"Mohammadpur"` rows exist under Khulna/Cumilla/Rajshahi/Gazipur!) | **No** (`N=0`) |
| `DHA-07` | East Dhaka | Badda, Rampura, Aftabnagar | **2** (`Badda`: 2) | `Mixed-income`: 2 | **No** (`N=2`) |
| `DHA-08` | South-East Dhaka | Jatrabari, Demra, Shyampur | **11** (`Jatrabari`: 6, `Demra`: 5) | `Lower-income`: 11 | **No** (single `area_type`) |
| **Unmapped (`district='Dhaka'`)** | — | 19 other neighbourhoods (`Motijheel`, `Paltan`, `Kamrangirchar`, `Old Dhaka`, plus mislabelled non-Dhaka cities `Agrabad`, `Zindabazar`, etc.) | **48** | Mixed | N/A |

### Geographic Data Quality & Decision
- **56 / 104** `district == 'Dhaka'` outlets map to a pilot zone; **48 / 104** do not (including mislabelled Sylhet/Chattogram/Khulna/Barishal/Cumilla/Gazipur neighbourhoods placed under `district='Dhaka'`).
- **25 / 96** *non-Dhaka* outlets carry Dhaka neighbourhood names (including all 5 `"Mohammadpur"` rows and `Banani` in `Mymensingh`).
- **Audit Rule:** Even for `DHA-01`–`DHA-08` where 10–12 Dhaka rows exist, each zone covers only **1–2 `area_type`s** and zero cross-scale coverage. Neighbourhood-level recommendations (`1–10` outlets) are likewise statistically unsupported.
- **Architectural Recommendation:** Keep `zone_id` (`DHA-01`–`DHA-08`) strictly as **geographic pilot context** (and future Phase 4 telemetry stratification once real Dhaka stores onboard), while deriving starter assortments and velocity estimates from **`area_type` × `business_size` cohorts** (10–35 outlets per `area_type`, 4–72 per `business_size`).
