"""
Haalkhata Phase 3 — Step 2.2A: Cold-Start Smart Shop Starter Recommendation Engine
===================================================================================

Pure, read-only recommendation engine producing opening grocery assortment,
purchase quantities, and purchasing budget allocation for New Shopkeepers using
the precomputed 365-day synthetic benchmark artifact (2025-11-16..2026-11-15).

Strict Invariants (L1–L11) & Approved Product Decisions (D1–D4):
- L1: Dhaka zone_id / neighbourhood kept strictly geographic (location_context only).
- L2: Hierarchical area_type x business_size cohort fallback (MIN_COHORT_OUTLETS=5)
      with explicit pooling + low-sample notice for Premium supermarket (global N=4).
- L3: Benchmark corpus restricted strictly to OUT001..OUT200 from DataSets CSVs.
- L4: Separate cohort_outlet_count, product_stocking_outlet_count, stocking_penetration,
      conditional_daily_velocity (median across stocking stores S_p -> scoring only), and
      unconditional_daily_demand_estimate (arithmetic mean across all cohort stores C
      with 0.0 assigned to unstocked stores -> initial quantity sizing only). Never
      derive one metric from the other; always use 365.0 calendar days.
- L5: Exclusive 365-day CSV benchmark artifact (D2); zero SQLite 107d mixing.
- L6: Hard has_refrigeration exclusion for Chilled SKUs + strict half-shelf-life cap
      floor((S - 1) / 2); perishables with missing/invalid shelf life or S <= 2 excluded
      and surfaced in manual_review_items.
- L7: Never uses synthetic inventory_batches as demand evidence.
- L8: Never writes synthetic demand to OutletProduct.average_daily_demand or fake Sales.
- L9: Integer-poisha budget ceiling (spent <= budget), invalid cost exclusion, explicit
      adequacy/incomplete-basket states, and purchasing-budget scope disclosure.
- L10: Read-only recommendation generation only; zero InventoryBatch or DB writes.
- L11: Seasonal uplift strictly disabled (seasonal_uplift_applied = False).
"""

from __future__ import annotations

import hashlib
import json
import math
from dataclasses import dataclass, field, asdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from backend.locations import (
    BENCHMARK_AREA_TYPES,
    VALID_BUSINESS_SIZES,
    resolve_dhaka_zone,
    validate_zone_neighbourhood,
)

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_ARTIFACT_PATH = PROJECT_ROOT / "backend" / "artifacts" / "cold_start_benchmark_365d.json"
DEFAULT_MANIFEST_PATH = PROJECT_ROOT / "backend" / "artifacts" / "cold_start_benchmark_365d.manifest.json"

MIN_COHORT_OUTLETS = 5
DEFAULT_BASE_COVERAGE_DAYS = 5  # D1 approved
MIN_SAFE_COVERAGE_DAYS = 3
MAX_SAFE_COVERAGE_DAYS = 14
TIER2_SCALE_MIN = 0.25
TIER2_SCALE_MAX = 4.0

PASS_1_MAX_PER_SUBCATEGORY = 1  # D3 approved
PASS_2_MAX_PER_SUBCATEGORY = 2  # D3 approved

CORE_ESSENTIAL_CATEGORIES: Tuple[str, ...] = (
    "Rice and grains",
    "Lentils and pulses",
    "Cooking oil",
    "Flour and baking ingredients",
    "Sugar and salt",
    "Eggs",
)

Q_CAP_BY_SIZE: Dict[str, int] = {
    "Micro": 25,
    "Small": 35,
    "Medium": 50,
    "Large supermarket": 100,
    "Premium supermarket": 100,
}

MAX_SKUS_BY_SIZE: Dict[str, int] = {
    "Micro": 35,
    "Small": 50,
    "Medium": 75,
    "Large supermarket": 120,
    "Premium supermarket": 120,
}

# Editable 5-day product purchasing budget suggestions derived from 365-day CSV 5d COGS medians (D4)
EDITABLE_BUDGET_SUGGESTIONS_BDT: Dict[str, float] = {
    "Micro": 11000.0,
    "Small": 30000.0,
    "Medium": 43500.0,
    "Large supermarket": 230000.0,
    "Premium supermarket": 230000.0,
}

BUDGET_SCOPE_NOTICE = (
    "Initial product purchasing budget only — covers opening grocery merchandise cost and "
    "does NOT represent total business startup cost (excludes shop rent, advance deposits, "
    "shelving/racks, refrigeration hardware, licensing, and reserve cash)."
)

PROVENANCE_NOTICE = (
    "Synthetic benchmark cohort estimates derived exclusively from 200 synthetic stores "
    "(OUT001–OUT200, DataSets/sales.csv 2025-11-16 to 2026-11-15). These peer averages are "
    "distinct from actual outlet sales, live Phase 2 demand forecasts, and received stock."
)


class ColdStartValidationError(ValueError):
    """Raised when required cold-start request inputs fail strict validation."""


class BenchmarkArtifactError(RuntimeError):
    """Raised when the precomputed 365-day benchmark artifact is missing or corrupt."""


@dataclass(frozen=True)
class ColdStartRequest:
    area_type: Optional[str]
    business_size: str
    has_refrigeration: bool
    initial_product_budget_bdt: Optional[float]
    budget_confirmed: bool = False
    base_coverage_days: int = DEFAULT_BASE_COVERAGE_DAYS
    # Geographic pilot context ONLY (never used in cohort lookup, scoring, or sizing)
    zone_id: Optional[str] = None
    neighbourhood: Optional[str] = None


