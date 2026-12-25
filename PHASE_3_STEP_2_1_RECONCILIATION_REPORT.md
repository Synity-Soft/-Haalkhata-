# Haalkhata Phase 3 — Step 2.1: Final Specification Reconciliation Report

**Date:** 2026-12-26  
**Scope:** Reconciles the final two mathematical inconsistencies prior to Step 2.2A implementation while keeping **D1–D4** and **L1–L11** intact. Zero application source code, database schemas, database rows, or runtime benchmark artifacts were modified or generated.

---

## 1. Reconciliation #1: Demand Metric Separation Between Scoring & Quantity Sizing

### Issue Identified
`PHASE_3_STEP_2_1_RECOMMENDATION_METHODOLOGY.md` defined both `conditional_daily_velocity` ($\text{vel}^{\text{cond}}_p$) and `unconditional_daily_demand_estimate` ($\text{dem}^{\text{uncond}}_p$), yet Section 5 still used `conditional_daily_velocity` inside initial purchase quantity estimation $\hat{D}_{\text{init}}(p)$.

### Mathematical Resolution
1. **Scoring & Peer Comparison (`Formula A` — Unchanged):**
   $$\text{Score}(p) = 0.45 \cdot \text{pen}_p + 0.30 \cdot \text{norm\_vel}_p + 0.20 \cdot \text{ess}_p + 0.05 \cdot \text{shelf\_safety}_p$$
   with $\text{norm\_vel}_p = \min\!\big(1.0,\ \text{vel}^{\text{cond}}_p / \text{cohort\_p90\_vel}\big)$.
   - **Justification for Keeping Formula A Unchanged:** `Formula A` already includes stocking penetration ($\text{pen}_p = N_{\text{stock}, p} / N_{\text{cohort}}$) as its `0.45` term and uses the **median** among stocking stores ($\text{vel}^{\text{cond}}_p = \operatorname{median}_{i \in S_p}(\text{qty}_{i,p}/365.0) \times r_{\text{scale}}$) for `norm_vel_p` to measure skew-resistant velocity *given stocking*. Independently, $\text{dem}^{\text{uncond}}_p = \big(\frac{1}{N_{\text{cohort}}}\sum_{i \in C}(\text{qty}_{i,p}/365.0)\big) \times r_{\text{scale}}$ computes the cohort-wide **arithmetic mean** across all $N_{\text{cohort}}$ stores (assigning `0.0` to unstocked outlets $i \in C \setminus S_p$). These two statistics use different estimators (`median` over $S_p$ vs. `arithmetic mean` over $C$) and are **not** interchangeable ($\text{dem}^{\text{uncond}}_p \neq \text{pen}_p \cdot \text{vel}^{\text{cond}}_p$). Keeping $\text{vel}^{\text{cond}}_p$ in `Formula A` separates peer velocity when stocked from adoption breadth ($\text{pen}_p$) without altering the approved scoring formula.
2. **Opening Purchase Quantity Sizing (Section 5 Revised):**
   - Uses **`unconditional_daily_demand_estimate`** ($\text{dem}^{\text{uncond}}_p$):
     $$\hat{D}_{\text{init}}(p) = \text{dem}^{\text{uncond}}_p \cdot \text{effective\_coverage\_days}(p), \qquad Q_{\text{init}}(p) = \max\!\big(1,\ \min\big(Q_{\text{cap}}(\text{size}),\ \lceil \hat{D}_{\text{init}}(p) \rceil\big)\big)$$
   - Naturally tempers Day-1 stock levels below established full-penetration peer rates to limit initial overstocking risk.
3. **Zero / Insufficient Peer Demand Fallback:**
   - **Non-essential SKUs:** Excluded when `product_stocking_outlet_count < 3` or $\text{dem}^{\text{uncond}}_p \le 0$.
   - **Essential SKUs (`is_essential_item == True`):** Retain a conservative **`1–2` unit baseline** (`1` unit if `effective_coverage_days == 1` or high unit cost; `2` units if `effective_coverage_days >= 2` and budget allows) with `demand_confidence = "INSUFFICIENT_PEER_DEMAND_FALLBACK"` and explicit warning.
4. **API Field Naming Clarity (`StarterProductRecommendation`):**
   - Separates `peer_conditional_daily_velocity` (*peer comparison rate among stocking stores*) from `expected_new_shop_daily_demand` (*unconditional cohort demand rate used to calculate opening quantity*).

---

## 2. Reconciliation #2: Perishable Shelf-Life Safety (`Strictly < 0.5 * shelf_life`)

