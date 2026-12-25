"""
Haalkhata Phase 3 — Step 2.2A: Cold-Start Recommendation Engine & 365d Artifact Tests
======================================================================================

Uses Python standard-library unittest so tests execute natively with zero external
test-runner dependencies, matching existing backend suites.
Covers all invariants (L1–L11), approved product decisions (D1–D4), mathematical
reconciliation checks, artifact reproducibility/checksum validation, and zero-DB-mutation.
"""

from __future__ import annotations

import csv
import json
import sqlite3
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from typing import Dict, Optional

from backend.locations import BENCHMARK_AREA_TYPES, VALID_BUSINESS_SIZES
from backend.scripts.build_cold_start_benchmark import (
    CALENDAR_DAYS,
    SALES_WINDOW_END,
    SALES_WINDOW_START,
    build_cold_start_benchmark,
)
from backend.services.cold_start_service import (
    BUDGET_SCOPE_NOTICE,
    CORE_ESSENTIAL_CATEGORIES,
    DEFAULT_ARTIFACT_PATH,
    DEFAULT_MANIFEST_PATH,
    MIN_COHORT_OUTLETS,
    BenchmarkArtifactError,
    ColdStartRequest,
    ColdStartValidationError,
    compute_strict_perishable_cap,
    generate_cold_start_recommendations,
    get_editable_budget_suggestion,
    load_benchmark_artifact,
)

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def _make_mini_product(
    pid: str,
    *,
    category: str = "Biscuits and snacks",
    subcategory: str = "Biscuits",
    cost_poisha: int = 5000,
    is_essential: bool = False,
    perishable: str = "Non-perishable",
    shelf_life: Optional[int] = 365,
    storage: str = "Ambient",
    unit: str = "packet",
) -> dict:
    return {
        "product_id": pid,
        "product_name": f"Prod {pid}",
        "product_name_bn": f"পণ্য {pid}",
        "category": category,
        "subcategory": subcategory,
        "unit": unit,
        "package_size": f"1 {unit}",
        "perishable_status": perishable,
        "typical_shelf_life_days": shelf_life,
        "storage_type": storage,
        "average_cost_price_poisha": cost_poisha,
        "average_selling_price_poisha": int(cost_poisha * 1.2) if cost_poisha else 0,
        "is_essential_item": is_essential,
    }


def _make_mini_artifact(
    catalog: dict,
    cell_products: dict,
    *,
    cell_n: int = 5,
    area_n: int = 10,
    size_n: int = 20,
    area_cogs: float = 20000.0,
    size_cogs: float = 20000.0,
    premium_n: int = 4,
    pooled_n: int = 28,
) -> dict:
    area = BENCHMARK_AREA_TYPES[0]
    size = "Small"
    exact_cells = {
        f"{a}||{s}": {
            "area_type": a,
            "business_size": s,
            "cohort_outlet_count": cell_n if (a == area and s == size) else 0,
            "meets_min_cohort_threshold": (cell_n >= 5) if (a == area and s == size) else False,
            "median_5d_cogs_bdt": size_cogs if (a == area and s == size) else 0.0,
            "products": cell_products if (a == area and s == size) else {},
        }
        for a in BENCHMARK_AREA_TYPES
        for s in VALID_BUSINESS_SIZES
    }
    by_area = {
        a: {
            "area_type": a,
            "cohort_outlet_count": area_n,
            "meets_min_cohort_threshold": area_n >= 5,
            "median_5d_cogs_bdt": area_cogs,
            "products": cell_products,
        }
        for a in BENCHMARK_AREA_TYPES
    }
    by_size = {
        s: {
            "business_size": s,
            "cohort_outlet_count": premium_n if s == "Premium supermarket" else size_n,
            "meets_min_cohort_threshold": (premium_n >= 5) if s == "Premium supermarket" else (size_n >= 5),
            "median_5d_cogs_bdt": size_cogs,
            "products": cell_products,
        }
        for s in VALID_BUSINESS_SIZES
    }
    pooled = {
        "pooled_sizes": ["Large supermarket", "Premium supermarket"],
        "cohort_outlet_count": pooled_n,
        "meets_min_cohort_threshold": pooled_n >= 5,
        "median_5d_cogs_bdt": size_cogs,
        "products": cell_products,
    }
    return {
        "metadata": {
            "schema_version": "3.2.1-365d",
            "data_provenance": "synthetic_benchmark_cohort",
            "window_isolation_policy": "exclusive_365d_csv_no_sqlite_mix",
            "sales_window_start": SALES_WINDOW_START,
            "sales_window_end": SALES_WINDOW_END,
            "calendar_days": CALENDAR_DAYS,
            "min_cohort_outlets": MIN_COHORT_OUTLETS,
        },
        "catalog": catalog,
        "cohorts": {
            "exact_cells": exact_cells,
            "by_area_type": by_area,
            "by_business_size": by_size,
            "pooled_supermarket": pooled,
        },
    }


def _standard_core_catalog_and_stats() -> tuple[dict, dict]:
    catalog: Dict[str, dict] = {}
    stats: Dict[str, dict] = {}
    subcat_map = {
        "Rice and grains": "Rice",
        "Lentils and pulses": "Lentils",
        "Cooking oil": "Edible oil",
        "Flour and baking ingredients": "Flour",
        "Sugar and salt": "Salt",
        "Eggs": "Eggs",
    }
    for idx, cat in enumerate(CORE_ESSENTIAL_CATEGORIES, start=1):
        pid = f"P_ESS_{idx}"
        catalog[pid] = _make_mini_product(
            pid,
            category=cat,
            subcategory=subcat_map[cat],
            cost_poisha=10000,
            is_essential=True,
            perishable="Perishable" if cat == "Eggs" else "Non-perishable",
            shelf_life=21 if cat == "Eggs" else 365,
        )
        stats[pid] = {
            "product_stocking_outlet_count": 5,
            "stocking_penetration": 1.0,
            "conditional_daily_velocity": 1.0,
            "unconditional_daily_demand_estimate": 1.0,
        }
    return catalog, stats


