"""
Haalkhata Phase 3 — Step 2.2B: Isolated API Integration, Security & Concurrency Tests
=====================================================================================

Uses a dedicated temporary WAL-mode SQLite file per test class/method via
tempfile.TemporaryDirectory() + FastAPI app.dependency_overrides[get_db].
NEVER modifies or writes test rows into the live bazarbondhu.db database.
"""

from __future__ import annotations

import csv
import os
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from typing import Dict, Tuple

import jwt
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, inspect, select
from sqlalchemy.orm import sessionmaker

os.environ.setdefault("JWT_SECRET_KEY", "step22b-isolated-test-secret-32bytes-min")

from backend.database import Base, ensure_phase3_schema_columns, get_db
from backend.main import app
from backend.models import (
    InventoryBatch,
    Outlet,
    OutletProduct,
    Product,
    Sale,
    StarterAssortmentApplication,
    User,
    UserOutlet,
)
from backend.schemas.cold_start import StarterAssortmentApplyItem, StarterAssortmentApplyRequest
from backend.security import JWT_ALGORITHM, create_access_token, get_jwt_secret_key, hash_password
from backend.services.cold_start_snapshot import (
    SnapshotValidationError,
    assert_snapshot_not_expired,
    issue_recommendation_snapshot,
)
from backend.services.starter_apply_service import apply_starter_assortment, bdt_to_poisha_exact

PROJECT_ROOT = Path(__file__).resolve().parents[2]
LIVE_DB_PATH = PROJECT_ROOT / "bazarbondhu.db"


def _create_isolated_wal_db(tmp_dir: str) -> Tuple[object, sessionmaker, Path]:
    db_file = Path(tmp_dir) / "test_step2_2b.db"
    eng = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
        echo=False,
    )

    @event.listens_for(eng, "connect")
    def _set_sqlite_pragmas(dbapi_conn, _rec):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys = ON;")
        cur.execute("PRAGMA journal_mode = WAL;")
        cur.execute("PRAGMA synchronous = NORMAL;")
        cur.execute("PRAGMA busy_timeout = 10000;")
        cur.close()

    Base.metadata.create_all(bind=eng)
    ensure_phase3_schema_columns(eng)

    SessionCls = sessionmaker(bind=eng, autocommit=False, autoflush=False, expire_on_commit=False)

    # Seed products from DataSets/products.csv so real 365d recommendation SKUs exist in catalog
    products_csv = PROJECT_ROOT / "DataSets" / "products.csv"
    with SessionCls() as db:
        with products_csv.open("r", encoding="utf-8", newline="") as fh:
            for row in csv.DictReader(fh):
                db.add(
                    Product(
                        product_id=row["product_id"].strip(),
                        product_name=row["product_name"].strip(),
                        product_name_bn=row["product_name_bn"].strip(),
                        category=row["category"].strip(),
                        subcategory=row["subcategory"].strip(),
                        brand=row.get("brand", "Local").strip(),
                        unit=row["unit"].strip(),
                        package_size=row.get("package_size", "").strip(),
                        perishable_status=row["perishable_status"].strip(),
                        typical_shelf_life_days=int(row["typical_shelf_life_days"]),
                        storage_type=row["storage_type"].strip(),
                        average_cost_price_poisha=int(round(float(row["average_cost_price_bdt"]) * 100)),
                        average_selling_price_poisha=int(round(float(row["average_selling_price_bdt"]) * 100)),
                        is_essential_item=(row["is_essential_item"].strip().lower() == "true"),
                    )
                )
        db.commit()

    return eng, SessionCls, db_file


def _snapshot_live_db_counts() -> Dict[str, int]:
    conn = sqlite3.connect(f"file:{LIVE_DB_PATH}?mode=ro", uri=True)
    try:
        tables = (
            "users",
            "outlets",
            "user_outlets",
            "products",
            "outlet_products",
            "inventory_batches",
            "sales",
            "wastage_records",
            "starter_assortment_applications",
        )
        return {tbl: int(conn.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0]) for tbl in tables}
    finally:
        conn.close()