### Issue Identified
The previous formula `max(1, floor(0.5 * typical_shelf_life_days))` allowed `effective_coverage_days` to reach exactly `50%` of shelf life for even numbers such as $S = 2$ (`max(1, floor(1.0)) = 1 == 0.5 * 2`) and $S = 4$ (`floor(2.0) = 2 == 0.5 * 4`), and allowed missing/`<= 0` shelf lives to fall back to `1` day.

### Mathematical Resolution
1. **Strict Half-Shelf-Life Cap Formula:**
   $$\text{safe\_whole\_days\_cap}(S) = \left\lfloor \frac{S - 1}{2} \right\rfloor = \lceil 0.5 \cdot S \rceil - 1$$
   **Proof:** Every integer $c \le \lfloor (S - 1)/2 \rfloor$ satisfies $2c \le S - 1 < S \implies c < 0.5 \cdot S$ strictly.
2. **Exclusion & Manual Review Guards:**
   - **Missing / Invalid Shelf Life (`None` or `S <= 0`):** Excluded from automatic recommendation and flagged in `manual_review_items` (`0` catalog SKUs affected currently; defensive guard required).
   - **Insufficient Safe Whole-Day Coverage (`safe_whole_days_cap(S) < 1`, i.e., $S \in \{1, 2\}$):** Excluded from automatic opening basket and surfaced in `manual_review_items` for same-day manual ordering. In `DataSets/products.csv` (`70` perishables), this cleanly excludes all `7` `Tilapia fish` SKUs (`S = 2`, where `floor((2-1)/2) = 0`), while preserving all `7` perishable essential `Eggs` SKUs (`S = 21`, capped at `min(5, 10) = 5 < 10.5`).
3. **Complete Agreement Across Formula & Worked Examples:**
   - $S = 2$ (`7` SKUs): `0 < 1` -> Excluded + manual review
   - $S = 3$ (`7` SKUs): `min(5, 1) = 1 < 1.5` (`33.3%`)
   - $S = 4$ *(edge case)*: `min(5, 1) = 1 < 2.0` (`25.0%`)
   - $S = 5$ (`21` SKUs): `min(5, 2) = 2 < 2.5` (`40.0%`)
   - $S = 7$ (`7` SKUs): `min(5, 3) = 3 < 3.5` (`42.9%`)
   - $S = 20$ (`7` SKUs): `min(5, 9) = 5 < 10.0` (`25.0%`)
   - $S = 21$ (`7` essential `Eggs` SKUs): `min(5, 10) = 5 < 10.5` (`23.8%`)
   - $S = 30$ (`14` SKUs): `min(5, 14) = 5 < 15.0` (`16.7%`)

---

## 3. Documents Updated

1. [PHASE_3_STEP_2_1_RECOMMENDATION_METHODOLOGY.md](./PHASE_3_STEP_2_1_RECOMMENDATION_METHODOLOGY.md) — Revised Section 1 (`L6`), Section 4.1/4.2, Section 5 (`effective_coverage_days` & `Q_init`), and Section 7 (`StarterProductRecommendation` + `manual_review_items`).
2. [PHASE_3_STEP_2_1_PRODUCT_DECISIONS.md](./PHASE_3_STEP_2_1_PRODUCT_DECISIONS.md) — Aligned `L6` and `D1` formula references to `floor((typical_shelf_life_days - 1) / 2)`.
3. [PHASE_3_STEP_2_1_FINAL_REVIEW_REPORT.md](./PHASE_3_STEP_2_1_FINAL_REVIEW_REPORT.md) — Aligned `D1`, `L4`, Section 3 summary, and referenced this reconciliation report.

---

## 4. Remaining Limitations & Readiness Verdict

- **Remaining Limitations:** Unchanged from [PHASE_3_STEP_2_1_FINAL_REVIEW_REPORT.md](./PHASE_3_STEP_2_1_FINAL_REVIEW_REPORT.md#L64-L71) (100% synthetic 365-day corpus, `Premium supermarket` `N = 4` low-sample pooling, disabled seasonal uplift `L11`, unit wholesale prices vs. bulk sack MOQs, product purchasing scope only, precomputed artifact deferred to Step 2.2).
- **Compliance Verified:** Zero edits to application source code, database schemas, `bazarbondhu.db` rows, Phase 2 logic, or runtime artifacts.
- **Readiness Verdict:** **MATHEMATICALLY CONSISTENT AND READY FOR STEP 2.2A IMPLEMENTATION.**