@dataclass
class ManualReviewItem:
    product_id: str
    product_name: str
    product_name_bn: str
    category: str
    subcategory: str
    perishable_status: str
    typical_shelf_life_days: Optional[int]
    storage_type: str
    exclusion_code: str
    reason: str


@dataclass
class StarterProductRecommendation:
    product_id: str
    product_name: str
    product_name_bn: str
    category: str
    subcategory: str
    is_essential_item: bool
    priority_tier: str  # "ESSENTIAL_CORE" | "HIGH_TURNOVER_EXPANSION"
    cohort_outlet_count: int
    product_stocking_outlet_count: int
    stocking_penetration_pct: float
    peer_conditional_daily_velocity: float
    expected_new_shop_daily_demand: float
    demand_confidence: str  # "COHORT_ESTIMATE" | "INSUFFICIENT_PEER_DEMAND_FALLBACK"
    score: float
    suggested_coverage_days: int
    recommended_initial_qty: int
    unit: str
    estimated_unit_cost_bdt: float
    estimated_total_cost_bdt: float
    estimated_unit_cost_poisha: int
    estimated_total_cost_poisha: int
    perishable_status: str
    typical_shelf_life_days: int
    storage_type: str
    storage_warning: Optional[str]
    explanation: str
    data_provenance: str = "synthetic_benchmark_cohort"


@dataclass
class EditableBudgetSuggestion:
    business_size: str
    suggested_product_budget_bdt: float
    requires_explicit_confirmation: bool = True
    is_editable: bool = True
    scope_notice: str = BUDGET_SCOPE_NOTICE
    basis: str = "365d synthetic benchmark 5-day COGS median (2025-11-16..2026-11-15)"


@dataclass
class ColdStartRecommendationResult:
    location_context: Dict[str, Any]
    matching_profile: Dict[str, Any]
    benchmark_source: Dict[str, Any]
    budget_summary: Dict[str, Any]
    items: List[StarterProductRecommendation] = field(default_factory=list)
    manual_review_items: List[ManualReviewItem] = field(default_factory=list)
    warnings: List[str] = field(default_factory=list)
    data_provenance: str = "synthetic_benchmark_cohort"
    seasonal_uplift_applied: bool = False
    budget_scope_notice: str = BUDGET_SCOPE_NOTICE
    provenance_notice: str = PROVENANCE_NOTICE

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


def compute_strict_perishable_cap(typical_shelf_life_days: Optional[int]) -> Optional[int]:
    """
    Strictly < 0.5 * typical_shelf_life_days integer ceiling: floor((S - 1) / 2).
    Returns None when shelf life is missing or invalid (<= 0).
    Returns 0 when S in {1, 2} (insufficient whole-day safe coverage).
    """
    if typical_shelf_life_days is None or typical_shelf_life_days <= 0:
        return None
    return (typical_shelf_life_days - 1) // 2


def _deterministic_p90(values: List[float]) -> float:
    """Linear-interpolated 90th percentile over sorted positive/non-negative values."""
    if not values:
        return 0.0
    s = sorted(values)
    n = len(s)
    if n == 1:
        return float(s[0])
    pos = 0.9 * (n - 1)
    lo = int(math.floor(pos))
    hi = int(math.ceil(pos))
    if lo == hi:
        return float(s[lo])
    frac = pos - lo
    return float(s[lo]) + frac * (float(s[hi]) - float(s[lo]))


def _canonical_area_type(raw_area_type: Optional[str]) -> Optional[str]:
    if raw_area_type is None:
        return None
    clean = str(raw_area_type).strip()
    if not clean or clean.lower() == "mixed":
        return None
    for area in BENCHMARK_AREA_TYPES:
        if clean.lower() == area.lower():
            return area
    raise ColdStartValidationError(
        f"Unsupported area_type '{raw_area_type}'. Expected one of: {', '.join(BENCHMARK_AREA_TYPES)} or 'mixed'."
    )


def _canonical_business_size(raw_size: Optional[str]) -> str:
    if raw_size is None or not str(raw_size).strip():
        raise ColdStartValidationError("business_size is required for cold-start recommendations.")
    clean = str(raw_size).strip()
    for sz in VALID_BUSINESS_SIZES:
        if clean.lower() == sz.lower():
            return sz
    raise ColdStartValidationError(
        f"Unsupported business_size '{raw_size}'. Expected one of: {', '.join(VALID_BUSINESS_SIZES)}."
    )


def _validate_positive_budget(budget_bdt: Optional[float], budget_confirmed: bool, business_size: str) -> int:
    suggestion = get_editable_budget_suggestion(business_size)
    if not budget_confirmed:
        raise ColdStartValidationError(
            f"Explicit shopkeeper confirmation of the initial product purchasing budget is required "
            f"(budget_confirmed=true). Suggested editable 5-day product budget for {business_size}: "
            f"BDT {suggestion.suggested_product_budget_bdt:,.0f}. Note: initial product purchasing capital only."
        )
    if budget_bdt is None or not math.isfinite(budget_bdt) or budget_bdt <= 0:
        raise ColdStartValidationError(
            "Confirmed initial_product_budget_bdt must be a finite value greater than 0 BDT."
        )
    budget_poisha = int(round(float(budget_bdt) * 100))
    if budget_poisha <= 0:
        raise ColdStartValidationError("Confirmed initial_product_budget_bdt must be at least 1 poisha.")
    return budget_poisha


def get_editable_budget_suggestion(business_size: str) -> EditableBudgetSuggestion:
    """Return editable non-binding 5-day product purchasing suggestion for a business size (D4)."""
    canonical_size = _canonical_business_size(business_size)
    return EditableBudgetSuggestion(
        business_size=canonical_size,
        suggested_product_budget_bdt=EDITABLE_BUDGET_SUGGESTIONS_BDT[canonical_size],
    )


