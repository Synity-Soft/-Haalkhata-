#!/usr/bin/env python3
"""
Haalkhata Phase 2 — End-to-End Business Workflow Integration Tests
==================================================================

Verifies the complete authoritative workflow against an isolated SQLite DB
without modifying bazarbondhu.db and without bypassing JWT authentication:

1. Product retrieval & creation/update
2. Inventory & multi-batch retrieval (including FEFO order & low-stock flag)
3. Successful sale creation + idempotent retry handling
4. FEFO inventory deduction across multiple batches (skipping expired batches)
5. Insufficient-stock rejection (HTTP 400 + atomic rollback)
6. Invalid-quantity rejection (HTTP 422)
7. Database persistence after a sale across fresh DB sessions
8. Outlet-level access restrictions (HTTP 401 unauthenticated, HTTP 403 cross-tenant)
9. Live ML demand forecast generation (`ml_hgb`) from actual database sales
10. Statistical fallback (`statistical_fallback`) for insufficient history / new SKUs
11. Reorder recommendation correctness (`business_rule` + explainable `reason`)
12. Dashboard summary reflecting actual sales, profit, cash total, and top products
"""

import sys
from datetime import date, timedelta
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from backend.main import app
from backend.database import Base, get_db
from backend.models import InventoryBatch, Sale


def setup_isolated_phase2_db():
    temp_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=temp_engine)
    TempSession = sessionmaker(bind=temp_engine, autocommit=False, autoflush=False)

    def override_get_db():
        db = TempSession()
        try:
            yield db
        finally:
            db.close()

    return TempSession, override_get_db


