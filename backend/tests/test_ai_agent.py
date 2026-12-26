"""
BazarBondhu / Haalkhata AI — Stage 2 AI Agent & MCP Integration Test Suite
==========================================================================

Comprehensive automated tests covering:
1. Rejection of unauthenticated AI requests (HTTP 401).
2. Strict multi-branch authorization enforcement (200 for owned, 403 for unowned, 404 for non-existent).
3. Tool arguments strictly restricted to authenticated user's outlet (overriding forged outlet IDs).
4. Bilingual queries in Bangla and English executing correct MCP tools.
5. Graceful handling of Gemini API errors and MCP connection failures with deterministic grounding.
6. Mocked Gemini function-calling end-to-end multi-turn loop.
"""

import atexit
import os
import shutil
import sys
import tempfile
import unittest
from datetime import date, timedelta
from unittest.mock import MagicMock, patch
from pathlib import Path

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

# Set test environment BEFORE importing backend/mcp_server modules so live bazarbondhu.db is never touched
REPO_ROOT = Path(__file__).resolve().parent.parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

os.environ["JWT_SECRET_KEY"] = "test-jwt-secret-key-32-bytes-minimum-length-for-hs256-tests"

_AI_TEST_TMP_DIR = tempfile.mkdtemp(prefix="hk_ai_test_")
atexit.register(lambda: shutil.rmtree(_AI_TEST_TMP_DIR, ignore_errors=True))
_AI_TEST_DB = Path(_AI_TEST_TMP_DIR) / "test_ai_agent.db"
os.environ.setdefault("DATABASE_URL", f"sqlite:///{_AI_TEST_DB}")
os.environ.setdefault("HAALKHATA_DB_PATH", str(_AI_TEST_DB))
os.environ.setdefault("MCP_DATABASE_URL", f"sqlite:///{_AI_TEST_DB}")

from starlette.testclient import TestClient
from google.genai import types

from backend.database import Base, ensure_phase3_schema_columns, get_db
from backend.models import InventoryBatch, Outlet, OutletProduct, Product, Sale
from backend.main import app
from backend.ai_service import ai_agent
from backend.mcp_client import mcp_client


def _build_isolated_ai_session():
    eng = create_engine(
        f"sqlite:///{_AI_TEST_DB}",
        connect_args={"check_same_thread": False},
        echo=False,
    )

    @event.listens_for(eng, "connect")
    def _pragmas(dbapi_conn, _rec):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys = ON;")
        cur.execute("PRAGMA journal_mode = WAL;")
        cur.close()

    Base.metadata.create_all(bind=eng)
    ensure_phase3_schema_columns(eng)
    SessionCls = sessionmaker(bind=eng, autocommit=False, autoflush=False, expire_on_commit=False)

    with SessionCls() as db:
        if not db.get(Outlet, "OUT001"):
            db.add(
                Outlet(
                    outlet_id="OUT001",
                    outlet_name="Dhanmondi Test Store",
                    outlet_type="Grocery shop",
                    area_type="Mixed residential",
                    district="Dhaka",
                    neighbourhood="Dhanmondi",
                    business_size="Small",
                )
            )
            db.add(
                Product(
                    product_id="PROD001",
                    product_name="Miniket Rice 25kg",
                    product_name_bn="মিনিকেট চাল ২৫ কেজি",
                    category="Rice & Grains",
                    unit="bag",
                    typical_shelf_life_days=180,
                    average_cost_price_poisha=150000,
                    average_selling_price_poisha=168000,
                )
            )
            db.add(
                Product(
                    product_id="PROD002",
                    product_name="Fresh Milk 1L",
                    product_name_bn="তাজা দুধ ১ লিটার",
                    category="Dairy",
                    unit="pack",
                    typical_shelf_life_days=7,
                    average_cost_price_poisha=8000,
                    average_selling_price_poisha=9500,
                )
            )
            db.add(
                OutletProduct(
                    outlet_product_id="OP-OUT001-PROD001",
                    outlet_id="OUT001",
                    product_id="PROD001",
                    minimum_stock_level=2,
                    maximum_stock_level=50,
                    reorder_point=10,
                    purchase_cost_poisha=150000,
                    selling_price_poisha=168000,
                    average_daily_demand=3.0,
                )
            )
            db.add(
                OutletProduct(
                    outlet_product_id="OP-OUT001-PROD002",
                    outlet_id="OUT001",
                    product_id="PROD002",
                    minimum_stock_level=1,
                    maximum_stock_level=30,
                    reorder_point=5,
                    purchase_cost_poisha=8000,
                    selling_price_poisha=9500,
                    average_daily_demand=2.0,
                )
            )
            db.add(
                InventoryBatch(
                    batch_id="BATCH-EXPIRED-1",
                    outlet_id="OUT001",
                    product_id="PROD002",
                    batch_received_date=date(2026, 11, 1),
                    expiry_date=date(2026, 11, 14),
                    initial_quantity=5,
                    remaining_quantity=4,
                    purchase_cost_per_unit_poisha=8000,
                    selling_price_per_unit_poisha=9500,
                    batch_status="Expired",
                )
            )
            db.add(
                InventoryBatch(
                    batch_id="BATCH-NEAR-1",
                    outlet_id="OUT001",
                    product_id="PROD002",
                    batch_received_date=date(2026, 11, 10),
                    expiry_date=date(2026, 11, 20),
                    initial_quantity=8,
                    remaining_quantity=8,
                    purchase_cost_per_unit_poisha=8000,
                    selling_price_per_unit_poisha=9500,
                    batch_status="Active",
                )
            )
            db.add(
                Sale(
                    sale_id="SALE-AI-1",
                    transaction_id="TXN-AI-1",
                    outlet_id="OUT001",
                    product_id="PROD001",
                    sale_date=date(2026, 11, 16),
                    quantity_sold=2,
                    unit_selling_price_poisha=168000,
                    unit_cost_price_poisha=150000,
                    total_sales_poisha=336000,
                    payment_method="Cash",
                )
            )
            db.commit()
    return eng, SessionCls