_ARTIFACT_CACHE: Dict[Tuple[Path, Optional[Path]], Dict[str, Any]] = {}


def load_benchmark_artifact(
    artifact_path: Path = DEFAULT_ARTIFACT_PATH,
    manifest_path: Optional[Path] = DEFAULT_MANIFEST_PATH,
    use_cache: bool = True,
) -> Dict[str, Any]:
    """
    Load and verify the precomputed 365-day benchmark artifact.
    When manifest_path is supplied (non-None), verification fails closed on
    missing manifest, invalid JSON, missing/malformed SHA-256, or digest mismatch.
    """
    resolved_artifact = artifact_path.resolve()
    resolved_manifest = manifest_path.resolve() if manifest_path is not None else None
    cache_key = (resolved_artifact, resolved_manifest)

    if use_cache and cache_key in _ARTIFACT_CACHE:
        return _ARTIFACT_CACHE[cache_key]

    if not resolved_artifact.is_file():
        raise BenchmarkArtifactError(f"Benchmark artifact not found at {resolved_artifact}")

    raw_text = resolved_artifact.read_text(encoding="utf-8")

    if resolved_manifest is not None:
        if not resolved_manifest.is_file():
            raise BenchmarkArtifactError(
                f"Benchmark manifest not found at {resolved_manifest}"
            )
        try:
            manifest = json.loads(resolved_manifest.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError) as exc:
            raise BenchmarkArtifactError(
                f"Invalid benchmark manifest JSON at {resolved_manifest}: {exc}"
            ) from exc

        if not isinstance(manifest, dict):
            raise BenchmarkArtifactError("Benchmark manifest root must be a JSON object.")

        expected_sha = manifest.get("artifact_file_sha256")
        if (
            not isinstance(expected_sha, str)
            or len(expected_sha.strip()) != 64
            or any(ch not in "0123456789abcdefABCDEF" for ch in expected_sha.strip())
        ):
            raise BenchmarkArtifactError(
                "Benchmark manifest missing valid 64-char hex artifact_file_sha256."
            )

        actual_file_sha = hashlib.sha256(raw_text.encode("utf-8")).hexdigest()
        if actual_file_sha != expected_sha.strip().lower():
            raise BenchmarkArtifactError(
                f"Benchmark artifact checksum mismatch: expected {expected_sha.strip().lower()}, got {actual_file_sha}"
            )

    try:
        artifact = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        raise BenchmarkArtifactError(f"Invalid benchmark artifact JSON at {resolved_artifact}: {exc}") from exc

    if artifact.get("metadata", {}).get("calendar_days") != 365:
        raise BenchmarkArtifactError("Invalid benchmark artifact: expected exclusive 365-day calendar window.")

    if use_cache:
        _ARTIFACT_CACHE[cache_key] = artifact
    return artifact


