"""
Haalkhata Phase 3 — Step 2.2A: Deterministic 365-Day Cold-Start Benchmark Artifact Builder
=========================================================================================

Builds a reproducible, read-only JSON cohort benchmark artifact and SHA-256 manifest
exclusively from the synthetic 365-day DataSets CSV corpus:
- DataSets/outlets.csv (OUT001..OUT200, N=200)
- DataSets/products.csv (260 catalog SKUs)
- DataSets/outlet_products.csv (13,256 store-SKU links)
- DataSets/sales.csv (834,819 sales rows spanning 2025-11-16..2026-11-15, W=365 days)

Strict Isolation Invariants:
- Never reads bazarbondhu.db or mixes SQLite's separate 107-day sales window.
- Keeps conditional_daily_velocity (median across stocking outlets) and
  unconditional_daily_demand_estimate (arithmetic mean across all cohort outlets
  with 0.0 assigned to unstocked outlets) completely separate and never derived
  from one another.
- Uses calendar days (365.0), never active sales days.
- Deterministic output: omitting volatile timestamps guarantees identical inputs
  produce byte-for-byte identical artifact and manifest SHA-256 hashes.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import statistics
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

from backend.locations import BENCHMARK_AREA_TYPES, VALID_BUSINESS_SIZES

SCHEMA_VERSION = "3.2.1-365d"
SALES_WINDOW_START = "2025-11-16"
SALES_WINDOW_END = "2026-11-15"
CALENDAR_DAYS = 365
MIN_COHORT_OUTLETS = 5

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DATASETS_DIR = PROJECT_ROOT / "DataSets"
DEFAULT_OUTPUT_ARTIFACT = PROJECT_ROOT / "backend" / "artifacts" / "cold_start_benchmark_365d.json"
DEFAULT_OUTPUT_MANIFEST = PROJECT_ROOT / "backend" / "artifacts" / "cold_start_benchmark_365d.manifest.json"

BENCHMARK_OUTLET_RE = re.compile(r"^OUT(\d{3})$")


def compute_file_sha256(path: Path) -> str:
    """Compute hex SHA-256 digest for a file."""
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def compute_json_sha256(payload: Dict[str, Any]) -> str:
    """Compute canonical SHA-256 digest of a JSON-serializable payload."""
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _parse_bool(val: str) -> bool:
    clean = str(val).strip().lower()
    if clean == "true":
        return True
    if clean == "false":
        return False
    raise ValueError(f"Invalid boolean literal: {val!r}")


def _bdt_to_poisha(val: Any) -> int:
    return int(round(float(val) * 100))


def _round6(val: float) -> float:
    return round(float(val), 6)


def _round2(val: float) -> float:
    return round(float(val), 2)


def _compute_cohort_stats(
    cohort_outlet_ids: List[str],
    outlet_5d_cogs: Dict[str, float],
    outlet_stock_map: Dict[str, set],
    pair_total_qty: Dict[Tuple[str, str], int],
    all_product_ids: List[str],
) -> Dict[str, Any]:
    """
    Compute cohort-level metrics and per-product statistics using independent
    estimators:
    - conditional_daily_velocity: median across stocking outlets i in S_p
    - unconditional_daily_demand_estimate: arithmetic mean across ALL cohort outlets i in C
      (assigning 0.0 to unstocked outlets i not in S_p)
    """
    n_cohort = len(cohort_outlet_ids)
    sorted_oids = sorted(cohort_outlet_ids)
    if n_cohort == 0:
        return {
            "cohort_outlet_count": 0,
            "meets_min_cohort_threshold": False,
            "median_5d_cogs_bdt": 0.0,
            "products": {},
        }

    cogs_vals = [outlet_5d_cogs[oid] for oid in sorted_oids]
    median_5d_cogs = float(statistics.median(cogs_vals))

    products_stats: Dict[str, Dict[str, Any]] = {}
    for pid in sorted(all_product_ids):
        stocking_oids = [oid for oid in sorted_oids if pid in outlet_stock_map[oid]]
        n_stock = len(stocking_oids)
        if n_stock == 0:
            continue

        penetration = float(n_stock) / float(n_cohort)

        # Conditional daily velocity: median calendar-day velocity across stocking outlets S_p
        stocking_daily_rates = [
            float(pair_total_qty.get((oid, pid), 0)) / float(CALENDAR_DAYS)
            for oid in stocking_oids
        ]
        conditional_vel = float(statistics.median(stocking_daily_rates))

        # Unconditional daily demand: arithmetic mean across ALL cohort outlets C,
        # explicitly assigning 0.0 to unstocked outlets (never derived from conditional median).
        cohort_daily_rates = [
            (float(pair_total_qty.get((oid, pid), 0)) / float(CALENDAR_DAYS))
            if pid in outlet_stock_map[oid]
            else 0.0
            for oid in sorted_oids
        ]
        unconditional_demand = float(sum(cohort_daily_rates)) / float(n_cohort)

        if any(pair_total_qty.get((oid, pid), 0) > 0 for oid in stocking_oids) and unconditional_demand <= 0.0:
            raise ValueError(
                f"Invariant failure: positive sales exist for {pid} in cohort but unconditional_demand={unconditional_demand}"
            )

        products_stats[pid] = {
            "product_stocking_outlet_count": n_stock,
            "stocking_penetration": _round6(penetration),
            "conditional_daily_velocity": _round6(conditional_vel),
            "unconditional_daily_demand_estimate": _round6(unconditional_demand),
        }

    return {
        "cohort_outlet_count": n_cohort,
        "meets_min_cohort_threshold": n_cohort >= MIN_COHORT_OUTLETS,
        "median_5d_cogs_bdt": _round2(median_5d_cogs),
        "products": products_stats,
    }


def build_cold_start_benchmark(
    datasets_dir: Path = DEFAULT_DATASETS_DIR,
    output_artifact_path: Optional[Path] = DEFAULT_OUTPUT_ARTIFACT,
    output_manifest_path: Optional[Path] = DEFAULT_OUTPUT_MANIFEST,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """
    Validate the 4 approved CSVs and build a deterministic 365-day benchmark artifact
    plus its SHA-256 verification manifest.
    """
    outlets_csv = datasets_dir / "outlets.csv"
    products_csv = datasets_dir / "products.csv"
    outlet_products_csv = datasets_dir / "outlet_products.csv"
    sales_csv = datasets_dir / "sales.csv"

    for p in (outlets_csv, products_csv, outlet_products_csv, sales_csv):
        if not p.is_file():
            raise FileNotFoundError(f"Required benchmark CSV file not found: {p}")

    # 1. Source checksums & byte sizes
    source_files_meta: Dict[str, Dict[str, Any]] = {}
    for p in (outlets_csv, products_csv, outlet_products_csv, sales_csv):
        source_files_meta[p.name] = {
            "relative_path": f"DataSets/{p.name}",
            "size_bytes": p.stat().st_size,
            "sha256": compute_file_sha256(p),
        }

    # 2. Load and validate outlets (OUT001..OUT200 only)
    outlets: Dict[str, Dict[str, Any]] = {}
    with outlets_csv.open("r", encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            oid = row["outlet_id"].strip()
            m = BENCHMARK_OUTLET_RE.match(oid)
            if not m or not (1 <= int(m.group(1)) <= 200):
                raise ValueError(f"Invalid benchmark outlet_id in outlets.csv: {oid!r}")
            area_type = row["area_type"].strip()
            business_size = row["business_size"].strip()
            if area_type not in BENCHMARK_AREA_TYPES:
                raise ValueError(f"Unexpected area_type {area_type!r} on outlet {oid}")
            if business_size not in VALID_BUSINESS_SIZES:
                raise ValueError(f"Unexpected business_size {business_size!r} on outlet {oid}")
            has_fridge = _parse_bool(row["has_refrigeration"])
            if oid in outlets:
                raise ValueError(f"Duplicate outlet_id {oid!r} in outlets.csv")
            outlets[oid] = {
                "outlet_id": oid,
                "outlet_type": row["outlet_type"].strip(),
                "business_size": business_size,
                "area_type": area_type,
                "has_refrigeration": has_fridge,
            }

    if len(outlets) != 200:
        raise ValueError(f"Expected 200 benchmark outlets in outlets.csv, found {len(outlets)}")
    source_files_meta["outlets.csv"]["row_count"] = len(outlets)

    # 3. Load and validate products catalog
    catalog: Dict[str, Dict[str, Any]] = {}
    invalid_cost_skus: List[str] = []
    invalid_shelf_life_skus: List[str] = []
    raw_product_rows = 0

    with products_csv.open("r", encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            raw_product_rows += 1
            pid = row["product_id"].strip()
            if pid in catalog:
                raise ValueError(f"Duplicate product_id {pid!r} in products.csv")
            cost_raw = row.get("average_cost_price_bdt", "").strip()
            sell_raw = row.get("average_selling_price_bdt", "").strip()
            shelf_raw = row.get("typical_shelf_life_days", "").strip()
            cost_poisha = _bdt_to_poisha(cost_raw) if cost_raw else 0
            sell_poisha = _bdt_to_poisha(sell_raw) if sell_raw else 0
            shelf_life: Optional[int] = int(shelf_raw) if shelf_raw else None

            if cost_poisha <= 0:
                invalid_cost_skus.append(pid)
            perishable_status = row["perishable_status"].strip()
            if perishable_status == "Perishable" and (shelf_life is None or shelf_life <= 0):
                invalid_shelf_life_skus.append(pid)

            unit = row["unit"].strip()
            subcat = row["subcategory"].strip()
            if not unit or not subcat:
                raise ValueError(f"Missing unit or subcategory on product {pid}")

            catalog[pid] = {
                "product_id": pid,
                "product_name": row["product_name"].strip(),
                "product_name_bn": row["product_name_bn"].strip(),
                "category": row["category"].strip(),
                "subcategory": subcat,
                "unit": unit,
                "package_size": row.get("package_size", "").strip(),
                "perishable_status": perishable_status,
                "typical_shelf_life_days": shelf_life,
                "storage_type": row["storage_type"].strip(),
                "average_cost_price_poisha": cost_poisha,
                "average_selling_price_poisha": sell_poisha,
                "is_essential_item": _parse_bool(row["is_essential_item"]),
            }

    source_files_meta["products.csv"]["row_count"] = raw_product_rows

    # 4. Load and validate outlet_products links
    outlet_stock_map: Dict[str, set] = defaultdict(set)
    pair_purchase_cost_bdt: Dict[Tuple[str, str], float] = {}
    op_rows = 0
    inactive_op_rows = 0
    chilled_without_fridge_links = 0

    with outlet_products_csv.open("r", encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            op_rows += 1
            oid = row["outlet_id"].strip()
            pid = row["product_id"].strip()
            if oid not in outlets:
                raise ValueError(f"Orphan outlet_id {oid!r} in outlet_products.csv")
            if pid not in catalog:
                raise ValueError(f"Orphan product_id {pid!r} in outlet_products.csv")
            if not _parse_bool(row["is_active"]):
                inactive_op_rows += 1
                continue
            key = (oid, pid)
            if pid in outlet_stock_map[oid]:
                raise ValueError(f"Duplicate (outlet_id, product_id) {key} in outlet_products.csv")
            outlet_stock_map[oid].add(pid)
            pair_purchase_cost_bdt[key] = float(row["purchase_cost_bdt"])
            if catalog[pid]["storage_type"] == "Chilled" and not outlets[oid]["has_refrigeration"]:
                chilled_without_fridge_links += 1

    source_files_meta["outlet_products.csv"]["row_count"] = op_rows

    # 5. Stream & validate sales.csv exclusively for 2025-11-16..2026-11-15
    pair_total_qty: Dict[Tuple[str, str], int] = defaultdict(int)
    outlet_365_cogs_bdt: Dict[str, float] = defaultdict(float)
    sales_rows = 0
    min_sale_date = "9999-99-99"
    max_sale_date = "0000-00-00"
    distinct_sale_dates = set()

    with sales_csv.open("r", encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            sales_rows += 1
            sdate = row["sale_date"].strip()
            if sdate < SALES_WINDOW_START or sdate > SALES_WINDOW_END:
                raise ValueError(
                    f"Sale date {sdate!r} outside approved 365-day window "
                    f"[{SALES_WINDOW_START}, {SALES_WINDOW_END}]"
                )
            if sdate < min_sale_date:
                min_sale_date = sdate
            if sdate > max_sale_date:
                max_sale_date = sdate
            distinct_sale_dates.add(sdate)

            oid = row["outlet_id"].strip()
            pid = row["product_id"].strip()
            if oid not in outlets:
                raise ValueError(f"Orphan outlet_id {oid!r} in sales.csv")
            if pid not in catalog:
                raise ValueError(f"Orphan product_id {pid!r} in sales.csv")
            if pid not in outlet_stock_map[oid]:
                raise ValueError(f"Sale for unstocked pair ({oid}, {pid}) in sales.csv")

            qty = int(row["quantity_sold"])
            if qty <= 0:
                raise ValueError(f"Non-positive quantity_sold={qty} in sales.csv row {sales_rows}")

            key = (oid, pid)
            pair_total_qty[key] += qty
            unit_cost = pair_purchase_cost_bdt.get(key, catalog[pid]["average_cost_price_poisha"] / 100.0)
            outlet_365_cogs_bdt[oid] += float(qty) * unit_cost

    if min_sale_date != SALES_WINDOW_START or max_sale_date != SALES_WINDOW_END or len(distinct_sale_dates) != CALENDAR_DAYS:
        raise ValueError(
            f"Sales date span verification failed: min={min_sale_date}, max={max_sale_date}, "
            f"distinct_days={len(distinct_sale_dates)} (expected {CALENDAR_DAYS})"
        )

    source_files_meta["sales.csv"]["row_count"] = sales_rows

    outlet_5d_cogs = {
        oid: (outlet_365_cogs_bdt.get(oid, 0.0) / float(CALENDAR_DAYS)) * 5.0
        for oid in outlets
    }
    all_pids = sorted(catalog.keys())

    # 6. Build cohort strata cleanly
    exact_cells: Dict[str, Dict[str, Any]] = {}
    for area in BENCHMARK_AREA_TYPES:
        for size in VALID_BUSINESS_SIZES:
            cell_oids = [
                oid for oid, o in outlets.items()
                if o["area_type"] == area and o["business_size"] == size
            ]
            key = f"{area}||{size}"
            exact_cells[key] = {
                "area_type": area,
                "business_size": size,
                **_compute_cohort_stats(cell_oids, outlet_5d_cogs, outlet_stock_map, pair_total_qty, all_pids),
            }

    area_cohorts: Dict[str, Dict[str, Any]] = {}
    for area in BENCHMARK_AREA_TYPES:
        a_oids = [oid for oid, o in outlets.items() if o["area_type"] == area]
        area_cohorts[area] = {
            "area_type": area,
            **_compute_cohort_stats(a_oids, outlet_5d_cogs, outlet_stock_map, pair_total_qty, all_pids),
        }

    business_size_cohorts: Dict[str, Dict[str, Any]] = {}
    for size in VALID_BUSINESS_SIZES:
        s_oids = [oid for oid, o in outlets.items() if o["business_size"] == size]
        business_size_cohorts[size] = {
            "business_size": size,
            **_compute_cohort_stats(s_oids, outlet_5d_cogs, outlet_stock_map, pair_total_qty, all_pids),
        }

    supermarket_oids = [
        oid for oid, o in outlets.items()
        if o["business_size"] in ("Large supermarket", "Premium supermarket")
    ]
    pooled_supermarket = {
        "pooled_sizes": ["Large supermarket", "Premium supermarket"],
        **_compute_cohort_stats(supermarket_oids, outlet_5d_cogs, outlet_stock_map, pair_total_qty, all_pids),
    }

    zero_sales_stocked_pairs = sum(
        1 for oid, pids in outlet_stock_map.items() for pid in pids if pair_total_qty.get((oid, pid), 0) == 0
    )

    validation_summary = {
        "benchmark_outlet_count": len(outlets),
        "outlet_id_range": f"{min(outlets)}..{max(outlets)}",
        "catalog_product_count": len(catalog),
        "active_outlet_product_links": sum(len(v) for v in outlet_stock_map.values()),
        "inactive_outlet_product_links_excluded": inactive_op_rows,
        "stocked_pairs_with_zero_sales_in_365d": zero_sales_stocked_pairs,
        "chilled_links_in_no_fridge_outlets_detected": chilled_without_fridge_links,
        "invalid_cost_skus_detected": invalid_cost_skus,
        "invalid_perishable_shelf_life_skus_detected": invalid_shelf_life_skus,
        "sales_rows_validated": sales_rows,
        "distinct_sales_dates_validated": len(distinct_sale_dates),
        "exact_cell_count": len(exact_cells),
        "exact_cells_meeting_min_n5": sum(1 for c in exact_cells.values() if c["meets_min_cohort_threshold"]),
        "exact_cells_below_min_n5": sum(1 for c in exact_cells.values() if not c["meets_min_cohort_threshold"]),
        "exact_cells_zero_outlets": sum(1 for c in exact_cells.values() if c["cohort_outlet_count"] == 0),
        "premium_supermarket_global_outlets": business_size_cohorts["Premium supermarket"]["cohort_outlet_count"],
        "pooled_supermarket_outlets": pooled_supermarket["cohort_outlet_count"],
        "exclusions_and_notes": [
            "Exclusive 365-day DataSets/sales.csv window (2025-11-16..2026-11-15); bazarbondhu.db 107d window never touched.",
            "Chilled links in has_refrigeration=False benchmark stores remain excluded at recommendation runtime (L6).",
            "Premium supermarket global N=4 (<5) is flagged meets_min_cohort_threshold=false and backed by pooled Supermarket (N=28).",
            f"{zero_sales_stocked_pairs} stocked (outlet, product) pairs recorded 0 sales across the 365d window and contribute 0.0 to conditional median & cohort mean.",
        ],
    }

    artifact: Dict[str, Any] = {
        "metadata": {
            "schema_version": SCHEMA_VERSION,
            "data_provenance": "synthetic_benchmark_cohort",
            "generator_seed_reference": 20261116,
            "window_isolation_policy": "exclusive_365d_csv_no_sqlite_mix",
            "sales_window_start": SALES_WINDOW_START,
            "sales_window_end": SALES_WINDOW_END,
            "calendar_days": CALENDAR_DAYS,
            "min_cohort_outlets": MIN_COHORT_OUTLETS,
            "source_files": source_files_meta,
            "validation_summary": validation_summary,
        },
        "catalog": {pid: catalog[pid] for pid in all_pids},
        "cohorts": {
            "exact_cells": exact_cells,
            "by_area_type": area_cohorts,
            "by_business_size": business_size_cohorts,
            "pooled_supermarket": pooled_supermarket,
        },
    }

    artifact_sha256 = compute_json_sha256(artifact)
    formatted_artifact = json.dumps(artifact, sort_keys=True, indent=2, ensure_ascii=False) + "\n"
    file_sha256 = hashlib.sha256(formatted_artifact.encode("utf-8")).hexdigest()

    manifest: Dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "artifact_path": "backend/artifacts/cold_start_benchmark_365d.json",
        "artifact_canonical_json_sha256": artifact_sha256,
        "artifact_file_sha256": file_sha256,
        "artifact_size_bytes": len(formatted_artifact.encode("utf-8")),
        "data_provenance": "synthetic_benchmark_cohort",
        "window_isolation_policy": "exclusive_365d_csv_no_sqlite_mix",
        "sales_window_start": SALES_WINDOW_START,
        "sales_window_end": SALES_WINDOW_END,
        "calendar_days": CALENDAR_DAYS,
        "source_files": source_files_meta,
        "validation_summary": validation_summary,
    }

    if output_artifact_path is not None:
        output_artifact_path.parent.mkdir(parents=True, exist_ok=True)
        output_artifact_path.write_text(formatted_artifact, encoding="utf-8")

    if output_manifest_path is not None:
        output_manifest_path.parent.mkdir(parents=True, exist_ok=True)
        formatted_manifest = json.dumps(manifest, sort_keys=True, indent=2, ensure_ascii=False) + "\n"
        output_manifest_path.write_text(formatted_manifest, encoding="utf-8")

    return artifact, manifest


def main() -> None:
    parser = argparse.ArgumentParser(description="Build deterministic 365-day Haalkhata cold-start benchmark artifact.")
    parser.add_argument("--datasets-dir", type=Path, default=DEFAULT_DATASETS_DIR)
    parser.add_argument("--output-artifact", type=Path, default=DEFAULT_OUTPUT_ARTIFACT)
    parser.add_argument("--output-manifest", type=Path, default=DEFAULT_OUTPUT_MANIFEST)
    args = parser.parse_args()

    _, manifest = build_cold_start_benchmark(
        datasets_dir=args.datasets_dir,
        output_artifact_path=args.output_artifact,
        output_manifest_path=args.output_manifest,
    )
    print(json.dumps(manifest, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