_AI_ENGINE, _AI_SESSION_CLS = _build_isolated_ai_session()


class TestAIAgentSecurityAndEndpoints(unittest.TestCase):
    """Verifies security boundaries, authentication, and branch ownership on POST /api/ai/chat."""

    @classmethod
    def setUpClass(cls):
        def _override_db():
            db = _AI_SESSION_CLS()
            try:
                yield db
            finally:
                db.close()

        cls._prev_override = app.dependency_overrides.get(get_db)
        app.dependency_overrides[get_db] = _override_db
        cls._p1 = patch("backend.mcp_client.SessionLocal", _AI_SESSION_CLS)
        cls._p2 = patch("mcp_server.db.ReadOnlySession", _AI_SESSION_CLS)
        cls._p1.start()
        cls._p2.start()
        cls.client = TestClient(app)

        # 1. Create User A with Branch A
        cls.user_a_name = f"ai_user_a_{os.getpid()}_a"
        res_a = cls.client.post("/api/auth/register", json={
            "username": cls.user_a_name,
            "password": "Password123",
            "shopName": "User A Grocers",
            "branches": [{"name": "Branch A", "district": "Dhaka", "area": "Dhanmondi"}],
        })
        cls.token_a = res_a.json()["access_token"]
        cls.outlet_a = res_a.json()["user"]["branches"][0]["outlet_id"]

        # 2. Create User B with Branch B
        cls.user_b_name = f"ai_user_b_{os.getpid()}_b"
        res_b = cls.client.post("/api/auth/register", json={
            "username": cls.user_b_name,
            "password": "Password123",
            "shopName": "User B Grocers",
            "branches": [{"name": "Branch B", "district": "Dhaka", "area": "Dhanmondi"}],
        })
        cls.token_b = res_b.json()["access_token"]
        cls.outlet_b = res_b.json()["user"]["branches"][0]["outlet_id"]

    @classmethod
    def tearDownClass(cls):
        cls._p2.stop()
        cls._p1.stop()
        if cls._prev_override is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = cls._prev_override

    def test_unauthenticated_request_rejected(self):
        """Calling /api/ai/chat without Bearer token returns HTTP 401."""
        res = self.client.post("/api/ai/chat", json={"question": "How much did I sell today?"})
        self.assertEqual(res.status_code, 401)

    def test_invalid_token_rejected(self):
        """Calling with forged or invalid Bearer token returns HTTP 401."""
        res = self.client.post(
            "/api/ai/chat",
            headers={"Authorization": "Bearer fake.invalid.token"},
            json={"question": "How much did I sell today?"},
        )
        self.assertEqual(res.status_code, 401)

    def test_authorized_branch_access(self):
        """User A querying their own authorized Branch A succeeds (HTTP 200)."""
        res = self.client.post(
            "/api/ai/chat",
            headers={"Authorization": f"Bearer {self.token_a}"},
            json={"question": "How much did I sell today?", "outlet_id": self.outlet_a},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["success"])
        self.assertEqual(data["outlet_id"], self.outlet_a)
        self.assertIn("get_sales_summary", data["tools_used"])

    def test_unauthorized_branch_access_rejected(self):
        """User A attempting to query User B's Branch B is strictly rejected with HTTP 403."""
        res = self.client.post(
            "/api/ai/chat",
            headers={"Authorization": f"Bearer {self.token_a}"},
            json={"question": "Show me secret inventory", "outlet_id": self.outlet_b},
        )
        self.assertEqual(res.status_code, 403)
        self.assertIn("not authorized", res.json()["detail"].lower())

    def test_nonexistent_branch_rejected(self):
        """Querying a non-existent outlet ID returns HTTP 404."""
        res = self.client.post(
            "/api/ai/chat",
            headers={"Authorization": f"Bearer {self.token_a}"},
            json={"question": "Any products?", "outlet_id": "OUT-DOES-NOT-EXIST-000"},
        )
        self.assertEqual(res.status_code, 404)

    def test_automatic_default_outlet_resolution(self):
        """If user does not pass outlet_id, the endpoint automatically resolves to user's primary branch."""
        res = self.client.post(
            "/api/ai/chat",
            headers={"Authorization": f"Bearer {self.token_a}"},
            json={"question": "Which products are running low?"},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["success"])

    def test_ai_health_and_alias_endpoints(self):
        """Verifies GET /api/ai/health and route aliases resolve with 200 OK and honest Gemini status."""
        res1 = self.client.get("/api/ai/health")
        self.assertEqual(res1.status_code, 200)
        data1 = res1.json()
        self.assertIn(data1["status"], ("healthy", "degraded"))
        self.assertTrue(data1["deterministic_fallback_ready"])
        self.assertEqual(data1["chat_endpoint"], "/api/ai/chat")

        res2 = self.client.get("/ai/health")
        self.assertEqual(res2.status_code, 200)

        # Verify chat alias /ai/chat works with auth
        res_alias = self.client.post(
            "/ai/chat",
            headers={"Authorization": f"Bearer {self.token_a}"},
            json={"question": "How much did I sell today?", "outlet_id": self.outlet_a},
        )
        self.assertEqual(res_alias.status_code, 200)
        alias_data = res_alias.json()
        self.assertTrue(alias_data["success"])
        self.assertEqual(alias_data["outlet_id"], self.outlet_a)