def _resolve_cohort(
    artifact: Dict[str, Any],
    area_type: Optional[str],
    business_size: str,
) -> Dict[str, Any]:
    """
    4-tier hierarchical cohort matching enforcing MIN_COHORT_OUTLETS=5 and
    transparent Premium supermarket (global N=4 < 5) supermarket pooling.
    """
    cohorts = artifact["cohorts"]
    exact_cells = cohorts["exact_cells"]
    by_area = cohorts["by_area_type"]
    by_size = cohorts["by_business_size"]
    pooled_supermarket = cohorts["pooled_supermarket"]

    target_cell_count: Optional[int] = None
    if area_type is not None:
        cell_key = f"{area_type}||{business_size}"
        cell = exact_cells[cell_key]
        target_cell_count = int(cell["cohort_outlet_count"])

        # Tier 1: Exact peer cohort if N >= 5
        if target_cell_count >= MIN_COHORT_OUTLETS:
            return {
                "cohort_tier": "TIER_1_EXACT_PEER",
                "target_cell_outlet_count": target_cell_count,
                "cohort_outlet_count": target_cell_count,
                "cohort_confidence": "STANDARD",
                "scale_ratio": 1.0,
                "fallback_reason": None,
                "cohort_bucket": cell,
                "warnings": [],
            }

        # Tier 2: Area cohort scaled by business size (or pooled Supermarket for Premium)
        area_bucket = by_area[area_type]
        area_n = int(area_bucket["cohort_outlet_count"])
        if area_n >= MIN_COHORT_OUTLETS:
            if business_size == "Premium supermarket":
                anchor_bucket = pooled_supermarket
                confidence = "LOW_SAMPLE_POOLED_SCALE"
                anchor_label = f"pooled Supermarket (Large + Premium, N={anchor_bucket['cohort_outlet_count']})"
                warnings = [
                    f"Exact cell ({area_type} x Premium supermarket) has only {target_cell_count} synthetic outlet(s) "
                    f"and global Premium supermarket has only {by_size['Premium supermarket']['cohort_outlet_count']} "
                    f"outlets (< {MIN_COHORT_OUTLETS}). Scaled from {area_type} (N={area_n}) using {anchor_label}; "
                    f"not independently statistically reliable."
                ]
            else:
                anchor_bucket = by_size[business_size]
                confidence = "SCALED_FALLBACK"
                anchor_label = f"global {business_size} (N={anchor_bucket['cohort_outlet_count']})"
                warnings = [
                    f"Exact peer cell ({area_type} x {business_size}) has {target_cell_count} synthetic outlet(s) "
                    f"(< {MIN_COHORT_OUTLETS}); using scaled {area_type} cohort (N={area_n}) anchored to {anchor_label}."
                ]

            area_cogs = float(area_bucket["median_5d_cogs_bdt"])
            anchor_cogs = float(anchor_bucket["median_5d_cogs_bdt"])
            raw_ratio = (anchor_cogs / area_cogs) if area_cogs > 0 else 1.0
            scale_ratio = max(TIER2_SCALE_MIN, min(TIER2_SCALE_MAX, raw_ratio))

            return {
                "cohort_tier": "TIER_2_AREA_SCALED",
                "target_cell_outlet_count": target_cell_count,
                "cohort_outlet_count": area_n,
                "cohort_confidence": confidence,
                "scale_ratio": round(scale_ratio, 6),
                "fallback_reason": (
                    f"Exact cell N={target_cell_count} < {MIN_COHORT_OUTLETS}; scaled from area_type cohort N={area_n} "
                    f"via {anchor_label} (scale_ratio={scale_ratio:.4f})."
                ),
                "cohort_bucket": area_bucket,
                "warnings": warnings,
            }

    # Tier 4: Global Premium supermarket has N=4 (< 5) -> pool Large + Premium supermarket
    if business_size == "Premium supermarket":
        prem_n = int(by_size["Premium supermarket"]["cohort_outlet_count"])
        pool_n = int(pooled_supermarket["cohort_outlet_count"])
        return {
            "cohort_tier": "TIER_4_SUPERMARKET_POOLED",
            "target_cell_outlet_count": target_cell_count if target_cell_count is not None else prem_n,
            "cohort_outlet_count": pool_n,
            "cohort_confidence": "LOW_SAMPLE_COHORT_FALLBACK",
            "scale_ratio": 1.0,
            "fallback_reason": (
                f"Global Premium supermarket cohort has only N={prem_n} (< {MIN_COHORT_OUTLETS}); "
                f"pooled with Large supermarket into Supermarket cohort (N={pool_n})."
            ),
            "cohort_bucket": pooled_supermarket,
            "warnings": [
                f"Premium supermarket has only {prem_n} synthetic benchmark stores globally (< {MIN_COHORT_OUTLETS}), "
                f"so it is insufficient for independent estimation and has been pooled with Large supermarket (N={pool_n})."
            ],
        }

    # Tier 3: Global business_size cohort (N >= 5 guaranteed for Micro/Small/Medium/Large)
    size_bucket = by_size[business_size]
    size_n = int(size_bucket["cohort_outlet_count"])
    if size_n < MIN_COHORT_OUTLETS:
        raise BenchmarkArtifactError(
            f"Global cohort for {business_size} has N={size_n} < {MIN_COHORT_OUTLETS}."
        )
    return {
        "cohort_tier": "TIER_3_GLOBAL_SIZE",
        "target_cell_outlet_count": target_cell_count,
        "cohort_outlet_count": size_n,
        "cohort_confidence": "GLOBAL_SIZE_FALLBACK",
        "scale_ratio": 1.0,
        "fallback_reason": (
            f"Market area_type omitted or mixed; using global {business_size} baseline cohort (N={size_n})."
        ),
        "cohort_bucket": size_bucket,
        "warnings": [
            f"Market area_type omitted or unspecified; recommendations reflect global {business_size} baseline (N={size_n})."
        ],
    }


def _compute_item_qty(
    candidate: Dict[str, Any],
    target_coverage_days: int,
    q_cap: int,
    force_unit_qty: bool = False,
) -> Tuple[int, int]:
    """Compute (effective_coverage_days, recommended_qty) using unconditional cohort demand."""
    if candidate["perishable_status"] == "Perishable":
        eff_cov = min(target_coverage_days, int(candidate["strict_shelf_cap_days"]))
    else:
        eff_cov = target_coverage_days

    if force_unit_qty:
        return eff_cov, 1

    if candidate["demand_confidence"] == "COHORT_ESTIMATE":
        expected_demand = candidate["unconditional_daily_demand_estimate"] * float(eff_cov)
        qty = max(1, min(q_cap, int(math.ceil(expected_demand))))
    else:
        # Essential SKU fallback with zero or insufficient peer demand: conservative 1-2 units
        if eff_cov == 1 or candidate["cost_poisha"] >= 15000:
            qty = 1
        else:
            qty = 2
    return eff_cov, qty


