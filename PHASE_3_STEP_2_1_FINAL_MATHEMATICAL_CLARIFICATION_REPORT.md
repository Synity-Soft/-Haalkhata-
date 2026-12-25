# Haalkhata Phase 3 — Step 2.1: Final Mathematical Clarification Report

**Date:** 2026-12-26  
**Scope:** Resolves the final mathematical clarification distinguishing `conditional_daily_velocity` (median across stocking outlets) from `unconditional_daily_demand_estimate` (arithmetic mean across all cohort outlets including `0` for unstocked outlets), while preserving **Formula A**, **D1–D4**, and **L1–L11** unchanged. Zero application code, schemas, database records, or runtime artifacts were modified or generated.

---

## 1. Issue Identified

`PHASE_3_STEP_2_1_RECONCILIATION_REPORT.md` Section 1 contained the justification sentence:
> `Because dem^uncond_p = pen_p * mean_{i in S_p}(qty_{i,p} / 365)...`

While strictly true if $\text{mean}_{i \in S_p}$ is read literally as a stocking-store mean, referencing a `penetration × velocity` product alongside `conditional_daily_velocity` (which is defined using the **median** among stocking outlets $S_p$, not the mean) risked misleading implementers into assuming `unconditional_daily_demand_estimate` equals `stocking_penetration × conditional_daily_velocity`.

---

## 2. Exact Mathematical Definitions (Non-Interchangeable)

Both metrics use the exclusive 365-day `DataSets/sales.csv` calendar window (`2025-11-16` to `2026-11-15`, $W_{\text{calendar}} = 365.0$, per **D2**) and cohort scale ratio $r_{\text{scale}}$, but apply **distinct estimators over distinct store sets**:

1. **`conditional_daily_velocity` ($\text{vel}^{\text{cond}}_p$) — Median Over Stocking Outlets $S_p$:**
   $$\text{vel}^{\text{cond}}_p = \operatorname{median}_{i \in S_p}\!\left(\frac{\sum \text{quantity\_sold}_{i,p}}{365.0}\right) \times r_{\text{scale}}$$
   - **Estimator & Support:** **Median** across only the $N_{\text{stock}, p} = |S_p|$ cohort stores that stock SKU $p$.
   - **Role:** Used **solely for peer comparison and `Formula A` scoring** (`norm_vel_p`), giving skew-resistant velocity comparison among active stockists.

2. **`unconditional_daily_demand_estimate` ($\text{dem}^{\text{uncond}}_p$) — Arithmetic Mean Over All Cohort Outlets $C$:**
   $$\text{dem}^{\text{uncond}}_p = \left(\frac{1}{N_{\text{cohort}}} \sum_{i \in C} d_{i,p}\right) \times r_{\text{scale}}, \qquad d_{i,p} = \begin{cases} \dfrac{\sum \text{quantity\_sold}_{i,p}}{365.0} & \text{if } i \in S_p \\ 0.0 & \text{if } i \in C \setminus S_p \end{cases}$$
   - **Estimator & Support:** Independent **arithmetic mean** across **all** $N_{\text{cohort}} = |C|$ cohort stores, explicitly assigning `0.0` daily demand to every unstocked store ($i \in C \setminus S_p$) and keeping all zero-sales calendar days in `365.0`.
   - **Role:** Used **solely for estimating opening purchase quantities** ($\hat{D}_{\text{init}}(p) = \text{dem}^{\text{uncond}}_p \cdot \text{effective\_coverage\_days}(p)$), with conservative `1–2` unit baseline fallback for essential SKUs when $N_{\text{stock}, p} < 3$ or $\text{dem}^{\text{uncond}}_p \le 0$.

3. **Non-Interchangeability Statement:**
   $$\text{dem}^{\text{uncond}}_p \neq \text{pen}_p \cdot \text{vel}^{\text{cond}}_p \quad \text{(in general)}$$
   because the **arithmetic mean** across $C$ (with zeroes for unstocked stores) does not equal the **median** across $S_p$ scaled by $\text{pen}_p$. Neither metric should be derived from the other in implementation.

---

## 3. Documents Updated

1. [PHASE_3_STEP_2_1_RECOMMENDATION_METHODOLOGY.md](./PHASE_3_STEP_2_1_RECOMMENDATION_METHODOLOGY.md) — Clarified Section 2 metric table, Section 4.1 (`#4` vs `#5`), and Section 4.2 (`Formula A` justification) to state the independent arithmetic mean definition of `unconditional_daily_demand_estimate` and explicitly note $\text{dem}^{\text{uncond}}_p \neq \text{pen}_p \cdot \text{vel}^{\text{cond}}_p$.
2. [PHASE_3_STEP_2_1_RECONCILIATION_REPORT.md](./PHASE_3_STEP_2_1_RECONCILIATION_REPORT.md) — Removed the `pen_p * mean` identity in Section 1 and stated the independent `median` ($S_p$) vs. `arithmetic mean` ($C$) formulations directly.
3. No changes required to [PHASE_3_STEP_2_1_PRODUCT_DECISIONS.md](./PHASE_3_STEP_2_1_PRODUCT_DECISIONS.md) or [PHASE_3_STEP_2_1_FINAL_REVIEW_REPORT.md](./PHASE_3_STEP_2_1_FINAL_REVIEW_REPORT.md), as Formula A, **D1–D4**, and **L1–L11** remain unchanged.

---

## 4. Consistency Verification

- **Formula A, D1–D4, and L1–L11:** Completely preserved.
- **Compliance:** Zero changes to application code, schemas, `bazarbondhu.db`, or runtime benchmark artifacts.
- **Status:** **ALL MATHEMATICAL DEFINITIONS AND FORMULAS IN PHASE 3 STEP 2.1 ARE NOW COMPLETELY CONSISTENT.**