class TestAIAgentBilingualAndToolDispatch(unittest.IsolatedAsyncioTestCase):
    """Verifies bilingual natural language queries, tool selection, and grounded outputs against isolated temp DB."""

    @classmethod
    def setUpClass(cls):
        cls._p1 = patch("backend.mcp_client.SessionLocal", _AI_SESSION_CLS)
        cls._p2 = patch("mcp_server.db.ReadOnlySession", _AI_SESSION_CLS)
        cls._p1.start()
        cls._p2.start()

    @classmethod
    def tearDownClass(cls):
        cls._p2.stop()
        cls._p1.stop()

    async def test_bangla_sales_query(self):
        """Bangla sales question triggers get_sales_summary and returns Bengali formatted reply."""
        res = await ai_agent.chat("আজকে আমার মোট বিক্রি কত?", authorized_outlet_id="OUT001")
        self.assertTrue(res["success"])
        self.assertIn("get_sales_summary", res["tools_used"])
        self.assertIn("টাকা", res["reply"])

    async def test_english_low_stock_query(self):
        """English low stock question triggers get_low_stock tool."""
        res = await ai_agent.chat("Which products are running low on stock?", authorized_outlet_id="OUT001")
        self.assertTrue(res["success"])
        self.assertIn("get_low_stock", res["tools_used"])
        self.assertIn("Stock", res["reply"])

    async def test_bangla_expiry_query(self):
        """Bangla expiry question triggers check_expiry tool."""
        res = await ai_agent.chat("কোন পণ্যগুলো এক্সপায়ার হওয়ার ঝুঁকিতে আছে?", authorized_outlet_id="OUT001")
        self.assertTrue(res["success"])
        self.assertIn("check_expiry", res["tools_used"])
        self.assertIn("মেয়াদ", res["reply"])

    async def test_english_business_insights_query(self):
        """English performance summary question triggers get_business_insights tool."""
        res = await ai_agent.chat("Give me a comprehensive business performance summary", authorized_outlet_id="OUT001")
        self.assertTrue(res["success"])
        self.assertIn("get_business_insights", res["tools_used"])
        self.assertIn("Revenue", res["reply"])

    async def test_outlet_id_enforcement_overrides_forged_args(self):
        """MCP client bridge strictly overrides any forged outlet ID with the authorized outlet."""
        # Intentionally pass a forged/attack outlet_id in arguments
        forged_args = {"outlet_id": "OUT-ATTACKER-FORGED", "search": "Sugar"}
        result = await mcp_client.call_tool("get_inventory", forged_args, authorized_outlet_id="OUT001")

        # The result must belong to the authorized outlet, NOT the forged outlet
        self.assertEqual(result["outlet_id"], "OUT001")