def _run_two_pass_allocation(
    ranked_candidates: List[Dict[str, Any]],
    budget_poisha: int,
    base_coverage_days: int,
    business_size: str,
) -> Dict[str, Any]:
    """
    Execute integer-poisha two-pass allocation (Pass 1 essentials max 1/subcat,
    Pass 2 expansion max 2/subcat) with compression ladder for tight budgets.
    """
    q_cap = Q_CAP_BY_SIZE[business_size]
    max_skus = MAX_SKUS_BY_SIZE[business_size]

    essentials = [c for c in ranked_candidates if c["is_essential_item"]]
    available_core_cats = [
        cat for cat in CORE_ESSENTIAL_CATEGORIES if any(c["category"] == cat for c in essentials)
    ]

    def try_pass1(coverage_days: int, force_unit: bool) -> Dict[str, Any]:
        selected: List[Tuple[Dict[str, Any], int, int, str]] = []
        selected_ids = set()
        subcat_counts: Dict[str, int] = {}
        covered_core = set()
        spent = 0

        # Stage 1A: Cover core staple categories breadth-first (score-first, 1 SKU per category)
        for cat in available_core_cats:
            cat_cands = [c for c in essentials if c["category"] == cat]
            for c in cat_cands:
                if len(selected) >= max_skus:
                    break
                if subcat_counts.get(c["subcategory"], 0) >= PASS_1_MAX_PER_SUBCATEGORY:
                    continue
                eff_cov, qty = _compute_item_qty(c, coverage_days, q_cap, force_unit)
                line_cost = qty * c["cost_poisha"]
                if spent + line_cost <= budget_poisha:
                    selected.append((c, eff_cov, qty, "ESSENTIAL_CORE"))
                    selected_ids.add(c["product_id"])
                    subcat_counts[c["subcategory"]] = subcat_counts.get(c["subcategory"], 0) + 1
                    covered_core.add(cat)
                    spent += line_cost
                    break

        # Cheapest-essential category recovery at the SAME coverage level before compressing further
        if len(covered_core) < len(available_core_cats):
            greedy_sel: List[Tuple[Dict[str, Any], int, int, str]] = []
            greedy_ids = set()
            greedy_subcats: Dict[str, int] = {}
            greedy_core = set()
            greedy_spent = 0

            cat_cheapest = []
            for cat in available_core_cats:
                cands = [c for c in essentials if c["category"] == cat]
                priced_cands = []
                for c in cands:
                    eff_cov, qty = _compute_item_qty(c, coverage_days, q_cap, force_unit)
                    priced_cands.append((qty * c["cost_poisha"], -c["score"], c["product_id"], c, eff_cov, qty))
                if priced_cands:
                    priced_cands.sort()
                    cat_cheapest.append((priced_cands[0][0], priced_cands[0][1], cat, priced_cands))
            cat_cheapest.sort()

            for _, _, cat, priced_cands in cat_cheapest:
                if len(greedy_sel) >= max_skus:
                    break
                for line_cost, _, _, chosen, eff_cov, qty in priced_cands:
                    if greedy_subcats.get(chosen["subcategory"], 0) >= PASS_1_MAX_PER_SUBCATEGORY:
                        continue
                    if greedy_spent + line_cost <= budget_poisha:
                        greedy_sel.append((chosen, eff_cov, qty, "ESSENTIAL_CORE"))
                        greedy_ids.add(chosen["product_id"])
                        greedy_subcats[chosen["subcategory"]] = greedy_subcats.get(chosen["subcategory"], 0) + 1
                        greedy_core.add(cat)
                        greedy_spent += line_cost
                        break

            if len(greedy_core) > len(covered_core):
                selected, selected_ids, subcat_counts, covered_core, spent = (
                    greedy_sel,
                    greedy_ids,
                    greedy_subcats,
                    greedy_core,
                    greedy_spent,
                )

        # Stage 1B: Secondary peer-validated essential subcategories run ONLY when all core
        # essential categories are covered; zero/insufficient-peer fallback SKUs are reserved
        # strictly for Stage 1A core-category safety nets (F2 / F5.B).
        if len(covered_core) == len(available_core_cats):
            for c in essentials:
                if len(selected) >= max_skus:
                    break
                if c["product_id"] in selected_ids:
                    continue
                if c["demand_confidence"] != "COHORT_ESTIMATE":
                    continue
                if subcat_counts.get(c["subcategory"], 0) >= PASS_1_MAX_PER_SUBCATEGORY:
                    continue
                eff_cov, qty = _compute_item_qty(c, coverage_days, q_cap, force_unit)
                line_cost = qty * c["cost_poisha"]
                if spent + line_cost <= budget_poisha:
                    selected.append((c, eff_cov, qty, "ESSENTIAL_CORE"))
                    selected_ids.add(c["product_id"])
                    subcat_counts[c["subcategory"]] = subcat_counts.get(c["subcategory"], 0) + 1
                    spent += line_cost

        return {
            "selected": selected,
            "selected_ids": selected_ids,
            "subcat_counts": subcat_counts,
            "covered_core": covered_core,
            "spent_poisha": spent,
            "coverage_days": coverage_days,
            "force_unit": force_unit,
        }

    # Build compression ladder from base_coverage_days down through 5, 3, 2, 1, plus unit-qty mode (D1 / F5.A)
    ladder: List[Tuple[int, bool]] = [(base_coverage_days, False)]
    for step in (5, 3, 2, 1):
        if step < base_coverage_days:
            ladder.append((step, False))
    ladder.append((1, True))

    chosen_pass1: Optional[Dict[str, Any]] = None
    best_partial: Optional[Dict[str, Any]] = None
    for cov_step, force_u in ladder:
        attempt = try_pass1(cov_step, force_u)
        if best_partial is None or (
            len(attempt["covered_core"]),
            len(attempt["selected"]),
            attempt["spent_poisha"],
        ) > (
            len(best_partial["covered_core"]),
            len(best_partial["selected"]),
            best_partial["spent_poisha"],
        ):
            best_partial = attempt
        if len(attempt["covered_core"]) == len(available_core_cats) and len(available_core_cats) > 0:
            chosen_pass1 = attempt
            break

    if chosen_pass1 is None:
        assert best_partial is not None
        chosen_pass1 = best_partial

    selected = list(chosen_pass1["selected"])
    selected_ids = set(chosen_pass1["selected_ids"])
    subcat_counts = dict(chosen_pass1["subcat_counts"])
    covered_core = set(chosen_pass1["covered_core"])
    spent = int(chosen_pass1["spent_poisha"])
    applied_cov = int(chosen_pass1["coverage_days"])
    used_unit_mode = bool(chosen_pass1["force_unit"])

    missing_core = [cat for cat in available_core_cats if cat not in covered_core]

    # Pass 2: High-turnover expansion (max 2 cumulative per subcategory) runs only when
    # all available core essential categories are covered. Restrict expansion to
    # peer-validated COHORT_ESTIMATE SKUs (n_stock >= 3 and unconditional > 0) so
    # insufficient-peer fallback items only act as Pass 1 essential safety nets (F5.B).
    if not missing_core:
        pass2_pool = [
            c for c in ranked_candidates
            if c["product_id"] not in selected_ids
            and c["demand_confidence"] == "COHORT_ESTIMATE"
        ]
        pass2_pool.sort(key=lambda x: (-x["score"], x["cost_poisha"], x["product_id"]))
        for c in pass2_pool:
            if len(selected) >= max_skus:
                break
            if subcat_counts.get(c["subcategory"], 0) >= PASS_2_MAX_PER_SUBCATEGORY:
                continue
            eff_cov, qty = _compute_item_qty(c, applied_cov, q_cap, used_unit_mode)
            line_cost = qty * c["cost_poisha"]
            if spent + line_cost <= budget_poisha:
                selected.append((c, eff_cov, qty, "HIGH_TURNOVER_EXPANSION"))
                selected_ids.add(c["product_id"])
                subcat_counts[c["subcategory"]] = subcat_counts.get(c["subcategory"], 0) + 1
                spent += line_cost

    # Determine explicit budget_adequacy classification
    min_essential_cost = min((c["cost_poisha"] for c in essentials), default=0)
    min_any_cost = min((c["cost_poisha"] for c in ranked_candidates), default=0)
    min_threshold_cost = min_essential_cost if min_essential_cost > 0 else min_any_cost
    if not selected and min_threshold_cost > budget_poisha:
        budget_adequacy = "BUDGET_BELOW_MINIMUM_SKU_COST"
    elif missing_core:
        budget_adequacy = "INCOMPLETE_ESSENTIAL_BASKET"
    elif applied_cov < base_coverage_days or used_unit_mode:
        budget_adequacy = "COMPRESSED_COVERAGE"
    else:
        budget_adequacy = "ADEQUATE"

    assert spent <= budget_poisha, f"Budget invariant violated: {spent} > {budget_poisha}"

    return {
        "selected": selected,
        "spent_poisha": spent,
        "coverage_days_applied": applied_cov,
        "used_unit_qty_compression": used_unit_mode,
        "budget_adequacy": budget_adequacy,
        "essential_categories_covered": [c for c in available_core_cats if c in covered_core],
        "essential_categories_missing": missing_core,
        "min_eligible_sku_cost_bdt": round(min_threshold_cost / 100.0, 2) if min_threshold_cost > 0 else None,
    }


