#!/usr/bin/env python3
"""
Haalkhata Phase 3 Step 1 — Two-Journey Registration & Dhaka Pilot Location Tests
================================================================================

Verifies:
1. Existing Shopkeeper registration (no startup budget required, pending_existing_stock)
2. New Shopkeeper registration (initial_budget_bdt -> poisha, pending_starter_kit, zero fake data)
3. All 8 Dhaka Pilot Zones (DHA-01 .. DHA-08) & unknown zone rejection (422)
4. Orthogonal storage of zone_id/zone_name vs area_type, business_size, has_refrigeration
5. Conditional startup budget validation (<= 0 rejected with 422 for new shopkeeper)
6. Persisted profile retrieval via SQLite, /api/auth/me, /api/auth/branches, /api/auth/pilot-metadata
7. Onboarding completion transition (POST /api/auth/onboarding/complete)
8. Non-destructive additive schema migration on legacy SQLite tables
9. Existing demo account ('owner' / 'password123') login against persistent DB
"""

import sys
import unittest
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from backend.main import app
from backend.database import Base, get_db, ensure_phase3_schema_columns
from backend.locations import DHAKA_PILOT_ZONES
from backend.models import User, Outlet, Sale, InventoryBatch, OutletProduct


class TestPhase3Step1Registration(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(bind=self.engine)
        self.Session = sessionmaker(bind=self.engine, autocommit=False, autoflush=False)

        def override_db():
            db = self.Session()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_db
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        app.dependency_overrides.pop(get_db, None)

    def test_existing_and_new_shopkeeper_journeys(self):
        # 1. Existing Shopkeeper (no budget provided)
        r_exist = self.client.post(
            "/api/auth/register",
            json={
                "username": "existing_dhaka_1",
                "password": "password123",
                "shopkeeper_type": "existing",
                "fullName": "Hasan Ali",
                "shopName": "Hasan Kirana",
                "country": "Bangladesh",
                "district": "Dhaka",
                "city": "Dhaka",
                "zone_id": "DHA-01",
                "area": "Kalabagan",
                "area_type": "Middle-income residential",
                "business_size": "Medium",
                "has_refrigeration": True,
            },
        )
        self.assertEqual(r_exist.status_code, 200, r_exist.text)
        data_exist = r_exist.json()
        self.assertTrue(data_exist["success"])
        u_exist = data_exist["user"]
        self.assertEqual(u_exist["shopkeeper_type"], "existing")
        self.assertEqual(u_exist["onboarding_status"], "pending_existing_stock")
        self.assertFalse(u_exist["onboarding_completed"])
        b_exist = u_exist["branches"][0]
        self.assertEqual(b_exist["country"], "Bangladesh")
        self.assertEqual(b_exist["city"], "Dhaka")
        self.assertEqual(b_exist["zone_id"], "DHA-01")
        self.assertEqual(b_exist["zone_name"], "Central Dhaka")
        self.assertEqual(b_exist["neighbourhood"], "Kalabagan")
        self.assertEqual(b_exist["area_type"], "Middle-income residential")
        self.assertEqual(b_exist["business_size"], "Medium")
        self.assertTrue(b_exist["has_refrigeration"])
        self.assertIsNone(b_exist["initial_budget_bdt"])

        # 2. New Shopkeeper (positive startup budget persisted as poisha)
        r_new = self.client.post(
            "/api/auth/register",
            json={
                "username": "new_dhaka_starter",
                "password": "password123",
                "shopkeeper_type": "new",
                "fullName": "Nadia Rahman",
                "shopName": "Nadia Fresh Mart",
                "country": "Bangladesh",
                "district": "Dhaka",
                "city": "Dhaka",
                "zone_id": "DHA-03",
                "area": "Banani Road 11",
                "area_type": "University / student areas",
                "business_size": "Small",
                "has_refrigeration": False,
                "initial_budget_bdt": 65000.50,
            },
        )
        self.assertEqual(r_new.status_code, 200, r_new.text)
        data_new = r_new.json()
        u_new = data_new["user"]
        self.assertEqual(u_new["shopkeeper_type"], "new")
        self.assertEqual(u_new["onboarding_status"], "pending_starter_kit")
        self.assertFalse(u_new["onboarding_completed"])
        b_new = u_new["branches"][0]
        self.assertEqual(b_new["zone_id"], "DHA-03")
        self.assertEqual(b_new["zone_name"], "Gulshan Zone")
        self.assertEqual(b_new["area_type"], "University / student areas")
        self.assertEqual(b_new["initial_budget_bdt"], 65000.50)

        # Direct SQLite persistence + monetary poisha + zero fake records verification
        with self.Session() as db:
            outlet_row = db.get(Outlet, b_new["outlet_id"])
            self.assertIsNotNone(outlet_row)
            self.assertEqual(outlet_row.initial_budget_poisha, 6500050)
            self.assertEqual(outlet_row.zone_id, "DHA-03")
            self.assertEqual(outlet_row.area_type, "University / student areas")
            self.assertEqual(
                db.query(Sale).filter(Sale.outlet_id == b_new["outlet_id"]).count(), 0
            )
            self.assertEqual(
                db.query(InventoryBatch).filter(InventoryBatch.outlet_id == b_new["outlet_id"]).count(), 0
            )
            self.assertEqual(
                db.query(OutletProduct).filter(OutletProduct.outlet_id == b_new["outlet_id"]).count(), 0
            )

        # Unauthenticated /api/auth/onboarding/complete -> 401
        self.assertEqual(self.client.post("/api/auth/onboarding/complete").status_code, 401)

        # Cross-user onboarding completion protection: user_exist CANNOT complete user_new's outlet onboarding -> 403
        headers_exist = {"Authorization": f"Bearer {data_exist['access_token']}"}
        r_cross_onb = self.client.post(
            f"/api/auth/onboarding/complete?outlet_id={b_new['outlet_id']}",
            headers=headers_exist,
        )
        self.assertEqual(r_cross_onb.status_code, 403, r_cross_onb.text)

        # Check /api/auth/me & /api/auth/onboarding/complete & /api/auth/pilot-metadata
        headers_new = {"Authorization": f"Bearer {data_new['access_token']}"}
        r_me = self.client.get("/api/auth/me", headers=headers_new)
        self.assertEqual(r_me.status_code, 200)
        self.assertEqual(r_me.json()["shopkeeper_type"], "new")

        r_comp = self.client.post(
            f"/api/auth/onboarding/complete?outlet_id={b_new['outlet_id']}",
            headers=headers_new,
        )
        self.assertEqual(r_comp.status_code, 200)
        self.assertEqual(r_comp.json()["onboarding_status"], "completed")
        self.assertTrue(r_comp.json()["onboarding_completed"])

        r_meta = self.client.get("/api/auth/pilot-metadata")
        self.assertEqual(r_meta.status_code, 200)
        self.assertEqual(len(r_meta.json()["zones"]), 8)
        self.assertEqual(len(r_meta.json()["area_types"]), 9)

    def test_all_eight_dhaka_zones_and_validation(self):
        for idx, z in enumerate(DHAKA_PILOT_ZONES):
            r = self.client.post(
                "/api/auth/register",
                json={
                    "username": f"zone_owner_{idx}",
                    "password": "password123",
                    "shopkeeper_type": "new",
                    "shopName": f"Zone Shop {z['zone_id']}",
                    "zone_id": z["zone_id"],
                    "area": z["included_areas"][0],
                    "area_type": "Commercial / office areas",
                    "business_size": "Micro",
                    "initial_budget_bdt": 20000,
                },
            )
            self.assertEqual(r.status_code, 200, f"Zone {z['zone_id']} failed: {r.text}")
            branch = r.json()["user"]["branches"][0]
            self.assertEqual(branch["zone_id"], z["zone_id"])
            self.assertEqual(branch["zone_name"], z["zone_name"])
            self.assertEqual(branch["area_type"], "Commercial / office areas")

        # Invalid zone_id -> 422
        r_bad_zone = self.client.post(
            "/api/auth/register",
            json={
                "username": "bad_zone_user",
                "password": "password123",
                "shopkeeper_type": "new",
                "zone_id": "DHA-99",
                "initial_budget_bdt": 10000,
            },
        )
        self.assertEqual(r_bad_zone.status_code, 422)

        # Non-positive budget for new shopkeeper -> 422
        r_bad_budget = self.client.post(
            "/api/auth/register",
            json={
                "username": "bad_budget_user",
                "password": "password123",
                "shopkeeper_type": "new",
                "zone_id": "DHA-01",
                "initial_budget_bdt": 0,
            },
        )
        self.assertEqual(r_bad_budget.status_code, 422)

        # Inconsistent zone-neighbourhood combination (DHA-01 Central Dhaka + Gulshan from DHA-03) -> 422
        r_conflict = self.client.post(
            "/api/auth/register",
            json={
                "username": "conflict_zone_user",
                "password": "password123",
                "shopkeeper_type": "new",
                "zone_id": "DHA-01",
                "area": "Gulshan",
                "initial_budget_bdt": 30000,
            },
        )
        self.assertEqual(r_conflict.status_code, 422, r_conflict.text)
        self.assertIn("conflicts with selected zone DHA-01", r_conflict.json()["detail"])

        # Unsupported/unknown neighbourhood in Dhaka zone -> 422
        r_unknown_nb = self.client.post(
            "/api/auth/register",
            json={
                "username": "unknown_nb_user",
                "password": "password123",
                "shopkeeper_type": "new",
                "zone_id": "DHA-01",
                "area": "Atlantis",
                "initial_budget_bdt": 30000,
            },
        )
        self.assertEqual(r_unknown_nb.status_code, 422, r_unknown_nb.text)
        self.assertIn("Unsupported neighbourhood", r_unknown_nb.json()["detail"])

        # Invalid shopkeeper_type -> 422
        r_bad_type = self.client.post(
            "/api/auth/register",
            json={
                "username": "bad_type_user",
                "password": "password123",
                "shopkeeper_type": "wholesale_giant",
            },
        )
        self.assertEqual(r_bad_type.status_code, 422)

    def test_additive_migration_preserves_legacy_rows(self):
        legacy_engine = create_engine(
            "sqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        with legacy_engine.begin() as conn:
            conn.execute(text("""
                CREATE TABLE users (
                    id VARCHAR(64) PRIMARY KEY,
                    username VARCHAR(64) UNIQUE NOT NULL,
                    password_hash VARCHAR(256) NOT NULL,
                    full_name VARCHAR(128),
                    shop_name VARCHAR(128),
                    role VARCHAR(64) NOT NULL,
                    phone VARCHAR(32),
                    address VARCHAR(256),
                    district VARCHAR(64),
                    area VARCHAR(64),
                    created_at VARCHAR(32) NOT NULL
                )
            """))
            conn.execute(text("""
                CREATE TABLE outlets (
                    outlet_id VARCHAR(32) PRIMARY KEY,
                    outlet_name VARCHAR(128) NOT NULL,
                    outlet_type VARCHAR(64) NOT NULL,
                    business_size VARCHAR(32),
                    division VARCHAR(64),
                    district VARCHAR(64),
                    city VARCHAR(64),
                    neighbourhood VARCHAR(64),
                    area_type VARCHAR(64),
                    average_daily_customers INTEGER,
                    inventory_capacity_sku INTEGER,
                    has_refrigeration BOOLEAN NOT NULL,
                    has_pos_system BOOLEAN NOT NULL,
                    established_year INTEGER
                )
            """))
            conn.execute(text("""
                INSERT INTO users (id, username, password_hash, full_name, shop_name, role, created_at)
                VALUES ('u_legacy', 'legacy_user', 'hash', 'Legacy Owner', 'Legacy Store', 'Shop Owner', '2026-01-01T00:00:00Z')
            """))
            conn.execute(text("""
                INSERT INTO outlets (outlet_id, outlet_name, outlet_type, district, area_type, has_refrigeration, has_pos_system)
                VALUES ('OUT001', 'Nobo Bazar 001', 'Grocery store', 'Dhaka', 'Premium / affluent residential', 1, 0)
            """))

        ensure_phase3_schema_columns(legacy_engine)

        with legacy_engine.connect() as conn:
            u = conn.execute(text("SELECT shopkeeper_type, onboarding_status, onboarding_completed FROM users WHERE id='u_legacy'")).fetchone()
            self.assertEqual(u[0], "existing")
            self.assertEqual(u[1], "completed")
            self.assertEqual(bool(u[2]), True)

            o = conn.execute(text("SELECT country, zone_id, area_type FROM outlets WHERE outlet_id='OUT001'")).fetchone()
            self.assertEqual(o[0], "Bangladesh")
            self.assertIsNone(o[1])
            self.assertEqual(o[2], "Premium / affluent residential")


def test_demo_owner_login_persistent_db():
    """Verify existing demo owner account logs in cleanly with completed onboarding."""
    with TestClient(app) as client:
        r = client.post("/api/auth/login", json={"username": "owner", "password": "password123"})
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["success"] is True
        assert body["user"]["shopkeeper_type"] == "existing"
        assert body["user"]["onboarding_completed"] is True
        assert body["user"]["branches"][0]["outlet_id"] == "OUT-DEMO-OWNER"


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(TestPhase3Step1Registration)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    if not result.wasSuccessful():
        sys.exit(1)
    test_demo_owner_login_persistent_db()
    print("Demo owner login & persistent DB verification: PASSED")