def run_phase2_workflow_tests():
    print("=" * 78)
    print("Haalkhata Phase 2: Core Business Workflow Integration Test Suite")
    print("=" * 78)

    TempSession, override_get_db = setup_isolated_phase2_db()
    app.dependency_overrides[get_db] = override_get_db

    try:
        with TestClient(app) as client:
            # ------------------------------------------------------------------
            # Setup: Register Shop Owner A and Shop Owner B via real auth API
            # ------------------------------------------------------------------
            reg_a = client.post(
                "/api/auth/register",
                json={
                    "username": "shopkeeper_a",
                    "password": "password123",
                    "fullName": "Rahim Uddin",
                    "shopName": "Rahim Kirana",
                    "district": "Dhaka",
                    "area": "Dhanmondi",
                },
            )
            assert reg_a.status_code == 200, f"Owner A register failed: {reg_a.text}"
            token_a = reg_a.json()["access_token"]
            outlet_a = reg_a.json()["user"]["branches"][0]["outlet_id"]
            headers_a = {"Authorization": f"Bearer {token_a}"}

            reg_b = client.post(
                "/api/auth/register",
                json={
                    "username": "shopkeeper_b",
                    "password": "password123",
                    "fullName": "Karim Mia",
                    "shopName": "Karim Grocery",
                    "district": "Dhaka",
                    "area": "Mirpur",
                },
            )
            assert reg_b.status_code == 200, f"Owner B register failed: {reg_b.text}"
            token_b = reg_b.json()["access_token"]
            outlet_b = reg_b.json()["user"]["branches"][0]["outlet_id"]
            headers_b = {"Authorization": f"Bearer {token_b}"}
            assert outlet_a != outlet_b

            # ------------------------------------------------------------------
            # Test 8a: Unauthenticated access blocked (401)
            # ------------------------------------------------------------------
            print("\n[Test 01/12] Verifying unauthenticated & cross-outlet access protection (401/403)...")
            assert client.get(f"/api/v1/outlets/{outlet_a}/inventory").status_code == 401
            assert client.post(f"/api/v1/outlets/{outlet_a}/sales", json={"items": [{"product_id": "PRD1", "quantity": 1}]}).status_code == 401
            assert client.get(f"/api/v1/outlets/{outlet_a}/inventory", headers=headers_b).status_code == 403
            assert client.post(
                f"/api/v1/outlets/{outlet_a}/products",
                headers=headers_b,
                json={"product_name": "Test", "category": "Rice and staples", "unit": "kg", "selling_price_bdt": 50, "purchase_cost_bdt": 40},
            ).status_code == 403
            assert client.get(f"/api/v1/outlets/{outlet_a}/forecasts", headers=headers_b).status_code == 403
            print("      PASSED: 401 unauthenticated and 403 cross-tenant isolation enforced across all endpoints.")

            # ------------------------------------------------------------------
            # Test 1 & 2: Product creation, update, retrieval, and multi-batch FEFO
            # ------------------------------------------------------------------
            print("\n[Test 02/12] Creating products, adding FEFO batches, and retrieving inventory...")
            today = date.today()
            r_rice = client.post(
                f"/api/v1/outlets/{outlet_a}/products",
                headers=headers_a,
                json={
                    "product_name": "Miniket Rice",
                    "product_name_bn": "মিনিকেট চাল",
                    "category": "Rice and staples",
                    "unit": "kg",
                    "selling_price_bdt": 80.0,
                    "purchase_cost_bdt": 65.0,
                    "reorder_point": 15,
                    "minimum_stock_level": 5,
                    "maximum_stock_level": 100,
                    "initial_quantity": 10,
                    "initial_expiry_date": (today + timedelta(days=10)).isoformat(),
                },
            )
            assert r_rice.status_code == 200, f"Create product failed: {r_rice.text}"
            rice_id = r_rice.json()["product_id"]
            batch_early_id = r_rice.json()["batch_id"]

            # Add second batch with later expiry (+45 days) and an already expired batch (-5 days)
            r_batch2 = client.post(
                f"/api/v1/outlets/{outlet_a}/batches",
                headers=headers_a,
                json={
                    "product_id": rice_id,
                    "quantity": 15,
                    "expiry_date": (today + timedelta(days=45)).isoformat(),
                },
            )
            assert r_batch2.status_code == 200, f"Add batch 2 failed: {r_batch2.text}"
            batch_late_id = r_batch2.json()["batch"]["batch_id"]
            assert r_batch2.json()["new_available_quantity"] == 25.0

            # Seed a legacy expired batch directly in SQLite (API correctly rejects adding already-expired new stock)
            r_batch_exp = client.post(
                f"/api/v1/outlets/{outlet_a}/batches",
                headers=headers_a,
                json={
                    "product_id": rice_id,
                    "quantity": 99,
                    "expiry_date": (today - timedelta(days=5)).isoformat(),
                },
            )
            assert r_batch_exp.status_code == 400
            with TempSession() as exp_db:
                exp_db.add(
                    InventoryBatch(
                        batch_id="BAT-LEGACY-EXP",
                        outlet_id=outlet_a,
                        product_id=rice_id,
                        batch_received_date=today - timedelta(days=30),
                        expiry_date=today - timedelta(days=5),
                        initial_quantity=99,
                        remaining_quantity=99,
                        purchase_cost_per_unit_poisha=6500,
                        selling_price_per_unit_poisha=8500,
                        batch_status="Expired",
                    )
                )
                exp_db.commit()

            # Update product selling price
            r_upd = client.put(
                f"/api/v1/outlets/{outlet_a}/products/{rice_id}",
                headers=headers_a,
                json={"selling_price_bdt": 85.0},
            )
            assert r_upd.status_code == 200
            assert r_upd.json()["item"]["selling_price_bdt"] == 85.0

            # Create a second brand-new SKU (zero historical sales -> statistical fallback test)
            r_new_sku = client.post(
                f"/api/v1/outlets/{outlet_a}/products",
                headers=headers_a,
                json={
                    "product_name": "Olive Oil",
                    "product_name_bn": "অলিভ অয়েল",
                    "category": "Cooking oil",
                    "unit": "litre",
                    "selling_price_bdt": 450.0,
                    "purchase_cost_bdt": 380.0,
                    "reorder_point": 8,
                    "initial_quantity": 2,
                    "initial_expiry_date": (today + timedelta(days=120)).isoformat(),
                },
            )
            assert r_new_sku.status_code == 200
            oil_id = r_new_sku.json()["product_id"]

            # Retrieve inventory (must exclude expired batch 99 from available_quantity!)
            r_inv = client.get(f"/api/v1/outlets/{outlet_a}/inventory?include_out_of_stock=true", headers=headers_a)
            assert r_inv.status_code == 200
            inv_items = {it["product_id"]: it for it in r_inv.json()["items"]}
            assert inv_items[rice_id]["available_quantity"] == 25.0
            assert inv_items[rice_id]["batches"][0]["batch_id"] == batch_early_id
            assert inv_items[rice_id]["batches"][1]["batch_id"] == batch_late_id
            assert inv_items[oil_id]["is_low_stock"] is True
            print("      PASSED: Products created/updated; FEFO batches ordered; expired stock excluded from sellable inventory.")

            # ------------------------------------------------------------------
            # Test 5 & 6: Invalid quantity (422) & insufficient stock (400)
            # ------------------------------------------------------------------
            print("\n[Test 03/12] Testing invalid-quantity (422) and insufficient-stock (400) rejections...")
            r_zero_qty = client.post(
                f"/api/v1/outlets/{outlet_a}/sales",
                headers=headers_a,
                json={"items": [{"product_id": rice_id, "quantity": 0}]},
            )
            assert r_zero_qty.status_code == 422

            r_neg_qty = client.post(
                f"/api/v1/outlets/{outlet_a}/sales",
                headers=headers_a,
                json={"items": [{"product_id": rice_id, "quantity": -3}]},
            )
            assert r_neg_qty.status_code == 422

            # Attempt to sell 26 kg when only 25 unexpired kg are available (must ignore expired 99!)
            r_over = client.post(
                f"/api/v1/outlets/{outlet_a}/sales",
                headers=headers_a,
                json={"items": [{"product_id": rice_id, "quantity": 26}]},
            )
            assert r_over.status_code == 400
            assert "Insufficient unexpired stock" in r_over.json()["detail"]

            # Confirm stock remained untouched at 25
            r_inv_after_fail = client.get(f"/api/v1/outlets/{outlet_a}/inventory", headers=headers_a)
            rice_after_fail = next(it for it in r_inv_after_fail.json()["items"] if it["product_id"] == rice_id)
            assert rice_after_fail["available_quantity"] == 25.0
            print("      PASSED: Invalid quantities rejected (422); oversell rejected (400) with zero partial mutation.")

            # ------------------------------------------------------------------
            # Test 3, 4 & 7: Sale creation, FEFO multi-batch deduction, idempotency, DB persistence
            # ------------------------------------------------------------------
            print("\n[Test 04/12] Recording sale (12 kg) across 2 FEFO batches & testing idempotency...")
            sale_payload = {
                "items": [{"product_id": rice_id, "quantity": 12}],
                "payment_method": "Cash",
                "client_transaction_id": "IDEMP-TX-001",
            }
            r_sale = client.post(f"/api/v1/outlets/{outlet_a}/sales", headers=headers_a, json=sale_payload)
            assert r_sale.status_code == 200, f"Sale failed: {r_sale.text}"
            sale_data = r_sale.json()
            assert sale_data["success"] is True
            assert sale_data["idempotent_replay"] is False
            assert sale_data["total_amount_bdt"] == 12 * 85.0  # 1020.0
            assert sale_data["total_units_sold"] == 12
            deductions = sale_data["items"][0]["batch_deductions"]
            assert len(deductions) == 2
            # 10 deducted from early batch (leaving 0), 2 from late batch (leaving 13)
            assert deductions[0]["batch_id"] == batch_early_id and deductions[0]["deducted_quantity"] == 10 and deductions[0]["remaining_quantity"] == 0
            assert deductions[1]["batch_id"] == batch_late_id and deductions[1]["deducted_quantity"] == 2 and deductions[1]["remaining_quantity"] == 13

            # Retry with same client_transaction_id -> must NOT double-deduct!
            r_replay = client.post(f"/api/v1/outlets/{outlet_a}/sales", headers=headers_a, json=sale_payload)
            assert r_replay.status_code == 200
            assert r_replay.json()["idempotent_replay"] is True
            assert r_replay.json()["transaction_id"] == sale_data["transaction_id"]

            # Direct fresh SQLAlchemy DB verification (persistence check)
            with TempSession() as verify_db:
                b_early_db = verify_db.get(InventoryBatch, batch_early_id)
                b_late_db = verify_db.get(InventoryBatch, batch_late_id)
                assert b_early_db.remaining_quantity == 0
                assert b_early_db.batch_status == "Depleted"
                assert b_late_db.remaining_quantity == 13
                sales_rows = verify_db.execute(select(Sale).where(Sale.outlet_id == outlet_a)).scalars().all()
                assert len(sales_rows) == 2  # Split cleanly across 2 FEFO batches under 1 transaction_id
                assert {s.transaction_id for s in sales_rows} == {"IDEMP-TX-001"}
                assert sum(s.quantity_sold for s in sales_rows) == 12
                assert sum(s.total_sales_poisha for s in sales_rows) == int(1020 * 100)
            print("      PASSED: FEFO deducted 10 from earliest batch + 2 from next batch; idempotent replay prevented double deduction; DB persisted.")

            # ------------------------------------------------------------------
            # Test 12: Dashboard reflects live sale, COGS profit, cash, low stock, top sellers
            # ------------------------------------------------------------------
            print("\n[Test 05/12] Verifying Dashboard summary reflects recorded transaction...")
            r_dash = client.get(f"/api/v1/dashboard/summary?outlet_id={outlet_a}", headers=headers_a)
            assert r_dash.status_code == 200
            dash = r_dash.json()
            assert dash["today_sales_revenue_bdt"] == 1020.0
            assert dash["today_transactions_count"] == 1
            assert dash["sales_revenue_bdt"] == 1020.0
            assert dash["cash_sales_bdt"] == 1020.0
            # COGS = 12 * 65 = 780, Revenue = 1020 -> Gross profit = 240.0
            assert dash["gross_profit_bdt"] == 240.0
            assert dash["low_stock_products_count"] == 2  # rice (13 <= 15) and oil (2 <= 8)
            assert dash["top_selling_products"][0]["product_id"] == rice_id
            assert dash["top_selling_products"][0]["quantity_sold"] == 12
            print("      PASSED: Dashboard KPIs (today revenue 1020 BDT, COGS gross profit 240 BDT, cash sales, top products) match SQLite ledger.")

            # ------------------------------------------------------------------
            # Test 9, 10 & 11: Seed 20 days of sales history for rice -> ML vs Statistical fallback + Reorder
            # ------------------------------------------------------------------
            print("\n[Test 06/12] Testing Live ML Demand Forecast (ml_hgb), Statistical Fallback, and Reorder Logic...")
            with TempSession() as seed_db:
                for d_offset in range(1, 22):
                    sale_dt = today - timedelta(days=d_offset)
                    qty = 4 if d_offset % 2 == 0 else 3
                    seed_db.add(
                        Sale(
                            sale_id=f"HIST_{d_offset}",
                            transaction_id=f"HTX_{d_offset}",
                            outlet_id=outlet_a,
                            product_id=rice_id,
                            batch_id=batch_late_id,
                            sale_date=sale_dt,
                            quantity_sold=qty,
                            unit_selling_price_poisha=8500,
                            unit_cost_price_poisha=6500,
                            total_sales_poisha=qty * 8500,
                            payment_method="Cash",
                        )
                    )
                seed_db.commit()

            r_fc = client.get(f"/api/v1/outlets/{outlet_a}/forecasts", headers=headers_a)
            assert r_fc.status_code == 200, f"Forecast failed: {r_fc.text}"
            fc_data = r_fc.json()
            assert fc_data["ml_predicted_count"] >= 1
            assert fc_data["statistical_fallback_count"] >= 1
            fc_by_pid = {it["product_id"]: it for it in fc_data["items"]}

            # Rice has >= 14 days span & >= 3 nonzero days -> must use ML HGB!
            rice_fc = fc_by_pid[rice_id]
            assert rice_fc["forecast_method"] == "ml_hgb"
            assert "HistGradientBoostingRegressor" in rice_fc["forecast_label"]
            assert rice_fc["forecast_7d"] > 0.0
            assert rice_fc["forecast_30d"] >= rice_fc["forecast_7d"]

            # Olive oil has 0 sales history -> must clearly report statistical fallback!
            oil_fc = fc_by_pid[oil_id]
            assert oil_fc["forecast_method"] == "statistical_fallback"
            assert "Statistical Forecasting" in oil_fc["forecast_label"]
            assert oil_fc["forecast_7d"] >= 0.0

            # Reorder recommendations check
            r_rec = client.get(
                f"/api/v1/outlets/{outlet_a}/reorder-recommendations?planning_days=7&safety_stock_days=3",
                headers=headers_a,
            )
            assert r_rec.status_code == 200, f"Reorder endpoint failed: {r_rec.text}"
            rec_data = r_rec.json()
            rec_by_pid = {it["product_id"]: it for it in rec_data["items"]}

            rice_rec = rec_by_pid[rice_id]
            assert rice_rec["recommendation_method"] == "business_rule"
            assert rice_rec["forecast_method"] == "ml_hgb"
            assert rice_rec["current_stock"] == 13.0
            assert rice_rec["needs_reorder"] is True
            assert rice_rec["suggested_reorder_qty"] > 0
            assert "available stock (13 kg)" in rice_rec["reason"]

            oil_rec = rec_by_pid[oil_id]
            assert oil_rec["forecast_method"] == "statistical_fallback"
            assert oil_rec["needs_reorder"] is True  # current_stock=2 <= reorder_point=8
            assert oil_rec["suggested_reorder_qty"] >= 6
            print(
                f"      PASSED: Rice used ml_hgb (7d={rice_fc['forecast_7d']}, reorder=+{rice_rec['suggested_reorder_qty']}); "
                f"Olive Oil used statistical_fallback (reorder=+{oil_rec['suggested_reorder_qty']})."
            )

    finally:
        app.dependency_overrides.pop(get_db, None)

    print("\n" + "=" * 78)
    print("ALL PHASE 2 CORE WORKFLOW INTEGRATION TESTS PASSED!")
    print("=" * 78)


if __name__ == "__main__":
    run_phase2_workflow_tests()
