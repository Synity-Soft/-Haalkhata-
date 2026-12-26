"""
Haalkhata — Comprehensive Hybrid Financial Ledger, Tenant Isolation & AI/MCP Tests
==================================================================================

Uses a dedicated temporary WAL-mode SQLite file per test class via
tempfile.TemporaryDirectory() + app.dependency_overrides[get_db] + MCP session patching.
NEVER writes or modifies records in the real bazarbondhu.db database.
"""

from __future__ import annotations

import atexit
import os
import shutil
import sys
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from typing import Tuple
from unittest.mock import MagicMock, patch

from sqlalchemy import create_engine, event, inspect, select
from sqlalchemy.orm import sessionmaker

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

os.environ.setdefault("JWT_SECRET_KEY", "hybrid-ledger-isolated-test-secret-32bytes-min")

# Guard against accidental default engine writes to live bazarbondhu.db during standalone runs
_BOOT_TMP_DIR = tempfile.mkdtemp(prefix="hk_hybrid_boot_")
atexit.register(lambda: shutil.rmtree(_BOOT_TMP_DIR, ignore_errors=True))
_BOOT_DB_FILE = Path(_BOOT_TMP_DIR) / "boot_guard.db"
os.environ.setdefault("DATABASE_URL", f"sqlite:///{_BOOT_DB_FILE}")
os.environ.setdefault("HAALKHATA_DB_PATH", str(_BOOT_DB_FILE))
os.environ.setdefault("MCP_DATABASE_URL", f"sqlite:///{_BOOT_DB_FILE}")

from fastapi.testclient import TestClient
from google.genai import types

from backend.ai_service import ai_agent
from backend.database import Base, ensure_phase3_schema_columns, get_db
from backend.main import app
from backend.models import (
    CustomerCredit,
    InventoryBatch,
    Outlet,
    OutletProduct,
    Product,
    Sale,
    ShopExpense,
    SupplierDue,
    User,
    WastageRecord,
)
from backend.routers.auth import seed_default_users_if_needed


def _create_isolated_wal_db(tmp_dir: str, filename: str = "test_hybrid.db") -> Tuple[object, sessionmaker, Path]:
    db_file = Path(tmp_dir) / filename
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
    return eng, SessionCls, db_file