class TestColdStartEngineAndArtifact(unittest.TestCase):
    def test_artifact_manifest_and_exclusive_365d_metadata(self):
        self.assertTrue(DEFAULT_ARTIFACT_PATH.is_file(), "Generated 365d benchmark artifact missing")
        self.assertTrue(DEFAULT_MANIFEST_PATH.is_file(), "Generated 365d manifest missing")

        artifact = load_benchmark_artifact(use_cache=False)
        manifest = json.loads(DEFAULT_MANIFEST_PATH.read_text(encoding="utf-8"))

        meta = artifact["metadata"]
        self.assertEqual(meta["calendar_days"], 365)
        self.assertEqual(meta["sales_window_start"], "2025-11-16")
        self.assertEqual(meta["sales_window_end"], "2026-11-15")
        self.assertEqual(meta["window_isolation_policy"], "exclusive_365d_csv_no_sqlite_mix")
        self.assertEqual(meta["data_provenance"], "synthetic_benchmark_cohort")

        val = meta["validation_summary"]
        self.assertEqual(val["benchmark_outlet_count"], 200)
        self.assertEqual(val["outlet_id_range"], "OUT001..OUT200")
        self.assertEqual(val["catalog_product_count"], 260)
        self.assertEqual(val["active_outlet_product_links"], 13256)
        self.assertEqual(val["sales_rows_validated"], 834819)
        self.assertEqual(val["distinct_sales_dates_validated"], 365)
        self.assertEqual(val["premium_supermarket_global_outlets"], 4)
        self.assertEqual(val["pooled_supermarket_outlets"], 28)
        self.assertEqual(
            set(manifest["source_files"].keys()),
            {"outlets.csv", "products.csv", "outlet_products.csv", "sales.csv"},
        )
        for info in manifest["source_files"].values():
            self.assertEqual(len(info["sha256"]), 64)

    def test_deterministic_builder_with_skewed_cohort_and_unstocked_zeros(self):
        """
        Build a miniature 200-outlet CSV set twice and assert:
        1) Byte-for-byte identical canonical & file SHA-256 across repeated runs.
        2) conditional_daily_velocity uses MEDIAN across stocking outlets S_p.
        3) unconditional_daily_demand_estimate uses ARITHMETIC MEAN across ALL C
           assigning 0.0 to unstocked outlets.
        4) Proves unconditional != penetration * conditional_median when skewed.
        """
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            ds_dir = tmp_path / "ds"
            ds_dir.mkdir()

            with (ds_dir / "outlets.csv").open("w", encoding="utf-8", newline="") as fh:
                w = csv.writer(fh)
                w.writerow(["outlet_id", "outlet_name", "outlet_type", "business_size", "area_type", "has_refrigeration"])
                for i in range(1, 201):
                    oid = f"OUT{i:03d}"
                    if i <= 5:
                        area, size = "University / student areas", "Micro"
                    elif i <= 15:
                        area, size = "Middle-income residential", "Small"
                    else:
                        non_univ_areas = [a for a in BENCHMARK_AREA_TYPES if a != "University / student areas"]
                        area = non_univ_areas[i % len(non_univ_areas)]
                        size = VALID_BUSINESS_SIZES[i % 4]
                    w.writerow([oid, f"Shop {i}", "Grocery shop", size, area, "True"])

            with (ds_dir / "products.csv").open("w", encoding="utf-8", newline="") as fh:
                w = csv.writer(fh)
                w.writerow([
                    "product_id", "product_name", "product_name_bn", "category", "subcategory",
                    "unit", "package_size", "perishable_status", "typical_shelf_life_days",
                    "storage_type", "average_cost_price_bdt", "average_selling_price_bdt", "is_essential_item",
                ])
                w.writerow([
                    "PRD_SKEW", "Skewed Item", "আইটেম", "Rice and grains", "Rice",
                    "kg", "1 kg", "Non-perishable", "365", "Ambient", "60.0", "75.0", "True",
                ])

            with (ds_dir / "outlet_products.csv").open("w", encoding="utf-8", newline="") as fh:
                w = csv.writer(fh)
                w.writerow(["outlet_product_id", "outlet_id", "product_id", "purchase_cost_bdt", "is_active"])
                for i in (1, 2, 3):
                    w.writerow([f"OP{i}", f"OUT{i:03d}", "PRD_SKEW", "60.0", "True"])
                w.writerow(["OP6", "OUT006", "PRD_SKEW", "60.0", "True"])

            # OUT001: 1/d, OUT002: 1/d, OUT003: 10/d, OUT004 & OUT005: unstocked (0/d)
            # Median over stocking (OUT001..OUT003) = 1.0/d
            # Arithmetic mean over all 5 = (1 + 1 + 10 + 0 + 0) / 5 = 2.4/d != 0.6 * 1.0
            with (ds_dir / "sales.csv").open("w", encoding="utf-8", newline="") as fh:
                w = csv.writer(fh)
                w.writerow(["sale_id", "outlet_id", "product_id", "sale_date", "quantity_sold"])
                start = date(2025, 11, 16)
                sid = 1
                for d_idx in range(365):
                    dt = (start + timedelta(days=d_idx)).isoformat()
                    w.writerow([f"S{sid}", "OUT001", "PRD_SKEW", dt, 1]); sid += 1
                    w.writerow([f"S{sid}", "OUT002", "PRD_SKEW", dt, 1]); sid += 1
                    w.writerow([f"S{sid}", "OUT003", "PRD_SKEW", dt, 10]); sid += 1
                    w.writerow([f"S{sid}", "OUT006", "PRD_SKEW", dt, 1]); sid += 1

            art1_path, man1_path = tmp_path / "a1.json", tmp_path / "m1.json"
            art2_path, man2_path = tmp_path / "a2.json", tmp_path / "m2.json"

            art1, man1 = build_cold_start_benchmark(ds_dir, art1_path, man1_path)
            _, man2 = build_cold_start_benchmark(ds_dir, art2_path, man2_path)

            self.assertEqual(man1["artifact_canonical_json_sha256"], man2["artifact_canonical_json_sha256"])
            self.assertEqual(man1["artifact_file_sha256"], man2["artifact_file_sha256"])
            self.assertEqual(art1_path.read_bytes(), art2_path.read_bytes())

            cell = art1["cohorts"]["exact_cells"]["University / student areas||Micro"]
            pstats = cell["products"]["PRD_SKEW"]
            self.assertEqual(cell["cohort_outlet_count"], 5)
            self.assertEqual(pstats["product_stocking_outlet_count"], 3)
            self.assertAlmostEqual(pstats["stocking_penetration"], 0.6)
            self.assertAlmostEqual(pstats["conditional_daily_velocity"], 1.0)
            self.assertAlmostEqual(pstats["unconditional_daily_demand_estimate"], 2.4)
            self.assertNotAlmostEqual(
                pstats["unconditional_daily_demand_estimate"],
                pstats["stocking_penetration"] * pstats["conditional_daily_velocity"],
            )

    def test_tampered_artifact_checksum_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            artifact = load_benchmark_artifact(use_cache=False)
            manifest = json.loads(DEFAULT_MANIFEST_PATH.read_text(encoding="utf-8"))
            bad_art = tmp_path / "bad.json"
            bad_man = tmp_path / "bad.manifest.json"
            bad_art.write_text(json.dumps(artifact) + "\n# tampered\n", encoding="utf-8")
            bad_man.write_text(json.dumps(manifest), encoding="utf-8")

            with self.assertRaisesRegex(BenchmarkArtifactError, "checksum mismatch"):
                load_benchmark_artifact(bad_art, bad_man, use_cache=False)

    def test_cohort_tiers_min_size_and_premium_supermarket_pooling(self):
        artifact = load_benchmark_artifact()

        # Tier 1: Middle-income residential x Small (N=14 >= 5)
        t1 = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type="Middle-income residential",
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=30000,
                budget_confirmed=True,
            ),
            artifact=artifact,
        )
        self.assertEqual(t1.matching_profile["cohort_tier"], "TIER_1_EXACT_PEER")
        self.assertEqual(t1.matching_profile["cohort_confidence"], "STANDARD")
        self.assertGreaterEqual(t1.matching_profile["cohort_outlet_count"], MIN_COHORT_OUTLETS)

        # Tier 2: Rural-market x Large supermarket (cell N=0 -> falls back to area N=10 scaled)
        t2 = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type="Rural-market or peri-urban areas",
                business_size="Large supermarket",
                has_refrigeration=True,
                initial_product_budget_bdt=230000,
                budget_confirmed=True,
            ),
            artifact=artifact,
        )
        self.assertEqual(t2.matching_profile["cohort_tier"], "TIER_2_AREA_SCALED")
        self.assertEqual(t2.matching_profile["target_cell_outlet_count"], 0)
        self.assertEqual(t2.matching_profile["cohort_outlet_count"], 10)
        self.assertEqual(t2.matching_profile["cohort_confidence"], "SCALED_FALLBACK")

        # Tier 2 with Premium supermarket (cell N=2 < 5, global N=4 < 5 -> pooled Supermarket scale anchor)
        t2_prem = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type="Middle-income residential",
                business_size="Premium supermarket",
                has_refrigeration=True,
                initial_product_budget_bdt=230000,
                budget_confirmed=True,
            ),
            artifact=artifact,
        )
        self.assertEqual(t2_prem.matching_profile["cohort_tier"], "TIER_2_AREA_SCALED")
        self.assertEqual(t2_prem.matching_profile["cohort_confidence"], "LOW_SAMPLE_POOLED_SCALE")
        joined_warnings = " ".join(t2_prem.warnings)
        self.assertIn("4 outlets", joined_warnings)
        self.assertIn("not independently statistically reliable", joined_warnings)

        # Tier 3: Mixed area_type + Micro -> global Micro cohort (N=50)
        t3 = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type="mixed",
                business_size="Micro",
                has_refrigeration=False,
                initial_product_budget_bdt=11000,
                budget_confirmed=True,
            ),
            artifact=artifact,
        )
        self.assertEqual(t3.matching_profile["cohort_tier"], "TIER_3_GLOBAL_SIZE")
        self.assertEqual(t3.matching_profile["cohort_outlet_count"], 50)

        # Tier 4: Mixed area_type + Premium supermarket (global N=4 < 5 -> pooled Supermarket N=28)
        t4_prem = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type=None,
                business_size="Premium supermarket",
                has_refrigeration=True,
                initial_product_budget_bdt=230000,
                budget_confirmed=True,
            ),
            artifact=artifact,
        )
        self.assertEqual(t4_prem.matching_profile["cohort_tier"], "TIER_4_SUPERMARKET_POOLED")
        self.assertEqual(t4_prem.matching_profile["cohort_outlet_count"], 28)
        self.assertEqual(t4_prem.matching_profile["cohort_confidence"], "LOW_SAMPLE_COHORT_FALLBACK")
        self.assertIn("pooled with Large supermarket", t4_prem.matching_profile["fallback_reason"])

    def test_dhaka_zone_is_purely_geographic(self):
        artifact = load_benchmark_artifact()
        r1 = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type="Middle-income residential",
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=30000,
                budget_confirmed=True,
                zone_id="DHA-01",
                neighbourhood="Dhanmondi",
            ),
            artifact=artifact,
        )
        r6 = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type="Middle-income residential",
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=30000,
                budget_confirmed=True,
                zone_id="DHA-06",
                neighbourhood="Mohammadpur",
            ),
            artifact=artifact,
        )
        self.assertEqual(r1.location_context["zone_id"], "DHA-01")
        self.assertEqual(r6.location_context["zone_id"], "DHA-06")
        self.assertTrue(r1.location_context["geographic_role_only"])
        self.assertEqual(
            [(i.product_id, i.recommended_initial_qty, i.score) for i in r1.items],
            [(i.product_id, i.recommended_initial_qty, i.score) for i in r6.items],
        )

    def test_formula_a_scoring_and_unconditional_opening_quantity(self):
        catalog, stats = _standard_core_catalog_and_stats()
        catalog["N1"] = _make_mini_product("N1", category="Beverages", subcategory="Tea", cost_poisha=1000, is_essential=False, shelf_life=365)
        catalog["N2"] = _make_mini_product("N2", category="Spices", subcategory="Turmeric", cost_poisha=1000, is_essential=False, shelf_life=365)
        stats["N1"] = {
            "product_stocking_outlet_count": 3,
            "stocking_penetration": 0.6,
            "conditional_daily_velocity": 10.0,
            "unconditional_daily_demand_estimate": 0.4,
        }
        stats["N2"] = {
            "product_stocking_outlet_count": 4,
            "stocking_penetration": 0.8,
            "conditional_daily_velocity": 5.0,
            "unconditional_daily_demand_estimate": 1.0,
        }
        mini = _make_mini_artifact(catalog, stats, cell_n=5)
        res = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type=BENCHMARK_AREA_TYPES[0],
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=50000,
                budget_confirmed=True,
            ),
            artifact=mini,
        )
        by_id = {i.product_id: i for i in res.items}
        n1 = by_id["N1"]
        self.assertAlmostEqual(n1.peer_conditional_daily_velocity, 10.0)
        self.assertAlmostEqual(n1.expected_new_shop_daily_demand, 0.4)
        # Quantity MUST use ceil(0.4 * 5) = 2, NOT ceil(10.0 * 5) = 50
        self.assertEqual(n1.recommended_initial_qty, 2)

        # Formula A score check: p90 of [1,1,1,1,1,1,5,10] -> idx = 0.9 * 7 = 6.3 -> 6.5
        p90 = 6.5
        expected_score = round(0.45 * 0.6 + 0.30 * min(1.0, 10.0 / p90) + 0.20 * 0.0 + 0.05 * 1.0, 6)
        self.assertAlmostEqual(n1.score, expected_score)

    def test_essential_fallback_vs_non_essential_exclusion(self):
        catalog, stats = _standard_core_catalog_and_stats()
        stats["P_ESS_1"] = {
            "product_stocking_outlet_count": 2,
            "stocking_penetration": 0.4,
            "conditional_daily_velocity": 0.0,
            "unconditional_daily_demand_estimate": 0.0,
        }
        catalog["NON_ESS_LOW"] = _make_mini_product("NON_ESS_LOW", category="Snacks", subcategory="Chips", cost_poisha=1000, is_essential=False)
        stats["NON_ESS_LOW"] = {
            "product_stocking_outlet_count": 2,
            "stocking_penetration": 0.4,
            "conditional_daily_velocity": 5.0,
            "unconditional_daily_demand_estimate": 2.0,
        }
        mini = _make_mini_artifact(catalog, stats, cell_n=5)
        res = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type=BENCHMARK_AREA_TYPES[0],
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=50000,
                budget_confirmed=True,
            ),
            artifact=mini,
        )
        by_id = {i.product_id: i for i in res.items}
        self.assertNotIn("NON_ESS_LOW", by_id)
        self.assertEqual(res.budget_summary["excluded_insufficient_peer_demand_count"], 1)
        self.assertEqual(by_id["P_ESS_1"].demand_confidence, "INSUFFICIENT_PEER_DEMAND_FALLBACK")
        self.assertIn(by_id["P_ESS_1"].recommended_initial_qty, (1, 2))
        self.assertTrue(any("conservative 1–2 unit fallback" in w for w in res.warnings))

    def test_perishable_shelf_life_edge_cases(self):
        cases = [
            (None, None, None, True),
            (-3, None, None, True),
            (0, None, None, True),
            (1, 0, None, True),
            (2, 0, None, True),
            (3, 1, 1, False),
            (4, 1, 1, False),
            (5, 2, 2, False),
            (7, 3, 3, False),
            (20, 9, 5, False),
            (21, 10, 5, False),
            (30, 14, 5, False),
        ]
        for shelf_life, expected_cap, expected_effective_5d, must_exclude in cases:
            with self.subTest(shelf_life=shelf_life):
                self.assertEqual(compute_strict_perishable_cap(shelf_life), expected_cap)

                catalog, stats = _standard_core_catalog_and_stats()
                pid = "PERISH_TEST"
                catalog[pid] = _make_mini_product(
                    pid,
                    category="Vegetables",
                    subcategory="Fresh veg",
                    cost_poisha=4000,
                    is_essential=False,
                    perishable="Perishable",
                    shelf_life=shelf_life,
                    storage="Ambient",
                )
                stats[pid] = {
                    "product_stocking_outlet_count": 5,
                    "stocking_penetration": 1.0,
                    "conditional_daily_velocity": 2.0,
                    "unconditional_daily_demand_estimate": 2.0,
                }
                mini = _make_mini_artifact(catalog, stats, cell_n=5)
                res = generate_cold_start_recommendations(
                    ColdStartRequest(
                        area_type=BENCHMARK_AREA_TYPES[0],
                        business_size="Small",
                        has_refrigeration=True,
                        initial_product_budget_bdt=50000,
                        budget_confirmed=True,
                        base_coverage_days=5,
                    ),
                    artifact=mini,
                )
                rec_ids = {i.product_id: i for i in res.items}
                rev_ids = {m.product_id: m for m in res.manual_review_items}

                if must_exclude:
                    self.assertNotIn(pid, rec_ids)
                    self.assertIn(pid, rev_ids)
                else:
                    self.assertIn(pid, rec_ids)
                    eff = rec_ids[pid].suggested_coverage_days
                    self.assertEqual(eff, expected_effective_5d)
                    self.assertLess(eff, 0.5 * shelf_life)

    def test_refrigeration_gate_excludes_all_chilled_items(self):
        artifact = load_benchmark_artifact()
        no_fridge = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type="Middle-income residential",
                business_size="Medium",
                has_refrigeration=False,
                initial_product_budget_bdt=43500,
                budget_confirmed=True,
            ),
            artifact=artifact,
        )
        self.assertTrue(all(i.storage_type != "Chilled" for i in no_fridge.items))
        self.assertTrue(all(m.storage_type != "Chilled" for m in no_fridge.manual_review_items))
        self.assertEqual(no_fridge.budget_summary["excluded_refrigeration_count"], 28)

    def test_subcategory_diversity_caps_pass1_and_pass2(self):
        catalog, stats = _standard_core_catalog_and_stats()
        for idx in range(2, 5):
            pid = f"EGG_VAR_{idx}"
            catalog[pid] = _make_mini_product(
                pid, category="Eggs", subcategory="Eggs", cost_poisha=12000, is_essential=True, perishable="Perishable", shelf_life=21
            )
            stats[pid] = {
                "product_stocking_outlet_count": 5,
                "stocking_penetration": 1.0,
                "conditional_daily_velocity": 2.0,
                "unconditional_daily_demand_estimate": 2.0,
            }
        for idx in range(1, 5):
            pid = f"BISC_{idx}"
            catalog[pid] = _make_mini_product(pid, category="Biscuits and snacks", subcategory="Biscuits", cost_poisha=3000, is_essential=False)
            stats[pid] = {
                "product_stocking_outlet_count": 5,
                "stocking_penetration": 1.0,
                "conditional_daily_velocity": 1.5,
                "unconditional_daily_demand_estimate": 1.5,
            }

        mini = _make_mini_artifact(catalog, stats, cell_n=5)
        res = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type=BENCHMARK_AREA_TYPES[0],
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=50000,
                budget_confirmed=True,
            ),
            artifact=mini,
        )
        pass1_subcats: Dict[str, int] = {}
        total_subcats: Dict[str, int] = {}
        for item in res.items:
            total_subcats[item.subcategory] = total_subcats.get(item.subcategory, 0) + 1
            if item.priority_tier == "ESSENTIAL_CORE":
                pass1_subcats[item.subcategory] = pass1_subcats.get(item.subcategory, 0) + 1

        self.assertTrue(all(cnt <= 1 for cnt in pass1_subcats.values()))
        self.assertTrue(all(cnt <= 2 for cnt in total_subcats.values()))

    def test_budget_confirmation_integer_poisha_cap_and_compression(self):
        artifact = load_benchmark_artifact()

        with self.assertRaisesRegex(ColdStartValidationError, "budget_confirmed=true"):
            generate_cold_start_recommendations(
                ColdStartRequest(
                    area_type="Middle-income residential",
                    business_size="Micro",
                    has_refrigeration=False,
                    initial_product_budget_bdt=11000,
                    budget_confirmed=False,
                ),
                artifact=artifact,
            )

        sugg = get_editable_budget_suggestion("Micro")
        self.assertEqual(sugg.suggested_product_budget_bdt, 11000.0)
        self.assertTrue(sugg.requires_explicit_confirmation)
        self.assertIn("NOT represent total business startup cost", BUDGET_SCOPE_NOTICE)

        # Use Small @ 500 BDT where 5d staples exceed 500 BDT, forcing coverage compression
        tight = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type="Lower-income / dense urban residential",
                business_size="Small",
                has_refrigeration=False,
                initial_product_budget_bdt=500.0,
                budget_confirmed=True,
            ),
            artifact=artifact,
        )
        self.assertEqual(tight.budget_summary["budget_adequacy"], "COMPRESSED_COVERAGE")
        self.assertLess(tight.budget_summary["coverage_days_applied"], 5)
        self.assertLessEqual(tight.budget_summary["estimated_total_investment_poisha"], 50000)

        incomplete = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type="Lower-income / dense urban residential",
                business_size="Micro",
                has_refrigeration=False,
                initial_product_budget_bdt=120.0,
                budget_confirmed=True,
            ),
            artifact=artifact,
        )
        self.assertEqual(incomplete.budget_summary["budget_adequacy"], "INCOMPLETE_ESSENTIAL_BASKET")
        self.assertGreater(len(incomplete.budget_summary["essential_categories_missing"]), 0)
        self.assertLessEqual(incomplete.budget_summary["estimated_total_investment_poisha"], 12000)

        tiny = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type="Lower-income / dense urban residential",
                business_size="Micro",
                has_refrigeration=False,
                initial_product_budget_bdt=5.0,
                budget_confirmed=True,
            ),
            artifact=artifact,
        )
        self.assertEqual(tiny.budget_summary["budget_adequacy"], "BUDGET_BELOW_MINIMUM_SKU_COST")
        self.assertEqual(tiny.items, [])
        self.assertEqual(tiny.budget_summary["estimated_total_investment_poisha"], 0)

    def test_invalid_product_costs_excluded_safely(self):
        catalog, stats = _standard_core_catalog_and_stats()
        catalog["BAD_COST_0"] = _make_mini_product("BAD_COST_0", cost_poisha=0, is_essential=False)
        stats["BAD_COST_0"] = {
            "product_stocking_outlet_count": 5,
            "stocking_penetration": 1.0,
            "conditional_daily_velocity": 5.0,
            "unconditional_daily_demand_estimate": 5.0,
        }
        mini = _make_mini_artifact(catalog, stats, cell_n=5)
        res = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type=BENCHMARK_AREA_TYPES[0],
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=30000,
                budget_confirmed=True,
            ),
            artifact=mini,
        )
        self.assertTrue(all(i.product_id != "BAD_COST_0" for i in res.items))
        self.assertEqual(res.budget_summary["excluded_invalid_cost_count"], 1)

    def test_provenance_seasonal_disabled_and_zero_db_mutation(self):
        db_path = PROJECT_ROOT / "bazarbondhu.db"
        self.assertTrue(db_path.is_file())

        def snapshot_counts():
            conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
            try:
                return tuple(
                    conn.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0]
                    for tbl in ("outlets", "products", "outlet_products", "inventory_batches", "sales")
                )
            finally:
                conn.close()

        before = snapshot_counts()
        res = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type="Middle-income residential",
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=30000,
                budget_confirmed=True,
                zone_id="DHA-01",
                neighbourhood="Dhanmondi",
            )
        )
        after = snapshot_counts()

        self.assertEqual(before, after)
        self.assertEqual(res.data_provenance, "synthetic_benchmark_cohort")
        self.assertFalse(res.seasonal_uplift_applied)
        self.assertTrue(all(i.data_provenance == "synthetic_benchmark_cohort" for i in res.items))

    # -------------------------------------------------------------------------
    # F1 Remediation Tests: Fail-Closed Manifest Verification & Cache Isolation
    # -------------------------------------------------------------------------

    def test_f1_missing_invalid_empty_manifest_and_cache_isolation(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            art_copy = tmp_path / "art.json"
            man_valid = tmp_path / "valid.manifest.json"
            man_missing = tmp_path / "does_not_exist.manifest.json"
            man_bad_json = tmp_path / "bad_json.manifest.json"
            man_no_sha = tmp_path / "no_sha.manifest.json"
            man_wrong_sha = tmp_path / "wrong_sha.manifest.json"

            art_copy.write_bytes(DEFAULT_ARTIFACT_PATH.read_bytes())
            man_valid.write_bytes(DEFAULT_MANIFEST_PATH.read_bytes())
            man_bad_json.write_text("{not valid json", encoding="utf-8")

            valid_data = json.loads(DEFAULT_MANIFEST_PATH.read_text(encoding="utf-8"))
            no_sha_data = dict(valid_data)
            no_sha_data.pop("artifact_file_sha256", None)
            man_no_sha.write_text(json.dumps(no_sha_data), encoding="utf-8")

            wrong_sha_data = dict(valid_data)
            wrong_sha_data["artifact_file_sha256"] = "0" * 64
            man_wrong_sha.write_text(json.dumps(wrong_sha_data), encoding="utf-8")

            # Cache with valid manifest first
            loaded = load_benchmark_artifact(art_copy, man_valid, use_cache=True)
            self.assertEqual(loaded["metadata"]["calendar_days"], 365)

            # Same art_copy + different manifests MUST NOT hit cached man_valid entry
            with self.assertRaisesRegex(BenchmarkArtifactError, "manifest not found"):
                load_benchmark_artifact(art_copy, man_missing, use_cache=True)
            with self.assertRaisesRegex(BenchmarkArtifactError, "Invalid benchmark manifest JSON"):
                load_benchmark_artifact(art_copy, man_bad_json, use_cache=True)
            with self.assertRaisesRegex(BenchmarkArtifactError, "missing valid 64-char hex"):
                load_benchmark_artifact(art_copy, man_no_sha, use_cache=True)
            with self.assertRaisesRegex(BenchmarkArtifactError, "checksum mismatch"):
                load_benchmark_artifact(art_copy, man_wrong_sha, use_cache=True)

            # Explicit manifest_path=None skips manifest validation cleanly
            unverified = load_benchmark_artifact(art_copy, None, use_cache=True)
            self.assertEqual(unverified["metadata"]["calendar_days"], 365)

    # -------------------------------------------------------------------------
    # F2 Remediation Tests: Cheapest Recovery, Borderline 800-1000 & Stage 1B
    # -------------------------------------------------------------------------

    def test_f2_borderline_800_1000_and_incomplete_essential_basket_no_stage1b_leak(self):
        artifact = load_benchmark_artifact()
        for bdt in (800.0, 900.0, 1000.0):
            res = generate_cold_start_recommendations(
                ColdStartRequest(
                    area_type="Middle-income residential",
                    business_size="Small",
                    has_refrigeration=True,
                    initial_product_budget_bdt=bdt,
                    budget_confirmed=True,
                    base_coverage_days=5,
                ),
                artifact=artifact,
            )
            self.assertEqual(res.budget_summary["budget_adequacy"], "ADEQUATE")
            self.assertEqual(res.budget_summary["coverage_days_applied"], 5)
            self.assertEqual(res.budget_summary["essential_categories_missing"], [])
            self.assertLessEqual(
                res.budget_summary["estimated_total_investment_poisha"],
                int(round(bdt * 100)),
            )

        # Synthetic trap:
        # 1) Rice has pricey high-score SKU (500 BDT/u -> 2500 at 5d) and cheap SKU (20 BDT/u -> 100 at 5d).
        # 2) Cooking oil costs 200 BDT/u (1000 at 5d; 200 at 1d), other 4 core staples cost 20 BDT/u.
        # 3) Sugar (secondary subcategory in "Sugar and salt") costs 30 BDT/u.
        # With budget=200 BDT (20000 poisha), cheapest 1d Oil=200 + others=80 > 200 so Oil stays missing!
        # Stage 1B MUST NOT buy Sugar while Cooking oil is still missing.
        catalog, stats = _standard_core_catalog_and_stats()
        catalog["P_ESS_1"]["average_cost_price_poisha"] = 50000  # High-score pricey Rice
        stats["P_ESS_1"]["conditional_daily_velocity"] = 5.0
        catalog["P_RICE_CHEAP"] = _make_mini_product(
            "P_RICE_CHEAP", category="Rice and grains", subcategory="Rice", cost_poisha=2000, is_essential=True
        )
        stats["P_RICE_CHEAP"] = {
            "product_stocking_outlet_count": 5,
            "stocking_penetration": 0.6,
            "conditional_daily_velocity": 1.0,
            "unconditional_daily_demand_estimate": 1.0,
        }
        catalog["P_ESS_3"]["average_cost_price_poisha"] = 20000  # Cooking oil = 200 BDT
        for pid in ("P_ESS_2", "P_ESS_4", "P_ESS_5", "P_ESS_6"):
            catalog[pid]["average_cost_price_poisha"] = 2000
        catalog["P_SUGAR_SEC"] = _make_mini_product(
            "P_SUGAR_SEC", category="Sugar and salt", subcategory="Sugar", cost_poisha=3000, is_essential=True
        )
        stats["P_SUGAR_SEC"] = {
            "product_stocking_outlet_count": 5,
            "stocking_penetration": 0.9,
            "conditional_daily_velocity": 1.0,
            "unconditional_daily_demand_estimate": 1.0,
        }
        mini = _make_mini_artifact(catalog, stats, cell_n=5)

        # Budget = 1550 BDT: 5d cheapest staples cost 1500 BDT (score-first picks 2500 BDT Rice -> fails),
        # so cheapest-essential recovery MUST recover all 6 core categories at full 5d coverage!
        recovered = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type=BENCHMARK_AREA_TYPES[0],
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=1550.0,
                budget_confirmed=True,
                base_coverage_days=5,
            ),
            artifact=mini,
        )
        self.assertEqual(recovered.budget_summary["budget_adequacy"], "ADEQUATE")
        self.assertEqual(recovered.budget_summary["coverage_days_applied"], 5)
        self.assertIn("P_RICE_CHEAP", {i.product_id for i in recovered.items})

        # Budget = 150 BDT: Oil (200 BDT) is unaffordable -> INCOMPLETE_ESSENTIAL_BASKET
        # Sugar (30 BDT) MUST NOT be purchased in Stage 1B while Cooking oil is missing!
        incomplete = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type=BENCHMARK_AREA_TYPES[0],
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=150.0,
                budget_confirmed=True,
                base_coverage_days=5,
            ),
            artifact=mini,
        )
        self.assertEqual(incomplete.budget_summary["budget_adequacy"], "INCOMPLETE_ESSENTIAL_BASKET")
        self.assertIn("Cooking oil", incomplete.budget_summary["essential_categories_missing"])
        self.assertNotIn("P_SUGAR_SEC", {i.product_id for i in incomplete.items})
        self.assertLessEqual(incomplete.budget_summary["estimated_total_investment_poisha"], 15000)

    # -------------------------------------------------------------------------
    # F3 Remediation Tests: Builder Rejections, Tier 2 Scaling, Chilled & Bounds
    # -------------------------------------------------------------------------

    def _write_valid_mini_csv_dir(self, ds_dir: Path) -> None:
        ds_dir.mkdir(exist_ok=True)
        with (ds_dir / "outlets.csv").open("w", encoding="utf-8", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["outlet_id", "outlet_name", "outlet_type", "business_size", "area_type", "has_refrigeration"])
            for i in range(1, 201):
                w.writerow([f"OUT{i:03d}", f"Shop {i}", "Grocery shop", "Small", BENCHMARK_AREA_TYPES[0], "True"])
        with (ds_dir / "products.csv").open("w", encoding="utf-8", newline="") as fh:
            w = csv.writer(fh)
            w.writerow([
                "product_id", "product_name", "product_name_bn", "category", "subcategory",
                "unit", "package_size", "perishable_status", "typical_shelf_life_days",
                "storage_type", "average_cost_price_bdt", "average_selling_price_bdt", "is_essential_item",
            ])
            w.writerow([
                "PRD001", "Rice", "চাল", "Rice and grains", "Rice",
                "kg", "1 kg", "Non-perishable", "365", "Ambient", "60.0", "75.0", "True",
            ])
        with (ds_dir / "outlet_products.csv").open("w", encoding="utf-8", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["outlet_product_id", "outlet_id", "product_id", "purchase_cost_bdt", "is_active"])
            w.writerow(["OP1", "OUT001", "PRD001", "60.0", "True"])
        with (ds_dir / "sales.csv").open("w", encoding="utf-8", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["sale_id", "outlet_id", "product_id", "sale_date", "quantity_sold"])
            start = date(2025, 11, 16)
            for d_idx in range(365):
                dt = (start + timedelta(days=d_idx)).isoformat()
                w.writerow([f"S{d_idx+1}", "OUT001", "PRD001", dt, 1])

    def test_f3_builder_rejects_invalid_inputs(self):
        # 1) Missing CSV
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(FileNotFoundError):
                build_cold_start_benchmark(Path(tmp), None, None)

        # 2) Non-benchmark outlet OUT201
        with tempfile.TemporaryDirectory() as tmp:
            ds = Path(tmp) / "ds"
            self._write_valid_mini_csv_dir(ds)
            with (ds / "outlets.csv").open("a", encoding="utf-8", newline="") as fh:
                csv.writer(fh).writerow(["OUT201", "Extra", "Grocery shop", "Small", BENCHMARK_AREA_TYPES[0], "True"])
            with self.assertRaisesRegex(ValueError, "Invalid benchmark outlet_id"):
                build_cold_start_benchmark(ds, None, None)

        # 3) Out-of-window sale_date (e.g. 2026-11-16)
        with tempfile.TemporaryDirectory() as tmp:
            ds = Path(tmp) / "ds"
            self._write_valid_mini_csv_dir(ds)
            with (ds / "sales.csv").open("a", encoding="utf-8", newline="") as fh:
                csv.writer(fh).writerow(["SX", "OUT001", "PRD001", "2026-11-16", 1])
            with self.assertRaisesRegex(ValueError, "outside approved 365-day window"):
                build_cold_start_benchmark(ds, None, None)

        # 4) Zero or negative quantity_sold
        for bad_qty in (0, -2):
            with tempfile.TemporaryDirectory() as tmp:
                ds = Path(tmp) / "ds"
                self._write_valid_mini_csv_dir(ds)
                with (ds / "sales.csv").open("a", encoding="utf-8", newline="") as fh:
                    csv.writer(fh).writerow(["SZ", "OUT001", "PRD001", "2025-12-01", bad_qty])
                with self.assertRaisesRegex(ValueError, "Non-positive quantity_sold"):
                    build_cold_start_benchmark(ds, None, None)

        # 5) Sale for unstocked (outlet, product) pair
        with tempfile.TemporaryDirectory() as tmp:
            ds = Path(tmp) / "ds"
            self._write_valid_mini_csv_dir(ds)
            with (ds / "sales.csv").open("a", encoding="utf-8", newline="") as fh:
                csv.writer(fh).writerow(["SU", "OUT002", "PRD001", "2025-12-01", 1])
            with self.assertRaisesRegex(ValueError, "Sale for unstocked pair"):
                build_cold_start_benchmark(ds, None, None)

    def test_f3_tier2_scale_ratio_clamping_and_zero_cogs_guard(self):
        catalog, stats = _standard_core_catalog_and_stats()
        # Verify exact scaling: area_cogs=10000, size_cogs=25000 -> r_scale = 2.5
        mini_25 = _make_mini_artifact(catalog, stats, cell_n=2, area_n=10, area_cogs=10000.0, size_cogs=25000.0)
        res_25 = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type=BENCHMARK_AREA_TYPES[0],
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=50000,
                budget_confirmed=True,
            ),
            artifact=mini_25,
        )
        self.assertEqual(res_25.matching_profile["cohort_tier"], "TIER_2_AREA_SCALED")
        self.assertAlmostEqual(res_25.matching_profile["scale_ratio"], 2.5)
        self.assertAlmostEqual(res_25.items[0].peer_conditional_daily_velocity, 2.5)
        self.assertAlmostEqual(res_25.items[0].expected_new_shop_daily_demand, 2.5)

        # Upper clamp 4.0 (size_cogs=100000 / area_cogs=10000 = 10 -> 4.0)
        mini_hi = _make_mini_artifact(catalog, stats, cell_n=2, area_n=10, area_cogs=10000.0, size_cogs=100000.0)
        res_hi = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type=BENCHMARK_AREA_TYPES[0],
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=50000,
                budget_confirmed=True,
            ),
            artifact=mini_hi,
        )
        self.assertAlmostEqual(res_hi.matching_profile["scale_ratio"], 4.0)

        # Lower clamp 0.25 (size_cogs=1000 / area_cogs=20000 = 0.05 -> 0.25)
        mini_lo = _make_mini_artifact(catalog, stats, cell_n=2, area_n=10, area_cogs=20000.0, size_cogs=1000.0)
        res_lo = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type=BENCHMARK_AREA_TYPES[0],
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=50000,
                budget_confirmed=True,
            ),
            artifact=mini_lo,
        )
        self.assertAlmostEqual(res_lo.matching_profile["scale_ratio"], 0.25)

        # area_cogs == 0 guard -> fallback ratio = 1.0 (no ZeroDivisionError)
        mini_zero = _make_mini_artifact(catalog, stats, cell_n=2, area_n=10, area_cogs=0.0, size_cogs=25000.0)
        res_zero = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type=BENCHMARK_AREA_TYPES[0],
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=50000,
                budget_confirmed=True,
            ),
            artifact=mini_zero,
        )
        self.assertAlmostEqual(res_zero.matching_profile["scale_ratio"], 1.0)

    def test_f3_refrigeration_true_recommends_safe_chilled_items_on_real_artifact(self):
        artifact = load_benchmark_artifact()
        with_fridge = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type="Middle-income residential",
                business_size="Medium",
                has_refrigeration=True,
                initial_product_budget_bdt=43500,
                budget_confirmed=True,
            ),
            artifact=artifact,
        )
        chilled = [i for i in with_fridge.items if i.storage_type == "Chilled"]
        self.assertGreater(len(chilled), 0)
        self.assertEqual(with_fridge.budget_summary["excluded_refrigeration_count"], 0)
        for item in chilled:
            self.assertIn("Chilled", item.storage_warning or item.storage_type)
            if item.perishable_status == "Perishable":
                self.assertLess(item.suggested_coverage_days, 0.5 * item.typical_shelf_life_days)

    def test_f3_invalid_budget_and_coverage_bounds(self):
        artifact = load_benchmark_artifact()
        for bad_budget in (0.0, -50.0, float("nan"), float("inf"), 0.004):
            with self.subTest(bad_budget=bad_budget):
                with self.assertRaises(ColdStartValidationError):
                    generate_cold_start_recommendations(
                        ColdStartRequest(
                            area_type="Middle-income residential",
                            business_size="Micro",
                            has_refrigeration=False,
                            initial_product_budget_bdt=bad_budget,
                            budget_confirmed=True,
                        ),
                        artifact=artifact,
                    )

        for bad_cov in (2, 15):
            with self.subTest(bad_cov=bad_cov):
                with self.assertRaisesRegex(ColdStartValidationError, "base_coverage_days"):
                    generate_cold_start_recommendations(
                        ColdStartRequest(
                            area_type="Middle-income residential",
                            business_size="Micro",
                            has_refrigeration=False,
                            initial_product_budget_bdt=11000.0,
                            budget_confirmed=True,
                            base_coverage_days=bad_cov,
                        ),
                        artifact=artifact,
                    )

    # -------------------------------------------------------------------------
    # F4 Remediation Tests: Zone & Neighbourhood Validation Error Consistency
    # -------------------------------------------------------------------------

    def test_f4_invalid_zone_and_neighbourhood_raise_cold_start_validation_error(self):
        artifact = load_benchmark_artifact()
        bad_location_cases = [
            ("DHA-99", "Dhanmondi"),      # Unknown zone ID
            ("DHA-01", None),             # Missing neighbourhood when zone supplied
            ("DHA-01", "Banani"),         # Cross-zone mismatch (Banani belongs to DHA-03)
            ("DHA-01", "Motijheel"),      # Unsupported neighbourhood for DHA-01
        ]
        for z_id, nb in bad_location_cases:
            with self.subTest(zone_id=z_id, neighbourhood=nb):
                with self.assertRaises(ColdStartValidationError):
                    generate_cold_start_recommendations(
                        ColdStartRequest(
                            area_type="Middle-income residential",
                            business_size="Small",
                            has_refrigeration=True,
                            initial_product_budget_bdt=30000.0,
                            budget_confirmed=True,
                            zone_id=z_id,
                            neighbourhood=nb,
                        ),
                        artifact=artifact,
                    )

    # -------------------------------------------------------------------------
    # F5 Remediation Tests: Coverage Ladder (10d->5d), Pass 2 Filter & p90
    # -------------------------------------------------------------------------

    def test_f5_coverage_ladder_steps_through_5d_from_10d(self):
        catalog, stats = _standard_core_catalog_and_stats()
        # Each of the 6 essentials costs 100 BDT/u with unconditional_daily_demand = 1.0/d.
        # At 10d -> 10 units * 100 * 6 = 6000 BDT.
        # At 5d  ->  5 units * 100 * 6 = 3000 BDT.
        # With budget = 3200 BDT, 10d exceeds budget, so ladder MUST stop at 5d (NOT jump to 3d!).
        mini = _make_mini_artifact(catalog, stats, cell_n=5)
        res = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type=BENCHMARK_AREA_TYPES[0],
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=3200.0,
                budget_confirmed=True,
                base_coverage_days=10,
            ),
            artifact=mini,
        )
        self.assertEqual(res.budget_summary["budget_adequacy"], "COMPRESSED_COVERAGE")
        self.assertEqual(res.budget_summary["coverage_days_applied"], 5)

    def test_f5_pass2_excludes_low_stock_fallbacks_and_p90_ignores_fallback_distortion(self):
        catalog, stats = _standard_core_catalog_and_stats()
        # Add 20 zero-velocity fallback essential SKUs (n_stock=0) -> must NOT distort p90 of COHORT_ESTIMATE SKUs
        for idx in range(1, 21):
            pid = f"P_ZERO_FB_{idx}"
            catalog[pid] = _make_mini_product(
                pid, category="Rice and grains", subcategory=f"Sub_{idx}", cost_poisha=10000, is_essential=True
            )
        # Add a low-stock fallback essential variant inside an already-covered subcategory (n_stock=2 < 3)
        catalog["P_LOW_ESS_SUB"] = _make_mini_product(
            "P_LOW_ESS_SUB", category="Rice and grains", subcategory="Rice", cost_poisha=5000, is_essential=True
        )
        stats["P_LOW_ESS_SUB"] = {
            "product_stocking_outlet_count": 2,
            "stocking_penetration": 0.4,
            "conditional_daily_velocity": 20.0,  # noisy outlier must NOT enter Pass 2 or p90!
            "unconditional_daily_demand_estimate": 1.0,
        }
        # Two COHORT_ESTIMATE non-essential items with cond velocities 2.0 and 10.0
        catalog["N_LOW"] = _make_mini_product("N_LOW", category="Spices", subcategory="Chilli", cost_poisha=1000, is_essential=False)
        catalog["N_HIGH"] = _make_mini_product("N_HIGH", category="Beverages", subcategory="Tea", cost_poisha=1000, is_essential=False)
        stats["N_LOW"] = {
            "product_stocking_outlet_count": 5,
            "stocking_penetration": 0.8,
            "conditional_daily_velocity": 2.0,
            "unconditional_daily_demand_estimate": 1.0,
        }
        stats["N_HIGH"] = {
            "product_stocking_outlet_count": 5,
            "stocking_penetration": 0.8,
            "conditional_daily_velocity": 10.0,
            "unconditional_daily_demand_estimate": 1.0,
        }

        mini = _make_mini_artifact(catalog, stats, cell_n=5)
        res = generate_cold_start_recommendations(
            ColdStartRequest(
                area_type=BENCHMARK_AREA_TYPES[0],
                business_size="Small",
                has_refrigeration=True,
                initial_product_budget_bdt=50000.0,
                budget_confirmed=True,
            ),
            artifact=mini,
        )
        by_id = {i.product_id: i for i in res.items}
        # Pass 2 MUST exclude P_LOW_ESS_SUB (n_stock < 3) AND all P_ZERO_FB_*
        self.assertNotIn("P_LOW_ESS_SUB", by_id)
        self.assertTrue(all(not pid.startswith("P_ZERO_FB_") for pid in by_id))
        # Verify p90 used ONLY COHORT_ESTIMATE velocities [1,1,1,1,1,1,2,10] -> idx=0.9*7=6.3 -> 2 + 0.3*(10-2) = 4.4
        # So N_LOW norm_vel = min(1, 2.0 / 4.4) = 0.454545..., exact Formula A score:
        expected_n_low = round(0.45 * 0.8 + 0.30 * (2.0 / 4.4) + 0.0 + 0.05 * 1.0, 6)
        self.assertAlmostEqual(by_id["N_LOW"].score, expected_n_low)


if __name__ == "__main__":
    unittest.main(verbosity=2)