class TestGeminiFunctionCallingMocked(unittest.IsolatedAsyncioTestCase):
    """Simulates Gemini function calling loop with mock client to test turn-by-turn orchestration without quota consumption."""

    @classmethod
    def setUpClass(cls):
        cls._p1 = patch("backend.mcp_client.SessionLocal", _AI_SESSION_CLS)
        cls._p2 = patch("mcp_server.db.ReadOnlySession", _AI_SESSION_CLS)
        cls._p1.start()
        cls._p2.start()

    @classmethod
    def tearDownClass(cls):
        cls._p2.stop()
        cls._p1.stop()

    async def test_mocked_gemini_two_turn_tool_execution(self):
        """Verifies Gemini function_calls detection, tool dispatch, and synthesis."""
        mock_client = MagicMock()

        # Turn 1: Model requests get_inventory tool call
        turn1_candidate = MagicMock()
        turn1_call = types.FunctionCall(name="get_inventory", args={"search": "Rice", "outlet_id": "OUT999"})
        turn1_response = MagicMock()
        turn1_response.function_calls = [turn1_call]
        turn1_response.candidates = [MagicMock(content=types.Content(role="model", parts=[types.Part(function_call=turn1_call)]))]

        # Turn 2: Model synthesizes final text
        turn2_response = MagicMock()
        turn2_response.function_calls = None
        turn2_response.text = "You currently have 50 bags of Miniket Rice in stock at Dhanmondi Store."

        mock_client.models.generate_content.side_effect = [turn1_response, turn2_response]

        # Inject mock client into ai_agent
        original_client = ai_agent.client
        ai_agent.client = mock_client
        try:
            res = await ai_agent.chat(
                question="Do I have Miniket Rice?",
                authorized_outlet_id="OUT001",
                outlet_name="Dhanmondi Store",
            )
            self.assertTrue(res["success"])
            self.assertIn("get_inventory", res["tools_used"])
            self.assertEqual(res["reply"], "You currently have 50 bags of Miniket Rice in stock at Dhanmondi Store.")
            self.assertEqual(mock_client.models.generate_content.call_count, 2)
        finally:
            ai_agent.client = original_client

    def test_check_expiry_tool_four_tier_safety(self):
        """Verifies mcp_server check_expiry implements strict 4-tier safety and zero discount for expired/today items."""
        from mcp_server.tools.expiry import execute_check_expiry
        result = execute_check_expiry(outlet_id="OUT001", days_ahead=30, reference_date="2026-11-16")
        self.assertIn("batches", result)
        for b in result["batches"]:
            days = b["days_remaining"]
            tier = b["expiry_tier"]
            action = b["recommended_clearance_action"]
            if days < 0:
                self.assertEqual(tier, "EXPIRED")
                self.assertIn("DO NOT SELL", action)
                self.assertNotIn("discount", action.lower())
                self.assertNotIn("bogo", action.lower())
            elif days == 0:
                self.assertEqual(tier, "EXPIRING_TODAY")
                self.assertIn("EXPIRING TODAY", action)
                self.assertNotIn("bogo", action.lower())
            elif days <= 15:
                self.assertEqual(tier, "NEAR_EXPIRY")

    def test_expiry_fallback_forbids_discount_on_expired(self):
        """Verifies deterministic fallback clearly distinguishes expired and expiring-today batches with zero discounts."""
        from backend.ai_service import ai_agent
        import asyncio
        loop = asyncio.new_event_loop()
        res = loop.run_until_complete(
            ai_agent._deterministic_fallback("কোন পণ্যগুলো এক্সপায়ার হওয়ার ঝুঁকিতে আছে?", "OUT001", "Dhanmondi Store")
        )
        loop.close()
        self.assertTrue(res["success"])
        self.assertIn("check_expiry", res["tools_used"])
        reply = res["reply"]
        self.assertIn("বিক্রি সম্পূর্ণ নিষিদ্ধ", reply)
        self.assertIn("নিরাপত্তা নির্দেশিকা", reply)


if __name__ == "__main__":
    unittest.main()