class TestHybridLedgerScenariosAndIsolation(unittest.IsolatedAsyncioTestCase):
    """Covers migration idempotency, Scenarios 1/2/3, 403/401 isolation, idempotency/conflict/overpay, expiry quarantine, and AI/MCP."""

    @classmethod
    def setUpClass(cls):
        cls._tmp = tempfile.TemporaryDirectory(prefix="hk_hybrid_suite_")
        cls.engine, cls.SessionCls, cls.db_file = _create_isolated_wal_db(cls._tmp.name)

        def override_get_db():
            db = cls.SessionCls()
            try:
                yield db
            finally:
                db.close()

        cls._prev_override = app.dependency_overrides.get(get_db)
        app.dependency_overrides[get_db] = override_get_db
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls):
        if cls._prev_override is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = cls._prev_override
        cls.engine.dispose()
        cls._tmp.cleanup()

    def _register_user(
        self,
        username: str,
        shopkeeper_type: str = "new",
        business_start_date: str | None = None,
    ) -> Tuple[str, str, dict]:
        payload = {
            "username": username,
            "password": "Password123!",
            "shopkeeper_type": shopkeeper_type,
            "fullName": f"{username} Owner",
            "shopName": f"{username} Grocery",
            "zone_id": "DHA-01",
            "area": "Dhanmondi",
            "area_type": "mixed",
            "business_size": "small",
            "has_refrigeration": True,
            "business_start_date": business_start_date,
        }
        if shopkeeper_type == "new":
            payload["initial_budget_bdt"] = 10000
        res = self.client.post("/api/auth/register", json=payload)
        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertTrue(data["success"], data)
        token = data["access_token"]
        outlet_id = data["user"]["branches"][0]["outlet_id"]
        return token, outlet_id, data["user"]

    def test_01_migration_idempotency_and_demo_seed_scoping(self):
        """Running additive schema migration repeatedly is safe, and demo ledger seeding stays strictly inside OUT-DEMO-*."""
        # Run migration a second and third time
        ensure_phase3_schema_columns(self.engine)
        ensure_phase3_schema_columns(self.engine)

        insp = inspect(self.engine)
        tables = set(insp.get_table_names())
        self.assertTrue(
            {"customer_credits", "supplier_dues", "shop_expenses", "ledger_transactions"}.issubset(tables)
        )
        outlet_cols = {c["name"] for c in insp.get_columns("outlets")}
        self.assertIn("business_start_date", outlet_cols)

        # Seed demo users into isolated temp DB
        with self.SessionCls() as db:
            seed_default_users_if_needed(db)
            # Idempotent second run must not duplicate demo rows
            seed_default_users_if_needed(db)

            demo_credits = db.execute(
                select(CustomerCredit).where(CustomerCredit.outlet_id == "OUT-DEMO-OWNER")
            ).scalars().all()
            demo_dues = db.execute(
                select(SupplierDue).where(SupplierDue.outlet_id == "OUT-DEMO-OWNER")
            ).scalars().all()
            demo_expenses = db.execute(
                select(ShopExpense).where(ShopExpense.outlet_id == "OUT-DEMO-OWNER")
            ).scalars().all()
            self.assertGreater(len(demo_credits), 0)
            self.assertGreater(len(demo_dues), 0)
            self.assertGreater(len(demo_expenses), 0)

        # Demo login succeeds against isolated DB
        login_res = self.client.post("/api/auth/login", json={"username": "owner", "password": "password123"})
        self.assertEqual(login_res.status_code, 200, login_res.text)
        self.assertTrue(login_res.json()["success"])
        owner_token = login_res.json()["access_token"]
        owner_credits_res = self.client.get(
            "/api/v1/outlets/OUT-DEMO-OWNER/credits",
            headers={"Authorization": f"Bearer {owner_token}"},
        )
        self.assertEqual(owner_credits_res.status_code, 200)
        self.assertGreater(owner_credits_res.json()["total_outstanding_bdt"], 0)

    def test_02_scenario_3_brand_new_shop_clean_isolation_and_first_activity(self):
        """Scenario 3: Brand-new shop starts completely empty (0 inventory/expiry/dues/expenses) and cannot see OUT-DEMO-* records."""
        token_new, outlet_new, _ = self._register_user("brand_new_shop_01", shopkeeper_type="new")
        headers = {"Authorization": f"Bearer {token_new}"}

        # 1. All business endpoints must return 0 records
        inv_res = self.client.get(f"/api/v1/outlets/{outlet_new}/inventory", headers=headers)
        exp_res = self.client.get(f"/api/v1/expiry/batches?outlet_id={outlet_new}", headers=headers)
        cred_res = self.client.get(f"/api/v1/outlets/{outlet_new}/credits", headers=headers)
        due_res = self.client.get(f"/api/v1/outlets/{outlet_new}/supplier-dues", headers=headers)
        expense_res = self.client.get(f"/api/v1/outlets/{outlet_new}/expenses", headers=headers)
        dash_res = self.client.get(f"/api/v1/dashboard/summary?outlet_id={outlet_new}", headers=headers)

        self.assertEqual(inv_res.status_code, 200)
        self.assertEqual(inv_res.json()["total_matching_products"], 0)
        self.assertEqual(len(exp_res.json()["upcoming_batches"]), 0)
        self.assertEqual(len(exp_res.json()["expired_batches"]), 0)
        self.assertEqual(cred_res.json()["total_count"], 0)
        self.assertEqual(due_res.json()["total_count"], 0)
        self.assertEqual(expense_res.json()["total_count"], 0)
        self.assertEqual(dash_res.json()["sales_revenue_bdt"], 0)
        self.assertEqual(dash_res.json()["customer_dues_total_bdt"], 0)
        self.assertEqual(dash_res.json()["supplier_dues_total_bdt"], 0)

        # 2. Cross-tenant access to OUT-DEMO-OWNER must fail with 403
        self.assertEqual(self.client.get("/api/v1/outlets/OUT-DEMO-OWNER/credits", headers=headers).status_code, 403)
        self.assertEqual(self.client.get("/api/v1/outlets/OUT-DEMO-OWNER/supplier-dues", headers=headers).status_code, 403)
        self.assertEqual(self.client.get("/api/v1/outlets/OUT-DEMO-OWNER/expenses", headers=headers).status_code, 403)

        # 3. Unauthenticated access must fail with 401
        self.assertEqual(self.client.get(f"/api/v1/outlets/{outlet_new}/credits").status_code, 401)
        self.assertEqual(self.client.get(f"/api/v1/outlets/{outlet_new}/ledger/summary").status_code, 401)

        # 4. First product + expired batch quarantine + first sale + first credit + first expense
        tomorrow_str = (date.today() + timedelta(days=5)).isoformat()
        yesterday_str = (date.today() - timedelta(days=2)).isoformat()

        prod_res = self.client.post(
            f"/api/v1/outlets/{outlet_new}/products",
            headers=headers,
            json={
                "product_name": "Fresh Milk 1L",
                "product_name_bn": "তাজা দুধ ১ লিটার",
                "category": "dairy",
                "unit": "pack",
                "purchase_cost_bdt": 80,
                "selling_price_bdt": 95,
                "initial_quantity": 10,
                "initial_expiry_date": tomorrow_str,
            },
        )
        self.assertEqual(prod_res.status_code, 200, prod_res.text)
        pid = prod_res.json()["product_id"]

        # Add an expired batch (received 10 days ago, expired 2 days ago) and quarantine it
        received_past_str = (date.today() - timedelta(days=10)).isoformat()
        exp_batch_res = self.client.post(
            f"/api/v1/outlets/{outlet_new}/batches",
            headers=headers,
            json={
                "product_id": pid,
                "quantity": 3,
                "batch_received_date": received_past_str,
                "expiry_date": yesterday_str,
                "purchase_cost_per_unit_bdt": 80,
                "selling_price_per_unit_bdt": 95,
            },
        )
        self.assertEqual(exp_batch_res.status_code, 200, exp_batch_res.text)
        expired_batch_id = exp_batch_res.json()["batch"]["batch_id"]

        # Other user cannot quarantine this outlet's batch
        token_other, _, _ = self._register_user("intruder_shop_02", shopkeeper_type="new")
        self.assertEqual(
            self.client.post(
                f"/api/v1/expiry/batches/{expired_batch_id}/quarantine?outlet_id={outlet_new}",
                headers={"Authorization": f"Bearer {token_other}"},
            ).status_code,
            403,
        )

        q_res = self.client.post(
            f"/api/v1/expiry/batches/{expired_batch_id}/quarantine?outlet_id={outlet_new}",
            headers=headers,
        )
        self.assertEqual(q_res.status_code, 200, q_res.text)
        self.assertEqual(q_res.json()["wasted_quantity"], 3)
        self.assertEqual(q_res.json()["batch_status"], "Quarantined")

        # Verify WastageRecord created in SQLite and expired list no longer includes batch
        with self.SessionCls() as db:
            wastages = db.execute(select(WastageRecord).where(WastageRecord.outlet_id == outlet_new)).scalars().all()
            self.assertEqual(len(wastages), 1)
            self.assertEqual(wastages[0].wasted_quantity, 3)

        # First sale, credit, and expense
        sale_res = self.client.post(
            f"/api/v1/outlets/{outlet_new}/sales",
            headers=headers,
            json={
                "items": [{"product_id": pid, "quantity": 2}],
                "payment_method": "Cash",
                "client_transaction_id": "new-shop-first-sale-1",
            },
        )
        self.assertEqual(sale_res.status_code, 200, sale_res.text)
        self.assertEqual(sale_res.json()["total_amount_bdt"], 190.0)

        c_res = self.client.post(
            f"/api/v1/outlets/{outlet_new}/credits",
            headers=headers,
            json={
                "idempotency_key": "new-crd-1",
                "customer_name": "Karim Mia",
                "amount_bdt": 350.50,
            },
        )
        self.assertEqual(c_res.status_code, 200, c_res.text)

        e_res = self.client.post(
            f"/api/v1/outlets/{outlet_new}/expenses",
            headers=headers,
            json={
                "idempotency_key": "new-exp-1",
                "category": "rent",
                "title": "Shop Electricity",
                "amount_bdt": 500,
                "expense_date": date.today().isoformat(),
            },
        )
        self.assertEqual(e_res.status_code, 200, e_res.text)

        dash_after = self.client.get(f"/api/v1/dashboard/summary?outlet_id={outlet_new}", headers=headers).json()
        self.assertEqual(dash_after["sales_revenue_bdt"], 190.0)
        self.assertEqual(dash_after["customer_dues_total_bdt"], 350.5)
        self.assertEqual(dash_after["expenses_total_bdt"], 500.0)

    def test_03_scenario_2_existing_shop_opening_balances_and_no_fake_sales(self):
        """Scenario 2: Existing shop captures business_start_date + opening stock/credits/dues without fabricating historical sales."""
        start_d = "2024-03-15"
        token_ex, outlet_ex, _ = self._register_user(
            "existing_shop_01",
            shopkeeper_type="existing",
            business_start_date=start_d,
        )
        headers = {"Authorization": f"Bearer {token_ex}"}
        exp_date = (date.today() + timedelta(days=30)).isoformat()

        open_payload = {
            "idempotency_key": "open-bal-existing-1",
            "business_start_date": start_d,
            "opening_stocks": [
                {
                    "product_name": "Miniket Rice 25kg",
                    "product_name_bn": "মিনিকেট চাল ২৫ কেজি",
                    "category": "grain",
                    "unit": "sack",
                    "quantity": 12,
                    "purchase_cost_bdt": 1500,
                    "selling_price_bdt": 1680,
                    "expiry_date": exp_date,
                }
            ],
            "opening_customer_credits": [
                {"customer_name": "Rahim Store", "amount_bdt": 1200, "description": "Old ledger"},
                {"customer_name": "Rahim Store", "amount_bdt": 300, "description": "Second old balance"},
                {"customer_name": "Salma Begum", "amount_bdt": 800},
            ],
            "opening_supplier_dues": [
                {"supplier_name": "Jamal Traders", "company_name": "City Mill", "amount_bdt": 4500}
            ],
        }
        open_res = self.client.post(f"/api/v1/outlets/{outlet_ex}/opening-balances", headers=headers, json=open_payload)
        self.assertEqual(open_res.status_code, 200, open_res.text)
        open_data = open_res.json()
        self.assertFalse(open_data["idempotent_replay"])
        self.assertEqual(open_data["created_products_count"], 1)
        self.assertEqual(open_data["created_batches_count"], 1)
        self.assertEqual(open_data["created_credits_count"], 3)
        self.assertEqual(open_data["created_supplier_dues_count"], 1)
        self.assertTrue(open_data["onboarding_completed"])

        # Replay exact same opening-balances key -> idempotent_replay=True, no double insertion
        replay_res = self.client.post(f"/api/v1/outlets/{outlet_ex}/opening-balances", headers=headers, json=open_payload)
        self.assertEqual(replay_res.status_code, 200)
        self.assertTrue(replay_res.json()["idempotent_replay"])

        # Historical sales must stay 0 (opening balances are NEVER converted into fake sales!)
        dash = self.client.get(f"/api/v1/dashboard/summary?outlet_id={outlet_ex}", headers=headers).json()
        self.assertEqual(dash["sales_revenue_bdt"], 0.0)
        self.assertEqual(dash["sales_transactions_count"], 0)
        self.assertEqual(dash["customer_dues_total_bdt"], 2300.0)
        self.assertEqual(dash["customer_dues_opening_bdt"], 2300.0)
        self.assertEqual(dash["supplier_dues_total_bdt"], 4500.0)
        self.assertEqual(dash["business_start_date"], start_d)

        # Subsequent post-onboarding customer credit adds to subsequent_outstanding_bdt separately from opening
        sub_c = self.client.post(
            f"/api/v1/outlets/{outlet_ex}/credits",
            headers=headers,
            json={
                "idempotency_key": "subseq-crd-1",
                "customer_name": "Nabila",
                "amount_bdt": 500,
                "is_opening_balance": False,
            },
        )
        self.assertEqual(sub_c.status_code, 200)
        summary = self.client.get(f"/api/v1/outlets/{outlet_ex}/ledger/summary", headers=headers).json()
        self.assertEqual(summary["customer_dues_opening_bdt"], 2300.0)
        self.assertEqual(summary["customer_dues_subsequent_bdt"], 500.0)
        self.assertEqual(summary["customer_dues_total_bdt"], 2800.0)
        # Rahim Store aggregated (1200 + 300 = 1500) is highest debtor
        self.assertEqual(summary["highest_debtor"]["customer_name"], "Rahim Store")
        self.assertEqual(summary["highest_debtor"]["outstanding_bdt"], 1500.0)

    def test_04_idempotency_version_conflict_overpayment_and_batch_sync(self):
        """Verifies replay, payload mismatch 409, optimistic lock conflict 409, overpayment 400, and partial batch /ledger/sync."""
        token, outlet_id, _ = self._register_user("ledger_sync_shop_03", shopkeeper_type="new")
        headers = {"Authorization": f"Bearer {token}"}

        # Create credit with idem key
        c1_payload = {"idempotency_key": "idem-c1", "customer_name": "Tareq", "amount_bdt": 500}
        r1 = self.client.post(f"/api/v1/outlets/{outlet_id}/credits", headers=headers, json=c1_payload)
        self.assertEqual(r1.status_code, 200)
        credit_id = r1.json()["item"]["credit_id"]
        self.assertEqual(r1.json()["item"]["version"], 1)

        # Replay identical payload -> 200 + idempotent_replay=True
        r1_replay = self.client.post(f"/api/v1/outlets/{outlet_id}/credits", headers=headers, json=c1_payload)
        self.assertEqual(r1_replay.status_code, 200)
        self.assertTrue(r1_replay.json()["idempotent_replay"])

        # Same key + different payload -> 409 CONFLICT
        r1_mismatch = self.client.post(
            f"/api/v1/outlets/{outlet_id}/credits",
            headers=headers,
            json={"idempotency_key": "idem-c1", "customer_name": "Tareq", "amount_bdt": 999},
        )
        self.assertEqual(r1_mismatch.status_code, 409)

        # Overpayment -> 400 BAD REQUEST
        overpay = self.client.post(
            f"/api/v1/outlets/{outlet_id}/credits/{credit_id}/pay",
            headers=headers,
            json={"idempotency_key": "pay-over-1", "amount_bdt": 600, "expected_version": 1},
        )
        self.assertEqual(overpay.status_code, 400)

        # Valid partial payment increments version 1 -> 2
        pay_ok = self.client.post(
            f"/api/v1/outlets/{outlet_id}/credits/{credit_id}/pay",
            headers=headers,
            json={"idempotency_key": "pay-ok-1", "amount_bdt": 200, "expected_version": 1},
        )
        self.assertEqual(pay_ok.status_code, 200)
        self.assertEqual(pay_ok.json()["item"]["version"], 2)
        self.assertEqual(pay_ok.json()["item"]["remaining_amount_bdt"], 300.0)

        # Batch /ledger/sync with mixed outcomes:
        # - op1: valid new expense -> SYNCED
        # - op2: stale expected_version=1 payment on credit_id (now v2) -> CONFLICT
        # - op3: overpayment 900 on 300 remaining -> FAILED
        sync_res = self.client.post(
            f"/api/v1/outlets/{outlet_id}/ledger/sync",
            headers=headers,
            json={
                "operations": [
                    {
                        "operation_id": "op-exp-ok",
                        "entity_type": "expense",
                        "action": "create",
                        "idempotency_key": "sync-exp-1",
                        "payload": {"category": "utility", "title": "Internet", "amount_bdt": 300},
                    },
                    {
                        "operation_id": "op-pay-conflict",
                        "entity_type": "customer_credit",
                        "action": "pay",
                        "idempotency_key": "sync-pay-conflict",
                        "target_id": credit_id,
                        "expected_version": 1,
                        "payload": {"amount_bdt": 100},
                    },
                    {
                        "operation_id": "op-pay-fail",
                        "entity_type": "customer_credit",
                        "action": "pay",
                        "idempotency_key": "sync-pay-fail",
                        "target_id": credit_id,
                        "expected_version": 2,
                        "payload": {"amount_bdt": 900},
                    },
                ]
            },
        )
        self.assertEqual(sync_res.status_code, 200, sync_res.text)
        body = sync_res.json()
        self.assertEqual(body["synced_count"], 1)
        self.assertEqual(body["conflict_count"], 1)
        self.assertEqual(body["failed_count"], 1)
        by_op = {r["operation_id"]: r for r in body["results"]}
        self.assertEqual(by_op["op-exp-ok"]["status"], "SYNCED")
        self.assertEqual(by_op["op-pay-conflict"]["status"], "CONFLICT")
        self.assertEqual(by_op["op-pay-conflict"]["server_record"]["version"], 2)
        self.assertEqual(by_op["op-pay-fail"]["status"], "FAILED")

    async def test_05_ai_and_mcp_customer_dues_and_health_honesty(self):
        """Tests AI customer dues across empty, settled, aggregated debtors, tool failure, mocked Gemini, and /api/ai/health."""
        # A. Health endpoint honesty when Gemini client is unconfigured
        orig_client = ai_agent.client
        ai_agent.client = None
        try:
            h_res = self.client.get("/api/ai/health")
            self.assertEqual(h_res.status_code, 200)
            h = h_res.json()
            self.assertEqual(h["status"], "degraded")
            self.assertFalse(h["gemini_configured"])
            self.assertTrue(h["deterministic_fallback_ready"])
            self.assertNotIn("AIza", str(h))

            h_probe = self.client.get("/api/ai/health?probe=true").json()
            self.assertEqual(h_probe["status"], "degraded")
            self.assertFalse(h_probe["gemini_reachable"])
        finally:
            ai_agent.client = orig_client

        # B. Empty new shop -> customer dues question reports empty ledger (never fake debtor or fake settled!)
        token_empty, outlet_empty, _ = self._register_user("ai_empty_shop", shopkeeper_type="new")
        with patch("backend.mcp_client.SessionLocal", self.SessionCls), patch(
            "mcp_server.db.ReadOnlySession", self.SessionCls
        ):
            res_empty = await ai_agent.chat(
                "কোন কাস্টমারের কাছে সবচেয়ে বেশি টাকা বাকি?",
                authorized_outlet_id=outlet_empty,
                outlet_name="Empty Shop",
            )
            self.assertTrue(res_empty["success"])
            self.assertEqual(res_empty["provider"], "deterministic_mcp")
            self.assertTrue(res_empty["data_verified"])
            self.assertIn("get_customer_dues", res_empty["tools_used"])
            self.assertIn("কোনো কাস্টমার বাকি এন্ট্রি", res_empty["reply"])

            # C. Add two debtors where Rahim has 2 entries totaling 1500 > Karim 1200 -> Rahim is highest debtor
            headers = {"Authorization": f"Bearer {token_empty}"}
            self.client.post(
                f"/api/v1/outlets/{outlet_empty}/credits",
                headers=headers,
                json={"idempotency_key": "ai-c1", "customer_name": "Karim", "amount_bdt": 1200},
            )
            self.client.post(
                f"/api/v1/outlets/{outlet_empty}/credits",
                headers=headers,
                json={"idempotency_key": "ai-c2", "customer_name": "Rahim", "amount_bdt": 900},
            )
            self.client.post(
                f"/api/v1/outlets/{outlet_empty}/credits",
                headers=headers,
                json={"idempotency_key": "ai-c3", "customer_name": "Rahim", "amount_bdt": 600},
            )

            res_debtors = await ai_agent.chat(
                "কোন কাস্টমারের কাছে সবচেয়ে বেশি টাকা বাকি?",
                authorized_outlet_id=outlet_empty,
                outlet_name="Active Shop",
            )
            self.assertTrue(res_debtors["success"])
            self.assertTrue(res_debtors["data_verified"])
            self.assertIn("Rahim", res_debtors["reply"])
            self.assertIn("1,500", res_debtors["reply"])

            # D. Pay off all credits -> settled status distinct from empty ledger
            creds = self.client.get(f"/api/v1/outlets/{outlet_empty}/credits", headers=headers).json()["items"]
            for idx, item in enumerate(creds):
                self.client.post(
                    f"/api/v1/outlets/{outlet_empty}/credits/{item['credit_id']}/pay",
                    headers=headers,
                    json={"idempotency_key": f"settle-{idx}", "amount_bdt": item["remaining_amount_bdt"]},
                )

            res_settled = await ai_agent.chat(
                "কোন কাস্টমারের কাছে সবচেয়ে বেশি টাকা বাকি?",
                authorized_outlet_id=outlet_empty,
                outlet_name="Settled Shop",
            )
            self.assertTrue(res_settled["success"])
            self.assertIn("পরিশোধিত", res_settled["reply"])

        # E. Tool failure -> data_verified=False and does NOT claim "no dues"
        with patch(
            "backend.mcp_client.mcp_client.call_tool",
            return_value={"status": "error", "data_verified": False, "error": "Database unreachable"},
        ):
            res_err = await ai_agent.chat(
                "কোন কাস্টমারের কাছে সবচেয়ে বেশি টাকা বাকি?",
                authorized_outlet_id=outlet_empty,
                outlet_name="Err Shop",
            )
            self.assertFalse(res_err["success"])
            self.assertFalse(res_err["data_verified"])
            self.assertNotIn("পরিশোধিত", res_err["reply"])

        # F. Mocked Gemini function calling using get_customer_dues against isolated DB
        mock_client = MagicMock()
        fn_call = types.FunctionCall(name="get_customer_dues", args={"outlet_id": "FORGED-OTHER-OUTLET"})
        turn1 = MagicMock()
        turn1.function_calls = [fn_call]
        turn1.candidates = [MagicMock(content=types.Content(role="model", parts=[types.Part(function_call=fn_call)]))]
        turn2 = MagicMock()
        turn2.function_calls = None
        turn2.candidates = [
            MagicMock(
                content=types.Content(
                    role="model",
                    parts=[types.Part(text="সব কাস্টমার বাকি বর্তমানে পরিশোধিত (৳০)।")],
                )
            )
        ]
        mock_client.models.generate_content.side_effect = [turn1, turn2]

        ai_agent.client = mock_client
        try:
            with patch("backend.mcp_client.SessionLocal", self.SessionCls), patch(
                "mcp_server.db.ReadOnlySession", self.SessionCls
            ):
                res_gemini = await ai_agent.chat(
                    "কোন কাস্টমারের কাছে সবচেয়ে বেশি টাকা বাকি?",
                    authorized_outlet_id=outlet_empty,
                    outlet_name="Settled Shop",
                )
                self.assertTrue(res_gemini["success"])
                self.assertEqual(res_gemini["provider"], "gemini_live")
                self.assertIn("get_customer_dues", res_gemini["tools_used"])
        finally:
            ai_agent.client = orig_client


if __name__ == "__main__":
    unittest.main()