class TestPhase3Step22BApi(unittest.TestCase):
    def setUp(self):
        self._live_before = _snapshot_live_db_counts()
        self._tmp = tempfile.TemporaryDirectory()
        self.engine, self.SessionCls, self.db_file = _create_isolated_wal_db(self._tmp.name)

        def _override_get_db():
            db = self.SessionCls()
            try:
                yield db
            except Exception:
                db.rollback()
                raise
            finally:
                db.close()

        app.dependency_overrides[get_db] = _override_get_db

    def tearDown(self):
        app.dependency_overrides.clear()
        self.engine.dispose()
        self._tmp.cleanup()
        live_after = _snapshot_live_db_counts()
        self.assertEqual(
            self._live_before,
            live_after,
            f"Live bazarbondhu.db mutated during test! before={self._live_before}, after={live_after}",
        )

    def _register_new_shopkeeper(
        self,
        client: TestClient,
        username: str,
        *,
        budget_bdt: float = 30000.0,
        has_refrigeration: bool = True,
        area_type: str = "Middle-income residential",
        business_size: str = "Small",
    ) -> Tuple[str, str, str, Dict[str, str]]:
        resp = client.post(
            "/api/auth/register",
            json={
                "username": username,
                "password": "StrongPassword123!",
                "fullName": f"Owner {username}",
                "shopName": f"Shop {username}",
                "shopkeeper_type": "new",
                "district": "Dhaka",
                "zone_id": "DHA-01",
                "area": "Dhanmondi",
                "area_type": area_type,
                "business_size": business_size,
                "has_refrigeration": has_refrigeration,
                "initial_budget_bdt": budget_bdt,
            },
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        data = resp.json()
        token = data["access_token"]
        user_id = data["user"]["id"]
        outlet_id = data["user"]["branches"][0]["outlet_id"]
        return user_id, outlet_id, token, {"Authorization": f"Bearer {token}"}

    # -------------------------------------------------------------------------
    # 1. Migration Safety & Idempotency
    # -------------------------------------------------------------------------

    def test_migration_idempotency_on_temp_db(self):
        ensure_phase3_schema_columns(self.engine)
        ensure_phase3_schema_columns(self.engine)
        insp = inspect(self.engine)
        self.assertIn("starter_assortment_applications", insp.get_table_names())
        cols = {c["name"] for c in insp.get_columns("starter_assortment_applications")}
        self.assertTrue(
            {"id", "outlet_id", "user_id", "idempotency_key", "request_hash", "snapshot_id", "status", "response_json"}
            <= cols
        )

    # -------------------------------------------------------------------------
    # 2. Auth, Authorization, Read-Only Recommendations & Budget Confirmation
    # -------------------------------------------------------------------------

    def test_auth_access_and_read_only_recommendations(self):
        with TestClient(app) as client:
            _, outlet_a, _, headers_a = self._register_new_shopkeeper(client, "owner_ro_a")
            _, _, _, headers_b = self._register_new_shopkeeper(client, "owner_ro_b")

            # 401 unauthenticated
            r401 = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                json={"budget_confirmed": True, "initial_product_budget_bdt": 30000},
            )
            self.assertEqual(r401.status_code, 401)

            # 403 cross-tenant
            r403 = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_b,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 30000},
            )
            self.assertEqual(r403.status_code, 403)

            # 404 nonexistent outlet
            r404 = client.post(
                "/api/v1/outlets/OUT-DOES-NOT-EXIST/cold-start-recommendations",
                headers=headers_a,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 30000},
            )
            self.assertEqual(r404.status_code, 404)

            # 422 missing explicit budget confirmation
            r422 = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_a,
                json={"budget_confirmed": False, "initial_product_budget_bdt": 30000},
            )
            self.assertEqual(r422.status_code, 422)

            # Valid 200 read-only recommendation + signed snapshot
            r200 = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_a,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 30000},
            )
            self.assertEqual(r200.status_code, 200, r200.text)
            body = r200.json()
            self.assertTrue(body["snapshot_id"].startswith("SNAP-"))
            self.assertGreater(len(body["items"]), 0)
            self.assertEqual(body["data_provenance"], "synthetic_benchmark_cohort")
            self.assertFalse(body["seasonal_uplift_applied"])

            # Verify ZERO DB mutations after recommendation call
            with self.SessionCls() as db:
                self.assertEqual(db.query(OutletProduct).filter_by(outlet_id=outlet_a).count(), 0)
                self.assertEqual(db.query(InventoryBatch).filter_by(outlet_id=outlet_a).count(), 0)
                self.assertEqual(db.query(Sale).filter_by(outlet_id=outlet_a).count(), 0)
                self.assertEqual(db.query(StarterAssortmentApplication).filter_by(outlet_id=outlet_a).count(), 0)

    # -------------------------------------------------------------------------
    # 3. Apply Catalog Only (Stock=0, avg_demand=0.0) & Confirmed Batch Receipt
    # -------------------------------------------------------------------------

    def test_apply_catalog_only_and_phase2_zero_demand_isolation(self):
        with TestClient(app) as client:
            _, outlet_a, _, headers_a = self._register_new_shopkeeper(client, "owner_apply_cat", budget_bdt=30000.0)

            rec = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_a,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 25000.0},
            ).json()

            chosen_items = rec["items"][:5]
            apply_resp = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": rec["recommendation_token"],
                    "idempotency_key": "apply-cat-001",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 25000.0,
                    "confirm_stock_received": False,
                    "items": [
                        {
                            "product_id": it["product_id"],
                            "recommended_qty": it["recommended_initial_qty"],
                            "unit_cost_bdt": it["estimated_unit_cost_bdt"],
                            "received_qty": 0,
                        }
                        for it in chosen_items
                    ],
                },
            )
            self.assertEqual(apply_resp.status_code, 200, apply_resp.text)
            adata = apply_resp.json()
            self.assertFalse(adata["idempotent_replay"])
            self.assertEqual(adata["created_products_count"], 5)
            self.assertEqual(adata["created_batches_count"], 0)
            self.assertEqual(adata["confirmed_initial_budget_poisha"], 2500000)
            self.assertTrue(adata["onboarding_completed"])

            # Verify DB persistence & Phase 2 demand isolation (average_daily_demand == 0.0, 0 batches, 0 sales)
            with self.SessionCls() as db:
                ops = db.execute(select(OutletProduct).where(OutletProduct.outlet_id == outlet_a)).scalars().all()
                self.assertEqual(len(ops), 5)
                self.assertTrue(all(op.average_daily_demand == 0.0 for op in ops))
                self.assertEqual(db.query(InventoryBatch).filter_by(outlet_id=outlet_a).count(), 0)
                self.assertEqual(db.query(Sale).filter_by(outlet_id=outlet_a).count(), 0)
                out_row = db.execute(select(Outlet).where(Outlet.outlet_id == outlet_a)).scalar_one()
                self.assertEqual(out_row.initial_budget_poisha, 2500000)

            # Confirm Phase 2 live forecasts report 0.0 demand (synthetic peer demand NOT leaked into Phase 2)
            fc = client.get(f"/api/v1/outlets/{outlet_a}/forecasts", headers=headers_a)
            self.assertEqual(fc.status_code, 200, fc.text)
            for fitem in fc.json()["items"]:
                self.assertEqual(fitem["forecast_7d"], 0.0)
                self.assertEqual(fitem["forecast_30d"], 0.0)

    def test_apply_with_confirmed_physical_receipt_and_unconfirmed_rejection(self):
        with TestClient(app) as client:
            _, outlet_a, _, headers_a = self._register_new_shopkeeper(client, "owner_receipt")
            rec = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_a,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 30000.0},
            ).json()
            first = rec["items"][0]

            # received_qty > 0 with confirm_stock_received=False MUST be rejected (422)
            bad = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": rec["recommendation_token"],
                    "idempotency_key": "bad-receipt-01",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 30000.0,
                    "confirm_stock_received": False,
                    "items": [
                        {
                            "product_id": first["product_id"],
                            "recommended_qty": first["recommended_initial_qty"],
                            "unit_cost_bdt": first["estimated_unit_cost_bdt"],
                            "received_qty": 3,
                        }
                    ],
                },
            )
            self.assertEqual(bad.status_code, 422)

            # confirm_stock_received=True creates InventoryBatch
            today_str = date.today().isoformat()
            exp_str = (date.today() + timedelta(days=90)).isoformat()
            good = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": rec["recommendation_token"],
                    "idempotency_key": "good-receipt-01",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 30000.0,
                    "confirm_stock_received": True,
                    "items": [
                        {
                            "product_id": first["product_id"],
                            "recommended_qty": first["recommended_initial_qty"],
                            "unit_cost_bdt": first["estimated_unit_cost_bdt"],
                            "received_qty": first["recommended_initial_qty"],
                            "batch_received_date": today_str,
                            "expiry_date": exp_str,
                        }
                    ],
                },
            )
            self.assertEqual(good.status_code, 200, good.text)
            gdata = good.json()
            self.assertEqual(gdata["created_batches_count"], 1)
            self.assertEqual(gdata["items"][0]["available_stock"], first["recommended_initial_qty"])

    # -------------------------------------------------------------------------
    # 4. Snapshot Tampering, Injection, Cross-Outlet Theft & Expiry Rules
    # -------------------------------------------------------------------------

    def test_snapshot_tampering_injection_theft_and_expiry(self):
        with TestClient(app) as client:
            user_a, outlet_a, _, headers_a = self._register_new_shopkeeper(client, "owner_snap_a")
            _, outlet_b, _, headers_b = self._register_new_shopkeeper(client, "owner_snap_b")

            rec = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_a,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 30000.0},
            ).json()
            first = rec["items"][0]

            # 1) Tampered quantity -> 422
            r_qty = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": rec["recommendation_token"],
                    "idempotency_key": "tamper-qty",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 30000.0,
                    "items": [
                        {
                            "product_id": first["product_id"],
                            "recommended_qty": first["recommended_initial_qty"] + 1,
                            "unit_cost_bdt": first["estimated_unit_cost_bdt"],
                        }
                    ],
                },
            )
            self.assertEqual(r_qty.status_code, 422)

            # 2) Tampered unit cost -> 422
            r_cost = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": rec["recommendation_token"],
                    "idempotency_key": "tamper-cost",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 30000.0,
                    "items": [
                        {
                            "product_id": first["product_id"],
                            "recommended_qty": first["recommended_initial_qty"],
                            "unit_cost_bdt": round(first["estimated_unit_cost_bdt"] + 1.0, 2),
                        }
                    ],
                },
            )
            self.assertEqual(r_cost.status_code, 422)

            # 3) Injected product_id not in snapshot -> 422
            rec_pids = {i["product_id"] for i in rec["items"]}
            with self.SessionCls() as db:
                unrec_pid = next(
                    p.product_id for p in db.query(Product).all() if p.product_id not in rec_pids
                )
            r_inj = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": rec["recommendation_token"],
                    "idempotency_key": "inject-pid",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 30000.0,
                    "items": [{"product_id": unrec_pid, "recommended_qty": 1}],
                },
            )
            self.assertEqual(r_inj.status_code, 422)

            # 4) Cross-outlet snapshot theft -> 403
            r_theft = client.post(
                f"/api/v1/outlets/{outlet_b}/starter-assortment/apply",
                headers=headers_b,
                json={
                    "recommendation_token": rec["recommendation_token"],
                    "idempotency_key": "cross-outlet-snap",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 30000.0,
                    "items": [
                        {
                            "product_id": first["product_id"],
                            "recommended_qty": first["recommended_initial_qty"],
                        }
                    ],
                },
            )
            self.assertEqual(r_theft.status_code, 403)

            # 5) Invalid signature -> 422
            r_sig = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": rec["recommendation_token"][:-4] + "ZZZZ",
                    "idempotency_key": "bad-sig",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 30000.0,
                    "items": [
                        {
                            "product_id": first["product_id"],
                            "recommended_qty": first["recommended_initial_qty"],
                        }
                    ],
                },
            )
            self.assertEqual(r_sig.status_code, 422)

            # 6) Expired snapshot for NEW application -> 422
            _, _, expired_token = issue_recommendation_snapshot(
                outlet_id=outlet_a,
                user_id=user_a,
                budget_poisha=3000000,
                artifact_sha256="abc",
                items=[first],
                ttl_hours=-1,
            )
            r_exp = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": expired_token,
                    "idempotency_key": "expired-new",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 30000.0,
                    "items": [
                        {
                            "product_id": first["product_id"],
                            "recommended_qty": first["recommended_initial_qty"],
                        }
                    ],
                },
            )
            self.assertEqual(r_exp.status_code, 422)

    # -------------------------------------------------------------------------
    # 5. Durable Idempotency, Expired-Token Replay & User Binding Security
    # -------------------------------------------------------------------------

    def test_idempotency_replay_after_expiry_conflict_and_user_binding(self):
        with TestClient(app) as client:
            user_a, outlet_a, _, headers_a = self._register_new_shopkeeper(client, "owner_idem_a")
            user_c, _, _, _ = self._register_new_shopkeeper(client, "manager_idem_c")

            # Authorize User C on outlet_a too (so verify_outlet_access passes for User C!)
            with self.SessionCls() as db:
                db.add(
                    UserOutlet(
                        user_id=user_c,
                        outlet_id=outlet_a,
                        role="manager",
                        is_primary=False,
                        created_at=datetime.now(timezone.utc).isoformat(),
                    )
                )
                db.commit()
            token_c = create_access_token({"sub": user_c, "username": "manager_idem_c", "role": "Shop Owner"})
            headers_c = {"Authorization": f"Bearer {token_c}"}

            rec_a = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_a,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 30000.0},
            ).json()
            chosen = rec_a["items"][:2]
            payload_a = {
                "recommendation_token": rec_a["recommendation_token"],
                "idempotency_key": "shared-idem-key-01",
                "budget_confirmed": True,
                "initial_product_budget_bdt": 30000.0,
                "confirm_stock_received": False,
                "items": [
                    {
                        "product_id": it["product_id"],
                        "recommended_qty": it["recommended_initial_qty"],
                        "unit_cost_bdt": it["estimated_unit_cost_bdt"],
                    }
                    for it in chosen
                ],
            }

            # Initial apply
            r1 = client.post(f"/api/v1/outlets/{outlet_a}/starter-assortment/apply", headers=headers_a, json=payload_a)
            self.assertEqual(r1.status_code, 200, r1.text)
            self.assertFalse(r1.json()["idempotent_replay"])

            # Same user + same key + same payload -> 200 replay
            r2 = client.post(f"/api/v1/outlets/{outlet_a}/starter-assortment/apply", headers=headers_a, json=payload_a)
            self.assertEqual(r2.status_code, 200)
            self.assertTrue(r2.json()["idempotent_replay"])
            self.assertEqual(r2.json()["items"], r1.json()["items"])

            # Simulate >24h elapsed (expired HS256 token with SAME valid signature & claims) -> STILL replays 200 OK!
            claims_orig = jwt.decode(rec_a["recommendation_token"], get_jwt_secret_key(), algorithms=[JWT_ALGORITHM])
            claims_orig["exp"] = int((datetime.now(timezone.utc) - timedelta(hours=25)).timestamp())
            expired_same_snap_token = jwt.encode(claims_orig, get_jwt_secret_key(), algorithm=JWT_ALGORITHM)
            payload_expired_replay = dict(payload_a)
            payload_expired_replay["recommendation_token"] = expired_same_snap_token

            r_exp_replay = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json=payload_expired_replay,
            )
            self.assertEqual(r_exp_replay.status_code, 200, r_exp_replay.text)
            self.assertTrue(r_exp_replay.json()["idempotent_replay"])

            # Same user + same key + DIFFERENT payload -> 409 Conflict
            payload_diff = dict(payload_a)
            payload_diff["items"] = payload_a["items"][:1]
            r_diff = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json=payload_diff,
            )
            self.assertEqual(r_diff.status_code, 409)

            # Different authorized user C on same outlet reusing User A's idempotency_key -> 403 Forbidden!
            # Generate User C's own snapshot for outlet_a and send User A's idempotency_key:
            rec_c = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_c,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 30000.0},
            ).json()
            c_item = rec_c["items"][0]
            r_user_c = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_c,
                json={
                    "recommendation_token": rec_c["recommendation_token"],
                    "idempotency_key": "shared-idem-key-01",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 30000.0,
                    "items": [
                        {
                            "product_id": c_item["product_id"],
                            "recommended_qty": c_item["recommended_initial_qty"],
                        }
                    ],
                },
            )
            self.assertEqual(r_user_c.status_code, 403)

            # Same user reusing SAME snapshot_id under a DIFFERENT idempotency_key -> 409 Conflict
            payload_new_key = dict(payload_a)
            payload_new_key["idempotency_key"] = "different-key-02"
            r_dup_snap = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json=payload_new_key,
            )
            self.assertEqual(r_dup_snap.status_code, 409)

    # -------------------------------------------------------------------------
    # 6. Transaction Mode A / Mode B, Concurrency & Simulated Failure Rollback
    # -------------------------------------------------------------------------

    def test_transaction_already_active_mode_a_and_mode_b(self):
        with TestClient(app) as client:
            user_a, outlet_a, _, headers_a = self._register_new_shopkeeper(client, "owner_tx_mode")
            rec = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_a,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 30000.0},
            ).json()
            it = rec["items"][0]

            # 1) Active physical DML before apply with allow_outer_transaction=False -> MUST reject loudly
            with self.SessionCls() as db:
                out_obj = db.execute(select(Outlet).where(Outlet.outlet_id == outlet_a)).scalar_one()
                usr_obj = db.execute(select(User).where(User.id == user_a)).scalar_one()
                usr_obj.full_name = "Pending Outer Write"
                with self.assertRaisesRegex(RuntimeError, "Clean transaction boundary required"):
                    apply_starter_assortment(
                        db,
                        out_obj,
                        usr_obj,
                        StarterAssortmentApplyRequest(
                            recommendation_token=rec["recommendation_token"],
                            idempotency_key="tx-mode-fail",
                            budget_confirmed=True,
                            initial_product_budget_bdt=30000.0,
                            items=[
                                StarterAssortmentApplyItem(
                                    product_id=it["product_id"],
                                    recommended_qty=it["recommended_initial_qty"],
                                )
                            ],
                        ),
                        allow_outer_transaction=False,
                    )
                db.rollback()

            # 2) Mode B (allow_outer_transaction=True) with failure inside apply:
            # SAVEPOINT rolls back ONLY apply writes; caller's outer pending write survives until outer commit!
            with self.SessionCls() as db:
                out_obj = db.execute(select(Outlet).where(Outlet.outlet_id == outlet_a)).scalar_one()
                usr_obj = db.execute(select(User).where(User.id == user_a)).scalar_one()
                usr_obj.full_name = "Outer Caller Name Preserved"

                def _fail_hook():
                    raise RuntimeError("Simulated failure inside Mode B SAVEPOINT")

                with self.assertRaisesRegex(RuntimeError, "Simulated failure inside Mode B"):
                    apply_starter_assortment(
                        db,
                        out_obj,
                        usr_obj,
                        StarterAssortmentApplyRequest(
                            recommendation_token=rec["recommendation_token"],
                            idempotency_key="tx-mode-b-rollback",
                            budget_confirmed=True,
                            initial_product_budget_bdt=30000.0,
                            items=[
                                StarterAssortmentApplyItem(
                                    product_id=it["product_id"],
                                    recommended_qty=it["recommended_initial_qty"],
                                )
                            ],
                        ),
                        allow_outer_transaction=True,
                        _before_commit_hook=_fail_hook,
                    )
                db.commit()  # Commit outer caller's write ONLY

            with self.SessionCls() as db:
                usr_check = db.execute(select(User).where(User.id == user_a)).scalar_one()
                self.assertEqual(usr_check.full_name, "Outer Caller Name Preserved")
                self.assertFalse(usr_check.onboarding_completed)
                self.assertEqual(db.query(OutletProduct).filter_by(outlet_id=outlet_a).count(), 0)
                self.assertEqual(db.query(StarterAssortmentApplication).filter_by(outlet_id=outlet_a).count(), 0)

    def test_concurrent_duplicate_requests_separate_connections(self):
        with TestClient(app) as client:
            user_a, outlet_a, _, headers_a = self._register_new_shopkeeper(client, "owner_concurrent")
            rec = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_a,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 30000.0},
            ).json()
            chosen = rec["items"][:3]
            today_str = date.today().isoformat()
            req_obj = StarterAssortmentApplyRequest(
                recommendation_token=rec["recommendation_token"],
                idempotency_key="concurrent-idem-01",
                budget_confirmed=True,
                initial_product_budget_bdt=30000.0,
                confirm_stock_received=True,
                items=[
                    StarterAssortmentApplyItem(
                        product_id=it["product_id"],
                        recommended_qty=it["recommended_initial_qty"],
                        unit_cost_bdt=it["estimated_unit_cost_bdt"],
                        received_qty=it["recommended_initial_qty"],
                        batch_received_date=today_str,
                    )
                    for it in chosen
                ],
            )

            def _worker(_idx: int):
                with self.SessionCls() as worker_db:
                    u = worker_db.execute(select(User).where(User.id == user_a)).scalar_one()
                    o = worker_db.execute(select(Outlet).where(Outlet.outlet_id == outlet_a)).scalar_one()
                    return apply_starter_assortment(
                        worker_db,
                        o,
                        u,
                        req_obj,
                        allow_outer_transaction=False,
                    )

            with ThreadPoolExecutor(max_workers=4) as pool:
                results = list(pool.map(_worker, range(4)))

            self.assertEqual(len(results), 4)
            self.assertTrue(all(r.success for r in results))
            self.assertEqual(sum(1 for r in results if not r.idempotent_replay), 1)
            self.assertEqual(sum(1 for r in results if r.idempotent_replay), 3)

            with self.SessionCls() as db:
                self.assertEqual(db.query(OutletProduct).filter_by(outlet_id=outlet_a).count(), 3)
                self.assertEqual(db.query(InventoryBatch).filter_by(outlet_id=outlet_a).count(), 3)
                self.assertEqual(db.query(StarterAssortmentApplication).filter_by(outlet_id=outlet_a).count(), 1)

    def test_full_rollback_on_simulated_persistence_failure(self):
        with TestClient(app) as client:
            user_a, outlet_a, _, headers_a = self._register_new_shopkeeper(client, "owner_rollback", budget_bdt=30000.0)
            rec = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_a,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 28000.0},
            ).json()
            chosen = rec["items"][:2]
            today_str = date.today().isoformat()
            req_obj = StarterAssortmentApplyRequest(
                recommendation_token=rec["recommendation_token"],
                idempotency_key="rollback-test-01",
                budget_confirmed=True,
                initial_product_budget_bdt=28000.0,
                confirm_stock_received=True,
                items=[
                    StarterAssortmentApplyItem(
                        product_id=it["product_id"],
                        recommended_qty=it["recommended_initial_qty"],
                        unit_cost_bdt=it["estimated_unit_cost_bdt"],
                        received_qty=it["recommended_initial_qty"],
                        batch_received_date=today_str,
                    )
                    for it in chosen
                ],
            )

            def _explode():
                raise RuntimeError("Simulated disk failure immediately before commit")

            with self.SessionCls() as db:
                u = db.execute(select(User).where(User.id == user_a)).scalar_one()
                o = db.execute(select(Outlet).where(Outlet.outlet_id == outlet_a)).scalar_one()
                with self.assertRaisesRegex(RuntimeError, "Simulated disk failure"):
                    apply_starter_assortment(
                        db,
                        o,
                        u,
                        req_obj,
                        allow_outer_transaction=False,
                        _before_commit_hook=_explode,
                    )

            # Verify zero partial rows in fresh session
            with self.SessionCls() as db:
                self.assertEqual(db.query(OutletProduct).filter_by(outlet_id=outlet_a).count(), 0)
                self.assertEqual(db.query(InventoryBatch).filter_by(outlet_id=outlet_a).count(), 0)
                self.assertEqual(db.query(StarterAssortmentApplication).filter_by(outlet_id=outlet_a).count(), 0)
                o_after = db.execute(select(Outlet).where(Outlet.outlet_id == outlet_a)).scalar_one()
                u_after = db.execute(select(User).where(User.id == user_a)).scalar_one()
                self.assertEqual(o_after.initial_budget_poisha, 3000000)  # Registration value untouched
                self.assertFalse(u_after.onboarding_completed)

    # -------------------------------------------------------------------------
    # 7. Exact Decimal Conversion & Policy A Selling-Price Validation
    # -------------------------------------------------------------------------

    def test_exact_decimal_to_poisha_conversion_and_policy_a_selling_price(self):
        # Exact conversions (zero binary float error)
        self.assertEqual(bdt_to_poisha_exact(100), 10000)
        self.assertEqual(bdt_to_poisha_exact(100.5), 10050)
        self.assertEqual(bdt_to_poisha_exact(19.99), 1999)
        self.assertEqual(bdt_to_poisha_exact("250.75"), 25075)
        self.assertEqual(bdt_to_poisha_exact(Decimal("42.10")), 4210)

        for bad in (None, True, False, "", 0, 0.0, -10.5, float("nan"), float("inf"), float("-inf"), 0.004, 10.125, "10.123", "10.120", Decimal("10.120")):
            with self.subTest(bad=bad):
                with self.assertRaises(HTTPException) as ctx:
                    bdt_to_poisha_exact(bad, "test_field")
                self.assertEqual(ctx.exception.status_code, 422)

        # Policy A selling price via API:
        # 1) selling_price_bdt <= 0 -> 422
        # 2) selling_price_bdt > 2dp -> 422
        # 3) selling_price_bdt < unit_cost_bdt -> 200 OK with non-blocking margin warning!
        with TestClient(app) as client:
            _, outlet_a, _, headers_a = self._register_new_shopkeeper(client, "owner_policy_a")
            rec = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_a,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 30000.0},
            ).json()
            first = rec["items"][0]

            r_zero_sell = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": rec["recommendation_token"],
                    "idempotency_key": "policy-a-zero",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 30000.0,
                    "items": [
                        {
                            "product_id": first["product_id"],
                            "recommended_qty": first["recommended_initial_qty"],
                            "selling_price_bdt": 0,
                        }
                    ],
                },
            )
            self.assertEqual(r_zero_sell.status_code, 422)

            r_3dp_sell = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": rec["recommendation_token"],
                    "idempotency_key": "policy-a-3dp",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 30000.0,
                    "items": [
                        {
                            "product_id": first["product_id"],
                            "recommended_qty": first["recommended_initial_qty"],
                            "selling_price_bdt": "15.125",
                        }
                    ],
                },
            )
            self.assertEqual(r_3dp_sell.status_code, 422)

            below_cost = round(max(1.0, first["estimated_unit_cost_bdt"] - 5.0), 2)
            r_below = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": rec["recommendation_token"],
                    "idempotency_key": "policy-a-below-cost",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 30000.0,
                    "items": [
                        {
                            "product_id": first["product_id"],
                            "recommended_qty": first["recommended_initial_qty"],
                            "selling_price_bdt": below_cost,
                        }
                    ],
                },
            )
            self.assertEqual(r_below.status_code, 200, r_below.text)
            bdata = r_below.json()
            self.assertEqual(bdata["items"][0]["selling_price_bdt"], below_cost)
            self.assertTrue(any("Margin notice:" in w for w in bdata["warnings"]))

    # -------------------------------------------------------------------------
    # 8. Step 3.2.2B Targeted Remediation Tests (F1–F4)
    # -------------------------------------------------------------------------

    def test_f1_unknown_manufacturing_date_stored_as_null_not_receipt_date(self):
        with TestClient(app) as client:
            _, outlet_a, _, headers_a = self._register_new_shopkeeper(client, "owner_f1_mfg")
            rec = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_a,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 30000.0},
            ).json()
            first = rec["items"][0]
            today_str = date.today().isoformat()
            exp_str = (date.today() + timedelta(days=90)).isoformat()

            resp = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": rec["recommendation_token"],
                    "idempotency_key": "f1-mfg-null-01",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 30000.0,
                    "confirm_stock_received": True,
                    "items": [
                        {
                            "product_id": first["product_id"],
                            "recommended_qty": first["recommended_initial_qty"],
                            "unit_cost_bdt": first["estimated_unit_cost_bdt"],
                            "received_qty": first["recommended_initial_qty"],
                            "batch_received_date": today_str,
                            "expiry_date": exp_str,
                        }
                    ],
                },
            )
            self.assertEqual(resp.status_code, 200, resp.text)
            batch_id = resp.json()["items"][0]["batch_id"]
            self.assertIsNotNone(batch_id)

            with self.SessionCls() as db:
                batch = db.execute(select(InventoryBatch).where(InventoryBatch.batch_id == batch_id)).scalar_one()
                self.assertEqual(batch.batch_received_date.isoformat(), today_str)
                self.assertIsNone(batch.manufacturing_date)
                self.assertEqual(batch.expiry_date.isoformat(), exp_str)
                self.assertEqual(batch.remaining_quantity, first["recommended_initial_qty"])

    def test_f2_existing_outlet_product_pricing_consistency_and_policy_a_warning(self):
        with TestClient(app) as client:
            _, outlet_a, _, headers_a = self._register_new_shopkeeper(client, "owner_f2_price")
            rec = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_a,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 30000.0},
            ).json()
            first = rec["items"][0]
            pid = first["product_id"]

            # Pre-seed an existing OutletProduct on outlet_a with below-cost existing pricing
            # (cost=77.77 BDT = 7777 poisha, selling=65.00 BDT = 6500 poisha)
            with self.SessionCls() as db:
                db.add(
                    OutletProduct(
                        outlet_product_id="OP-PRE-EXISTING-1",
                        outlet_id=outlet_a,
                        product_id=pid,
                        purchase_cost_poisha=7777,
                        selling_price_poisha=6500,
                        minimum_stock_level=1,
                        maximum_stock_level=50,
                        reorder_point=5,
                        average_daily_demand=0.0,
                        is_active=True,
                    )
                )
                db.commit()

            resp = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": rec["recommendation_token"],
                    "idempotency_key": "f2-price-consistency-01",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 30000.0,
                    "confirm_stock_received": True,
                    "items": [
                        {
                            "product_id": pid,
                            "recommended_qty": first["recommended_initial_qty"],
                            "unit_cost_bdt": first["estimated_unit_cost_bdt"],
                            "selling_price_bdt": round(first["estimated_unit_cost_bdt"] + 25.0, 2),
                            "received_qty": first["recommended_initial_qty"],
                            "batch_received_date": date.today().isoformat(),
                            "expiry_date": (date.today() + timedelta(days=90)).isoformat(),
                        }
                    ],
                },
            )
            self.assertEqual(resp.status_code, 200, resp.text)
            body = resp.json()
            self.assertEqual(body["existing_products_skipped_count"], 1)
            self.assertEqual(body["created_products_count"], 0)
            self.assertEqual(body["created_batches_count"], 1)
            self.assertTrue(any("Existing catalog pricing preserved" in w for w in body["warnings"]))
            self.assertTrue(any("Margin notice:" in w for w in body["warnings"]))

            item_res = body["items"][0]
            self.assertEqual(item_res["purchase_cost_poisha"], 7777)
            self.assertEqual(item_res["selling_price_poisha"], 6500)

            with self.SessionCls() as db:
                op = db.execute(select(OutletProduct).where(OutletProduct.outlet_id == outlet_a, OutletProduct.product_id == pid)).scalar_one()
                batch = db.execute(select(InventoryBatch).where(InventoryBatch.batch_id == item_res["batch_id"])).scalar_one()
                self.assertEqual(op.purchase_cost_poisha, 7777)
                self.assertEqual(op.selling_price_poisha, 6500)
                self.assertEqual(batch.purchase_cost_per_unit_poisha, op.purchase_cost_poisha)
                self.assertEqual(batch.selling_price_per_unit_poisha, op.selling_price_poisha)

    def test_f3_future_batch_receipt_date_rejected_historical_allowed(self):
        with TestClient(app) as client:
            user_a, outlet_a, _, headers_a = self._register_new_shopkeeper(client, "owner_f3_dates", budget_bdt=30000.0)
            rec = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_a,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 28000.0},
            ).json()
            first = rec["items"][0]
            tomorrow_str = (date.today() + timedelta(days=1)).isoformat()
            yesterday_str = (date.today() - timedelta(days=2)).isoformat()
            future_exp = (date.today() + timedelta(days=60)).isoformat()

            # 1) Future receipt date MUST be rejected (422) with zero partial DB mutations
            r_fut = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": rec["recommendation_token"],
                    "idempotency_key": "f3-future-date-01",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 28000.0,
                    "confirm_stock_received": True,
                    "items": [
                        {
                            "product_id": first["product_id"],
                            "recommended_qty": first["recommended_initial_qty"],
                            "unit_cost_bdt": first["estimated_unit_cost_bdt"],
                            "received_qty": first["recommended_initial_qty"],
                            "batch_received_date": tomorrow_str,
                            "expiry_date": future_exp,
                        }
                    ],
                },
            )
            self.assertEqual(r_fut.status_code, 422)
            self.assertIn("cannot be in the future", r_fut.json()["detail"])

            with self.SessionCls() as db:
                self.assertEqual(db.query(OutletProduct).filter_by(outlet_id=outlet_a).count(), 0)
                self.assertEqual(db.query(InventoryBatch).filter_by(outlet_id=outlet_a).count(), 0)
                self.assertEqual(db.query(StarterAssortmentApplication).filter_by(outlet_id=outlet_a).count(), 0)
                u_row = db.execute(select(User).where(User.id == user_a)).scalar_one()
                o_row = db.execute(select(Outlet).where(Outlet.outlet_id == outlet_a)).scalar_one()
                self.assertFalse(u_row.onboarding_completed)
                self.assertEqual(o_row.initial_budget_poisha, 3000000)

            # 2) Valid historical receipt date MUST succeed (200 OK)
            r_hist = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": rec["recommendation_token"],
                    "idempotency_key": "f3-historical-date-01",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 28000.0,
                    "confirm_stock_received": True,
                    "items": [
                        {
                            "product_id": first["product_id"],
                            "recommended_qty": first["recommended_initial_qty"],
                            "unit_cost_bdt": first["estimated_unit_cost_bdt"],
                            "received_qty": first["recommended_initial_qty"],
                            "batch_received_date": yesterday_str,
                            "expiry_date": future_exp,
                        }
                    ],
                },
            )
            self.assertEqual(r_hist.status_code, 200, r_hist.text)
            with self.SessionCls() as db:
                b = db.execute(select(InventoryBatch).where(InventoryBatch.outlet_id == outlet_a)).scalar_one()
                self.assertEqual(b.batch_received_date.isoformat(), yesterday_str)
                self.assertIsNone(b.manufacturing_date)

    def test_f4_exact_snapshot_expiration_boundary_rejected_and_replay_preserved(self):
        # 1) Exact equality boundary: exp == now_epoch MUST raise SnapshotValidationError (422)
        with self.assertRaises(SnapshotValidationError) as ctx:
            assert_snapshot_not_expired({"exp": 1700000000}, now_ts=1700000000.0)
        self.assertEqual(ctx.exception.status_code, 422)
        assert_snapshot_not_expired({"exp": 1700000001}, now_ts=1700000000.0)  # 1s remaining is valid

        # 2) End-to-end API: token with ttl_hours=0 (exp <= now) MUST fail 422 on new application
        with TestClient(app) as client:
            user_a, outlet_a, _, headers_a = self._register_new_shopkeeper(client, "owner_f4_exp")
            rec = client.post(
                f"/api/v1/outlets/{outlet_a}/cold-start-recommendations",
                headers=headers_a,
                json={"budget_confirmed": True, "initial_product_budget_bdt": 30000.0},
            ).json()
            first = rec["items"][0]

            _, _, zero_ttl_token = issue_recommendation_snapshot(
                outlet_id=outlet_a,
                user_id=user_a,
                budget_poisha=3000000,
                artifact_sha256="abc",
                items=[first],
                ttl_hours=0,
            )
            r_boundary = client.post(
                f"/api/v1/outlets/{outlet_a}/starter-assortment/apply",
                headers=headers_a,
                json={
                    "recommendation_token": zero_ttl_token,
                    "idempotency_key": "f4-exact-boundary-01",
                    "budget_confirmed": True,
                    "initial_product_budget_bdt": 30000.0,
                    "items": [
                        {
                            "product_id": first["product_id"],
                            "recommended_qty": first["recommended_initial_qty"],
                        }
                    ],
                },
            )
            self.assertEqual(r_boundary.status_code, 422)


if __name__ == "__main__":
    unittest.main(verbosity=2)