def generate_cold_start_recommendations(
    request: ColdStartRequest,
    artifact: Optional[Dict[str, Any]] = None,
) -> ColdStartRecommendationResult:
    """
    Generate deterministic cold-start grocery assortment, initial opening quantities,
    and integer-poisha budget allocation strictly following approved methodology.
    """
    if artifact is None:
        artifact = load_benchmark_artifact()

    canonical_size = _canonical_business_size(request.business_size)
    canonical_area = _canonical_area_type(request.area_type)

    if (
        request.base_coverage_days < MIN_SAFE_COVERAGE_DAYS
        or request.base_coverage_days > MAX_SAFE_COVERAGE_DAYS
    ):
        raise ColdStartValidationError(
            f"base_coverage_days must be between {MIN_SAFE_COVERAGE_DAYS} and {MAX_SAFE_COVERAGE_DAYS} days."
        )

    budget_poisha = _validate_positive_budget(
        request.initial_product_budget_bdt, request.budget_confirmed, canonical_size
    )

    # Geographic context ONLY (L1) — validated cleanly into ColdStartValidationError (F4),
    # never passed to _resolve_cohort or scoring/sizing.
    try:
        resolved_zone_id, resolved_zone_name = resolve_dhaka_zone(request.zone_id)
        validated_neighbourhood = validate_zone_neighbourhood(
            resolved_zone_id, request.neighbourhood
        )
    except ValueError as exc:
        raise ColdStartValidationError(str(exc)) from exc

    location_context = {
        "country": "Bangladesh",
        "city": "Dhaka" if resolved_zone_id else None,
        "zone_id": resolved_zone_id,
        "zone_name": resolved_zone_name,
        "neighbourhood": validated_neighbourhood,
        "geographic_role_only": True,
    }

    # Resolve cohort hierarchy (L2, L3)
    cohort_res = _resolve_cohort(artifact, canonical_area, canonical_size)
    cohort_bucket = cohort_res["cohort_bucket"]
    cohort_n = int(cohort_res["cohort_outlet_count"])
    scale_ratio = float(cohort_res["scale_ratio"])
    cohort_products: Dict[str, Dict[str, Any]] = cohort_bucket["products"]
    catalog: Dict[str, Dict[str, Any]] = artifact["catalog"]

    warnings: List[str] = list(cohort_res["warnings"])
    manual_review_items: List[ManualReviewItem] = []

    excluded_refrigeration = 0
    excluded_invalid_cost = 0
    excluded_insufficient_peer = 0
    excluded_shelf_life = 0

    raw_eligible: List[Dict[str, Any]] = []

    for pid in sorted(catalog.keys()):
        prod = catalog[pid]
        stats = cohort_products.get(pid)
        n_stock = int(stats["product_stocking_outlet_count"]) if stats else 0
        pen = float(stats["stocking_penetration"]) if stats else 0.0
        cond_vel = float(stats["conditional_daily_velocity"]) * scale_ratio if stats else 0.0
        uncond_demand = float(stats["unconditional_daily_demand_estimate"]) * scale_ratio if stats else 0.0
        is_ess = bool(prod.get("is_essential_item", False))

        # L6: Hard cold-chain eligibility check
        storage_type = prod.get("storage_type") or "Ambient"
        if storage_type == "Chilled" and not request.has_refrigeration:
            excluded_refrigeration += 1
            continue

        # L9: Cost & unit validation
        cost_poisha = prod.get("average_cost_price_poisha")
        unit = prod.get("unit")
        if cost_poisha is None or int(cost_poisha) <= 0 or not unit:
            excluded_invalid_cost += 1
            continue
        cost_poisha_int = int(cost_poisha)

        # Strict Perishable Shelf-Life Safety Rule: effective < 0.5 * typical_shelf_life_days
        perishable_status = prod.get("perishable_status") or "Non-perishable"
        shelf_life = prod.get("typical_shelf_life_days")
        strict_cap: Optional[int] = None
        if perishable_status == "Perishable":
            strict_cap = compute_strict_perishable_cap(shelf_life)
            if strict_cap is None:
                excluded_shelf_life += 1
                manual_review_items.append(
                    ManualReviewItem(
                        product_id=pid,
                        product_name=prod["product_name"],
                        product_name_bn=prod.get("product_name_bn", ""),
                        category=prod["category"],
                        subcategory=prod["subcategory"],
                        perishable_status=perishable_status,
                        typical_shelf_life_days=shelf_life,
                        storage_type=storage_type,
                        exclusion_code="INVALID_OR_MISSING_SHELF_LIFE",
                        reason="Missing or non-positive typical_shelf_life_days — manual review required before stocking perishable SKU.",
                    )
                )
                continue
            if strict_cap < 1:
                excluded_shelf_life += 1
                manual_review_items.append(
                    ManualReviewItem(
                        product_id=pid,
                        product_name=prod["product_name"],
                        product_name_bn=prod.get("product_name_bn", ""),
                        category=prod["category"],
                        subcategory=prod["subcategory"],
                        perishable_status=perishable_status,
                        typical_shelf_life_days=int(shelf_life),
                        storage_type=storage_type,
                        exclusion_code="INSUFFICIENT_SAFE_WHOLE_DAY_COVERAGE",
                        reason=(
                            f"Typical shelf life of {shelf_life} day(s) cannot maintain strictly < 50% "
                            f"whole-day opening coverage; order manually on delivery day."
                        ),
                    )
                )
                continue

        # Peer demand sufficiency check + Essential SKU fallback
        if n_stock < 3 or uncond_demand <= 0.0:
            if not is_ess:
                excluded_insufficient_peer += 1
                continue
            demand_confidence = "INSUFFICIENT_PEER_DEMAND_FALLBACK"
        else:
            demand_confidence = "COHORT_ESTIMATE"

        raw_eligible.append(
            {
                "product_id": pid,
                "product_name": prod["product_name"],
                "product_name_bn": prod.get("product_name_bn", ""),
                "category": prod["category"],
                "subcategory": prod["subcategory"],
                "unit": unit,
                "perishable_status": perishable_status,
                "typical_shelf_life_days": int(shelf_life) if shelf_life is not None else 365,
                "strict_shelf_cap_days": strict_cap,
                "storage_type": storage_type,
                "cost_poisha": cost_poisha_int,
                "is_essential_item": is_ess,
                "product_stocking_outlet_count": n_stock,
                "stocking_penetration": pen,
                "conditional_daily_velocity": round(cond_vel, 6),
                "unconditional_daily_demand_estimate": round(uncond_demand, 6),
                "demand_confidence": demand_confidence,
            }
        )

    # Formula A scoring using peer conditional_daily_velocity (never unconditional demand).
    # Compute p90_vel over peer-validated COHORT_ESTIMATE SKUs so insufficient-demand fallback
    # essentials (0.0 or n_stock < 3 outliers) do not distort the p90 normalizer (F5.C).
    cohort_est_velocities = [
        c["conditional_daily_velocity"]
        for c in raw_eligible
        if c["demand_confidence"] == "COHORT_ESTIMATE"
    ]
    p90_vel = _deterministic_p90(
        cohort_est_velocities
        if cohort_est_velocities
        else [c["conditional_daily_velocity"] for c in raw_eligible]
    )
    for c in raw_eligible:
        norm_vel = min(1.0, c["conditional_daily_velocity"] / p90_vel) if p90_vel > 0.0 else 0.0
        ess = 1.0 if c["is_essential_item"] else 0.0
        shelf_safety = min(1.0, float(c["typical_shelf_life_days"]) / 30.0)
        c["score"] = round(
            0.45 * c["stocking_penetration"] + 0.30 * norm_vel + 0.20 * ess + 0.05 * shelf_safety,
            6,
        )

    raw_eligible.sort(key=lambda x: (-x["score"], -x["stocking_penetration"], x["cost_poisha"], x["product_id"]))

    alloc = _run_two_pass_allocation(
        ranked_candidates=raw_eligible,
        budget_poisha=budget_poisha,
        base_coverage_days=request.base_coverage_days,
        business_size=canonical_size,
    )

    items: List[StarterProductRecommendation] = []
    for c, eff_cov, qty, tier_label in alloc["selected"]:
        unit_cost_poisha = c["cost_poisha"]
        total_cost_poisha = qty * unit_cost_poisha

        warning_parts: List[str] = []
        if c["storage_type"] == "Chilled":
            warning_parts.append("Chilled storage required (verified refrigeration available)")
        if c["perishable_status"] == "Perishable" and eff_cov < request.base_coverage_days:
            warning_parts.append(
                f"Perishable ({c['typical_shelf_life_days']}d shelf life) — opening coverage capped at "
                f"{eff_cov} day(s) (< 50% shelf life)"
            )
        storage_warning: Optional[str] = "; ".join(warning_parts) + "." if warning_parts else None

        if c["demand_confidence"] == "INSUFFICIENT_PEER_DEMAND_FALLBACK":
            expl = (
                f"Minimal {qty} {c['unit']} essential staple fallback — zero or insufficient peer cohort demand "
                f"(stocked by {c['product_stocking_outlet_count']}/{cohort_n} cohort peers)."
            )
        else:
            expl = (
                f"Essential/popular cohort SKU stocked by {c['product_stocking_outlet_count']}/{cohort_n} "
                f"({c['stocking_penetration'] * 100:.0f}%) peer stores; unconditional expected new-shop demand "
                f"{c['unconditional_daily_demand_estimate']:.2f} {c['unit']}/day × {eff_cov}d coverage "
                f"(peer conditional median velocity: {c['conditional_daily_velocity']:.2f}/day)."
            )

        items.append(
            StarterProductRecommendation(
                product_id=c["product_id"],
                product_name=c["product_name"],
                product_name_bn=c["product_name_bn"],
                category=c["category"],
                subcategory=c["subcategory"],
                is_essential_item=c["is_essential_item"],
                priority_tier=tier_label,
                cohort_outlet_count=cohort_n,
                product_stocking_outlet_count=c["product_stocking_outlet_count"],
                stocking_penetration_pct=round(c["stocking_penetration"] * 100.0, 2),
                peer_conditional_daily_velocity=c["conditional_daily_velocity"],
                expected_new_shop_daily_demand=c["unconditional_daily_demand_estimate"],
                demand_confidence=c["demand_confidence"],
                score=c["score"],
                suggested_coverage_days=eff_cov,
                recommended_initial_qty=qty,
                unit=c["unit"],
                estimated_unit_cost_bdt=round(unit_cost_poisha / 100.0, 2),
                estimated_total_cost_bdt=round(total_cost_poisha / 100.0, 2),
                estimated_unit_cost_poisha=unit_cost_poisha,
                estimated_total_cost_poisha=total_cost_poisha,
                perishable_status=c["perishable_status"],
                typical_shelf_life_days=c["typical_shelf_life_days"],
                storage_type=c["storage_type"],
                storage_warning=storage_warning,
                explanation=expl,
            )
        )

    adequacy = alloc["budget_adequacy"]
    if adequacy == "COMPRESSED_COVERAGE":
        warnings.append(
            f"Confirmed product budget required coverage compression from {request.base_coverage_days} days to "
            f"{alloc['coverage_days_applied']} day(s) to cover essential grocery categories within budget."
        )
    elif adequacy == "INCOMPLETE_ESSENTIAL_BASKET":
        missing_str = ", ".join(alloc["essential_categories_missing"])
        warnings.append(
            f"Confirmed product budget is insufficient for a complete essential basket; missing core categories: "
            f"{missing_str}."
        )
    elif adequacy == "BUDGET_BELOW_MINIMUM_SKU_COST":
        warnings.append(
            f"Confirmed product budget (BDT {budget_poisha / 100.0:.2f}) is below the lowest eligible SKU cost "
            f"(BDT {alloc['min_eligible_sku_cost_bdt']:.2f}); zero items can be allocated without exceeding budget."
        )

    if any(i.demand_confidence == "INSUFFICIENT_PEER_DEMAND_FALLBACK" for i in items):
        warnings.append(
            "One or more essential SKUs used a conservative 1–2 unit fallback due to zero or insufficient peer demand."
        )

    spent_poisha = int(alloc["spent_poisha"])
    remaining_poisha = budget_poisha - spent_poisha
    meta = artifact["metadata"]

    return ColdStartRecommendationResult(
        location_context=location_context,
        matching_profile={
            "area_type": canonical_area or "mixed_or_unspecified",
            "business_size": canonical_size,
            "has_refrigeration": request.has_refrigeration,
            "cohort_tier": cohort_res["cohort_tier"],
            "target_cell_outlet_count": cohort_res["target_cell_outlet_count"],
            "cohort_outlet_count": cohort_n,
            "cohort_confidence": cohort_res["cohort_confidence"],
            "scale_ratio": scale_ratio,
            "fallback_reason": cohort_res["fallback_reason"],
        },
        benchmark_source={
            "artifact_schema_version": meta["schema_version"],
            "source_window": f"DataSets/sales.csv:{meta['sales_window_start']}..{meta['sales_window_end']}:{meta['calendar_days']}d",
            "window_isolation_policy": meta["window_isolation_policy"],
            "supplier_constraint_applied": False,
        },
        budget_summary={
            "budget_confirmed": True,
            "initial_product_budget_bdt": round(budget_poisha / 100.0, 2),
            "initial_product_budget_poisha": budget_poisha,
            "estimated_total_investment_bdt": round(spent_poisha / 100.0, 2),
            "estimated_total_investment_poisha": spent_poisha,
            "remaining_budget_bdt": round(remaining_poisha / 100.0, 2),
            "remaining_budget_poisha": remaining_poisha,
            "base_coverage_days": request.base_coverage_days,
            "coverage_days_applied": alloc["coverage_days_applied"],
            "budget_adequacy": adequacy,
            "total_skus_recommended": len(items),
            "essential_categories_covered": alloc["essential_categories_covered"],
            "essential_categories_missing": alloc["essential_categories_missing"],
            "excluded_invalid_cost_count": excluded_invalid_cost,
            "excluded_refrigeration_count": excluded_refrigeration,
            "excluded_shelf_life_review_count": excluded_shelf_life,
            "excluded_insufficient_peer_demand_count": excluded_insufficient_peer,
        },
        items=items,
        manual_review_items=manual_review_items,
        warnings=warnings,
    )
