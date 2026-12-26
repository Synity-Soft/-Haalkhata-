"""
Haalkhata MCP Server — Customer Credit, Supplier Payables & Expense Audit Tools
===============================================================================
Implements:
4. get_customer_dues: Retrieves strictly outlet-scoped customer receivables,
   highest debtor breakdown, supplier payables, and expenses from SQLite.
"""

from typing import Optional, Dict, Any, List
from sqlalchemy import select
from backend.models import CustomerCredit, Outlet, ShopExpense, SupplierDue
from backend.mapping import resolve_canonical_shop
from mcp_server.db import get_readonly_session


def execute_get_customer_dues(
    outlet_id: Optional[str] = "OUT001",
    min_due_amount: Optional[float] = None,
    limit: int = 20,
) -> Dict[str, Any]:
    """
    Retrieves authoritative outlet-scoped customer credit balances (বাকির খাতা),
    highest debtor rankings, supplier payables, and expenses from SQLite.
    Strictly scoped to the requested outlet_id; never aggregates across unrelated shops.
    """
    limit = max(1, min(int(limit or 20), 100))

    if not outlet_id or not str(outlet_id).strip():
        return {
            "status": "error",
            "data_verified": False,
            "error": "Authorized outlet_id is required to retrieve financial dues.",
        }

    clean_id = (resolve_canonical_shop(outlet_id) or str(outlet_id)).strip()

    with get_readonly_session() as session:
        outlet = session.get(Outlet, clean_id)
        if outlet is None:
            return {
                "status": "error",
                "data_verified": False,
                "outlet_id": clean_id,
                "error": f"Outlet '{clean_id}' not found in database.",
            }

        credits = session.execute(
            select(CustomerCredit)
            .where(CustomerCredit.outlet_id == clean_id)
            .order_by(CustomerCredit.remaining_amount_poisha.desc())
        ).scalars().all()

        dues = session.execute(
            select(SupplierDue)
            .where(SupplierDue.outlet_id == clean_id)
            .order_by(SupplierDue.remaining_amount_poisha.desc())
        ).scalars().all()

        expenses = session.execute(
            select(ShopExpense)
            .where(ShopExpense.outlet_id == clean_id)
            .order_by(ShopExpense.expense_date.desc())
        ).scalars().all()

        unpaid_credits = [
            c for c in credits if not c.is_paid and int(c.remaining_amount_poisha or 0) > 0
        ]
        if min_due_amount is not None and min_due_amount > 0:
            min_poisha = int(round(float(min_due_amount) * 100))
            unpaid_credits = [c for c in unpaid_credits if c.remaining_amount_poisha >= min_poisha]

        # Aggregate per customer name so multi-invoice balances are summed accurately
        customer_map: Dict[str, Dict[str, Any]] = {}
        for c in unpaid_credits:
            key = c.customer_name.strip().lower()
            entry = customer_map.setdefault(key, {
                "customer_name": c.customer_name.strip(),
                "customer_phone": c.customer_phone,
                "outstanding_poisha": 0,
                "opening_poisha": 0,
                "entries_count": 0,
                "nearest_due_date": str(c.due_date) if c.due_date else None,
            })
            rem = int(c.remaining_amount_poisha or 0)
            entry["outstanding_poisha"] += rem
            if c.is_opening_balance:
                entry["opening_poisha"] += rem
            entry["entries_count"] += 1
            if c.customer_phone and not entry["customer_phone"]:
                entry["customer_phone"] = c.customer_phone

        ranked_debtors: List[Dict[str, Any]] = sorted(
            [
                {
                    "customer_name": v["customer_name"],
                    "customer_phone": v["customer_phone"],
                    "outstanding_bdt": round(v["outstanding_poisha"] / 100.0, 2),
                    "opening_balance_bdt": round(v["opening_poisha"] / 100.0, 2),
                    "entries_count": v["entries_count"],
                    "nearest_due_date": v["nearest_due_date"],
                }
                for v in customer_map.values()
            ],
            key=lambda x: x["outstanding_bdt"],
            reverse=True,
        )[:limit]

        total_customer_due_poisha = sum(int(c.remaining_amount_poisha or 0) for c in unpaid_credits)
        opening_customer_due_poisha = sum(
            int(c.remaining_amount_poisha or 0) for c in unpaid_credits if c.is_opening_balance
        )

        unpaid_suppliers = [d for d in dues if int(d.remaining_amount_poisha or 0) > 0]
        total_supplier_due_poisha = sum(int(d.remaining_amount_poisha or 0) for d in unpaid_suppliers)
        supplier_items = [
            {
                "due_id": d.due_id,
                "company_name": d.company_name,
                "supplier_name": d.supplier_name,
                "remaining_bdt": round(d.remaining_amount_poisha / 100.0, 2),
                "status": d.status,
                "due_date": str(d.due_date) if d.due_date else None,
                "is_opening_balance": bool(d.is_opening_balance),
            }
            for d in unpaid_suppliers[:limit]
        ]

        total_expenses_poisha = sum(int(e.amount_poisha or 0) for e in expenses)

        if len(credits) == 0:
            ledger_status = "empty_ledger"
        elif total_customer_due_poisha == 0:
            ledger_status = "all_settled"
        else:
            ledger_status = "has_outstanding_dues"

        return {
            "status": ledger_status,
            "data_verified": True,
            "outlet_id": clean_id,
            "outlet_name": outlet.outlet_name,
            "total_credit_records_in_db": len(credits),
            "unpaid_customer_count": len(customer_map),
            "total_customer_outstanding_bdt": round(total_customer_due_poisha / 100.0, 2),
            "opening_customer_outstanding_bdt": round(opening_customer_due_poisha / 100.0, 2),
            "highest_debtor": ranked_debtors[0] if ranked_debtors else None,
            "top_debtors": ranked_debtors,
            "supplier_dues_records_in_db": len(dues),
            "unpaid_supplier_count": len(unpaid_suppliers),
            "total_supplier_payable_bdt": round(total_supplier_due_poisha / 100.0, 2),
            "supplier_dues": supplier_items,
            "expenses_records_in_db": len(expenses),
            "total_expenses_bdt": round(total_expenses_poisha / 100.0, 2),
        }
