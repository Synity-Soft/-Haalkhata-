"""
Haalkhata — Authoritative Hybrid Financial Ledger Service
========================================================

Implements single-source-of-truth SQLite persistence for:
- Customer credits / receivables (বাকি খাতা)
- Supplier / distributor payables (মহাজন ও ডিলার দেনা)
- Shop operating expenses (দোকান খরচ)
- Existing-shop opening balances & opening stock (Scenario 2)
- Idempotent offline-outbox batch synchronization with version conflict detection

All monetary fields are converted deterministically via Decimal to integer poisha.
"""

from __future__ import annotations

import hashlib
import json
import logging
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy import and_, desc, func, select
from sqlalchemy.orm import Session

from backend.models import (
    CustomerCredit,
    InventoryBatch,
    LedgerTransaction,
    Outlet,
    OutletProduct,
    Product,
    ShopExpense,
    SupplierDue,
    User,
)
from backend.schemas.ledger import (
    CustomerCreditCreateRequest,
    CustomerCreditItem,
    CustomerCreditListResponse,
    CustomerCreditMutationResponse,
    CustomerCreditPayRequest,
    CustomerCreditSmsRequest,
    DebtorSummary,
    ExpenseCreateRequest,
    ExpenseItem,
    ExpenseListResponse,
    ExpenseMutationResponse,
    LedgerSummaryResponse,
    LedgerSyncItemResult,
    LedgerSyncOperation,
    LedgerSyncRequest,
    LedgerSyncResponse,
    OpeningBalancesRequest,
    OpeningBalancesResponse,
    SupplierDueCreateRequest,
    SupplierDueItem,
    SupplierDueListResponse,
    SupplierDueMutationResponse,
    SupplierDuePayRequest,
)
from backend.services.starter_apply_service import bdt_to_poisha_exact

logger = logging.getLogger("bazarbondhu.ledger_service")

VALID_EXPENSE_CATEGORIES = {"rent", "utility", "salary", "transport", "snack", "stock", "other"}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_optional_iso_date(val: Optional[str], field_name: str) -> Optional[date]:
    if val is None or not str(val).strip():
        return None
    clean = str(val).strip()
    try:
        return date.fromisoformat(clean)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid date format for {field_name}: '{clean}'. Expected YYYY-MM-DD.",
        ) from exc


def _poisha_to_bdt(poisha: int) -> float:
    return round(float(poisha) / 100.0, 2)


def _canonical_hash(payload: Dict[str, Any]) -> str:
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _serialize_credit(c: CustomerCredit) -> CustomerCreditItem:
    return CustomerCreditItem(
        credit_id=c.credit_id,
        outlet_id=c.outlet_id,
        customer_name=c.customer_name,
        customer_phone=c.customer_phone,
        original_amount_bdt=_poisha_to_bdt(c.original_amount_poisha),
        paid_amount_bdt=_poisha_to_bdt(c.paid_amount_poisha),
        remaining_amount_bdt=_poisha_to_bdt(c.remaining_amount_poisha),
        description=c.description,
        due_date=c.due_date.isoformat() if c.due_date else None,
        is_paid=bool(c.is_paid),
        is_opening_balance=bool(c.is_opening_balance),
        opening_balance_date=c.opening_balance_date.isoformat() if c.opening_balance_date else None,
        last_sms_sent_at=c.last_sms_sent_at,
        sms_count=int(c.sms_count or 0),
        version=int(c.version or 1),
        created_at=c.created_at,
        updated_at=c.updated_at,
        paid_at=c.paid_at,
    )


def _serialize_supplier_due(d: SupplierDue) -> SupplierDueItem:
    return SupplierDueItem(
        due_id=d.due_id,
        outlet_id=d.outlet_id,
        supplier_name=d.supplier_name,
        company_name=d.company_name,
        supplier_phone=d.supplier_phone,
        amount_bdt=_poisha_to_bdt(d.amount_poisha),
        paid_amount_bdt=_poisha_to_bdt(d.paid_amount_poisha),
        remaining_amount_bdt=_poisha_to_bdt(d.remaining_amount_poisha),
        due_date=d.due_date.isoformat() if d.due_date else None,
        status=d.status,
        is_opening_balance=bool(d.is_opening_balance),
        opening_balance_date=d.opening_balance_date.isoformat() if d.opening_balance_date else None,
        note=d.note,
        version=int(d.version or 1),
        created_at=d.created_at,
        updated_at=d.updated_at,
    )


def _serialize_expense(e: ShopExpense) -> ExpenseItem:
    return ExpenseItem(
        expense_id=e.expense_id,
        outlet_id=e.outlet_id,
        category=e.category,
        title=e.title,
        amount_bdt=_poisha_to_bdt(e.amount_poisha),
        expense_date=e.expense_date.isoformat(),
        is_opening_balance=bool(e.is_opening_balance),
        note=e.note,
        version=int(e.version or 1),
        created_at=e.created_at,
        updated_at=e.updated_at,
    )


def _check_idempotency_tx(
    db: Session,
    outlet_id: str,
    idempotency_key: str,
    req_hash: str,
) -> Optional[LedgerTransaction]:
    clean_key = idempotency_key.strip()
    existing = db.execute(
        select(LedgerTransaction).where(
            LedgerTransaction.outlet_id == outlet_id,
            LedgerTransaction.idempotency_key == clean_key,
        )
    ).scalar_one_or_none()
    if existing is None:
        return None
    if existing.request_hash != req_hash:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Idempotency key '{clean_key}' was already used for a different payload on outlet '{outlet_id}'."
            ),
        )
    return existing


# ─── Customer Credits ─────────────────────────────────────────────────────────

def list_customer_credits(db: Session, outlet: Outlet) -> CustomerCreditListResponse:
    rows = db.execute(
        select(CustomerCredit)
        .where(CustomerCredit.outlet_id == outlet.outlet_id)
        .order_by(CustomerCredit.is_paid.asc(), CustomerCredit.remaining_amount_poisha.desc(), CustomerCredit.created_at.desc())
    ).scalars().all()

    items = [_serialize_credit(r) for r in rows]
    total_out = sum(r.remaining_amount_poisha for r in rows if not r.is_paid and r.remaining_amount_poisha > 0)
    opening_out = sum(
        r.remaining_amount_poisha
        for r in rows
        if not r.is_paid and r.remaining_amount_poisha > 0 and r.is_opening_balance
    )
    subsequent_out = total_out - opening_out
    unpaid_count = sum(1 for r in rows if not r.is_paid and r.remaining_amount_poisha > 0)

    return CustomerCreditListResponse(
        outlet_id=outlet.outlet_id,
        outlet_name=outlet.outlet_name,
        total_outstanding_bdt=_poisha_to_bdt(total_out),
        opening_outstanding_bdt=_poisha_to_bdt(opening_out),
        subsequent_outstanding_bdt=_poisha_to_bdt(subsequent_out),
        unpaid_count=unpaid_count,
        total_count=len(items),
        items=items,
    )


def create_customer_credit(
    db: Session,
    outlet: Outlet,
    user: User,
    req: CustomerCreditCreateRequest,
    *,
    commit: bool = True,
) -> CustomerCreditMutationResponse:
    clean_key = req.idempotency_key.strip()
    clean_name = req.customer_name.strip()
    if not clean_name:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Customer name is required.")

    amount_poisha = bdt_to_poisha_exact(req.amount_bdt, "amount_bdt")
    due_d = _parse_optional_iso_date(req.due_date, "due_date")
    opening_d = _parse_optional_iso_date(req.opening_balance_date, "opening_balance_date")
    if req.is_opening_balance and opening_d is None:
        opening_d = outlet.business_start_date or date.today()

    req_hash = _canonical_hash({
        "op": "create_credit",
        "outlet_id": outlet.outlet_id,
        "customer_name": clean_name,
        "customer_phone": (req.customer_phone or "").strip() or None,
        "amount_poisha": amount_poisha,
        "description": (req.description or "").strip() or None,
        "due_date": due_d.isoformat() if due_d else None,
        "is_opening_balance": bool(req.is_opening_balance),
        "opening_balance_date": opening_d.isoformat() if opening_d else None,
    })

    existing_tx = _check_idempotency_tx(db, outlet.outlet_id, clean_key, req_hash)
    if existing_tx:
        existing_credit = db.get(CustomerCredit, existing_tx.entity_id)
        if existing_credit:
            return CustomerCreditMutationResponse(
                success=True,
                idempotent_replay=True,
                item=_serialize_credit(existing_credit),
            )

    now = _now_iso()
    credit_id = f"CRD-{uuid.uuid4().hex[:12].upper()}"
    credit = CustomerCredit(
        credit_id=credit_id,
        outlet_id=outlet.outlet_id,
        user_id=user.id,
        idempotency_key=clean_key,
        customer_name=clean_name,
        customer_phone=(req.customer_phone or "").strip() or None,
        original_amount_poisha=amount_poisha,
        paid_amount_poisha=0,
        remaining_amount_poisha=amount_poisha,
        description=(req.description or "").strip() or None,
        due_date=due_d,
        is_paid=False,
        is_opening_balance=bool(req.is_opening_balance),
        opening_balance_date=opening_d if req.is_opening_balance else None,
        sms_count=0,
        version=1,
        created_at=now,
        updated_at=now,
    )
    db.add(credit)

    item_dto = _serialize_credit(credit)
    db.add(LedgerTransaction(
        tx_id=f"LTX-{uuid.uuid4().hex[:12].upper()}",
        outlet_id=outlet.outlet_id,
        user_id=user.id,
        idempotency_key=clean_key,
        request_hash=req_hash,
        entity_type="customer_credit",
        entity_id=credit_id,
        action="opening_balance" if req.is_opening_balance else "create",
        amount_poisha=amount_poisha,
        is_opening_balance=bool(req.is_opening_balance),
        response_json=item_dto.model_dump_json(),
        note=credit.description,
        created_at=now,
    ))

    if commit:
        db.commit()
        db.refresh(credit)
    else:
        db.flush()

    return CustomerCreditMutationResponse(
        success=True,
        idempotent_replay=False,
        item=_serialize_credit(credit),
    )


def pay_customer_credit(
    db: Session,
    outlet: Outlet,
    user: User,
    credit_id: str,
    req: CustomerCreditPayRequest,
    *,
    commit: bool = True,
) -> CustomerCreditMutationResponse:
    clean_key = req.idempotency_key.strip()
    pay_poisha = bdt_to_poisha_exact(req.amount_bdt, "amount_bdt")

    req_hash = _canonical_hash({
        "op": "pay_credit",
        "outlet_id": outlet.outlet_id,
        "credit_id": credit_id.strip(),
        "amount_poisha": pay_poisha,
        "note": (req.note or "").strip() or None,
    })

    existing_tx = _check_idempotency_tx(db, outlet.outlet_id, clean_key, req_hash)
    if existing_tx:
        credit_row = db.execute(
            select(CustomerCredit).where(
                CustomerCredit.credit_id == credit_id.strip(),
                CustomerCredit.outlet_id == outlet.outlet_id,
            )
        ).scalar_one_or_none()
        if existing_tx.response_json:
            return CustomerCreditMutationResponse(
                success=True,
                idempotent_replay=True,
                item=CustomerCreditItem.model_validate_json(existing_tx.response_json),
            )
        if credit_row:
            return CustomerCreditMutationResponse(
                success=True,
                idempotent_replay=True,
                item=_serialize_credit(credit_row),
            )

    credit = db.execute(
        select(CustomerCredit).where(
            CustomerCredit.credit_id == credit_id.strip(),
            CustomerCredit.outlet_id == outlet.outlet_id,
        )
    ).scalar_one_or_none()
    if not credit:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Customer credit '{credit_id}' not found for outlet '{outlet.outlet_id}'.",
        )

    if req.expected_version is not None and credit.version != req.expected_version:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "VERSION_CONFLICT",
                "message": "Customer credit was modified on another session before this payment synced.",
                "expected_version": req.expected_version,
                "server_version": credit.version,
                "server_record": _serialize_credit(credit).model_dump(),
            },
        )

    if credit.is_paid or credit.remaining_amount_poisha <= 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "ALREADY_PAID",
                "message": "This customer credit is already settled.",
                "server_record": _serialize_credit(credit).model_dump(),
            },
        )

    if pay_poisha > credit.remaining_amount_poisha:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Payment amount ({_poisha_to_bdt(pay_poisha)} BDT) exceeds remaining due "
                f"({_poisha_to_bdt(credit.remaining_amount_poisha)} BDT)."
            ),
        )

    now = _now_iso()
    credit.paid_amount_poisha += pay_poisha
    credit.remaining_amount_poisha = max(0, credit.original_amount_poisha - credit.paid_amount_poisha)
    credit.is_paid = credit.remaining_amount_poisha == 0
    if credit.is_paid:
        credit.paid_at = now
    credit.version += 1
    credit.updated_at = now

    item_dto = _serialize_credit(credit)
    db.add(LedgerTransaction(
        tx_id=f"LTX-{uuid.uuid4().hex[:12].upper()}",
        outlet_id=outlet.outlet_id,
        user_id=user.id,
        idempotency_key=clean_key,
        request_hash=req_hash,
        entity_type="customer_credit",
        entity_id=credit.credit_id,
        action="payment",
        amount_poisha=pay_poisha,
        is_opening_balance=bool(credit.is_opening_balance),
        response_json=item_dto.model_dump_json(),
        note=(req.note or "").strip() or None,
        created_at=now,
    ))

    if commit:
        db.commit()
        db.refresh(credit)
    else:
        db.flush()

    return CustomerCreditMutationResponse(
        success=True,
        idempotent_replay=False,
        item=_serialize_credit(credit),
    )


def log_customer_credit_sms(
    db: Session,
    outlet: Outlet,
    credit_id: str,
    req: CustomerCreditSmsRequest,
) -> CustomerCreditMutationResponse:
    credit = db.execute(
        select(CustomerCredit).where(
            CustomerCredit.credit_id == credit_id.strip(),
            CustomerCredit.outlet_id == outlet.outlet_id,
        )
    ).scalar_one_or_none()
    if not credit:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Customer credit '{credit_id}' not found for outlet '{outlet.outlet_id}'.",
        )
    now = _now_iso()
    if req.customer_phone and req.customer_phone.strip():
        credit.customer_phone = req.customer_phone.strip()
    credit.last_sms_sent_at = now
    credit.sms_count = int(credit.sms_count or 0) + 1
    credit.version += 1
    credit.updated_at = now
    db.commit()
    db.refresh(credit)
    return CustomerCreditMutationResponse(success=True, idempotent_replay=False, item=_serialize_credit(credit))


# ─── Supplier Dues ────────────────────────────────────────────────────────────

def list_supplier_dues(db: Session, outlet: Outlet) -> SupplierDueListResponse:
    rows = db.execute(
        select(SupplierDue)
        .where(SupplierDue.outlet_id == outlet.outlet_id)
        .order_by(SupplierDue.remaining_amount_poisha.desc(), SupplierDue.created_at.desc())
    ).scalars().all()

    items = [_serialize_supplier_due(r) for r in rows]
    total_payable = sum(r.remaining_amount_poisha for r in rows if r.remaining_amount_poisha > 0)
    opening_payable = sum(
        r.remaining_amount_poisha
        for r in rows
        if r.remaining_amount_poisha > 0 and r.is_opening_balance
    )
    subsequent_payable = total_payable - opening_payable
    unpaid_count = sum(1 for r in rows if r.remaining_amount_poisha > 0)

    return SupplierDueListResponse(
        outlet_id=outlet.outlet_id,
        outlet_name=outlet.outlet_name,
        total_payable_bdt=_poisha_to_bdt(total_payable),
        opening_payable_bdt=_poisha_to_bdt(opening_payable),
        subsequent_payable_bdt=_poisha_to_bdt(subsequent_payable),
        unpaid_count=unpaid_count,
        total_count=len(items),
        items=items,
    )


def create_supplier_due(
    db: Session,
    outlet: Outlet,
    user: User,
    req: SupplierDueCreateRequest,
    *,
    commit: bool = True,
) -> SupplierDueMutationResponse:
    clean_key = req.idempotency_key.strip()
    clean_sup = req.supplier_name.strip()
    clean_comp = req.company_name.strip()
    if not clean_sup or not clean_comp:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Both supplier_name and company_name are required.",
        )

    amount_poisha = bdt_to_poisha_exact(req.amount_bdt, "amount_bdt")
    due_d = _parse_optional_iso_date(req.due_date, "due_date")
    opening_d = _parse_optional_iso_date(req.opening_balance_date, "opening_balance_date")
    if req.is_opening_balance and opening_d is None:
        opening_d = outlet.business_start_date or date.today()

    req_hash = _canonical_hash({
        "op": "create_supplier_due",
        "outlet_id": outlet.outlet_id,
        "supplier_name": clean_sup,
        "company_name": clean_comp,
        "supplier_phone": (req.supplier_phone or "").strip() or None,
        "amount_poisha": amount_poisha,
        "due_date": due_d.isoformat() if due_d else None,
        "is_opening_balance": bool(req.is_opening_balance),
        "opening_balance_date": opening_d.isoformat() if opening_d else None,
        "note": (req.note or "").strip() or None,
    })

    existing_tx = _check_idempotency_tx(db, outlet.outlet_id, clean_key, req_hash)
    if existing_tx:
        existing_due = db.get(SupplierDue, existing_tx.entity_id)
        if existing_due:
            return SupplierDueMutationResponse(
                success=True,
                idempotent_replay=True,
                item=_serialize_supplier_due(existing_due),
            )

    now = _now_iso()
    due_id = f"DUE-{uuid.uuid4().hex[:12].upper()}"
    due = SupplierDue(
        due_id=due_id,
        outlet_id=outlet.outlet_id,
        user_id=user.id,
        idempotency_key=clean_key,
        supplier_name=clean_sup,
        company_name=clean_comp,
        supplier_phone=(req.supplier_phone or "").strip() or None,
        amount_poisha=amount_poisha,
        paid_amount_poisha=0,
        remaining_amount_poisha=amount_poisha,
        due_date=due_d,
        status="unpaid",
        is_opening_balance=bool(req.is_opening_balance),
        opening_balance_date=opening_d if req.is_opening_balance else None,
        note=(req.note or "").strip() or None,
        version=1,
        created_at=now,
        updated_at=now,
    )
    db.add(due)

    item_dto = _serialize_supplier_due(due)
    db.add(LedgerTransaction(
        tx_id=f"LTX-{uuid.uuid4().hex[:12].upper()}",
        outlet_id=outlet.outlet_id,
        user_id=user.id,
        idempotency_key=clean_key,
        request_hash=req_hash,
        entity_type="supplier_due",
        entity_id=due_id,
        action="opening_balance" if req.is_opening_balance else "create",
        amount_poisha=amount_poisha,
        is_opening_balance=bool(req.is_opening_balance),
        response_json=item_dto.model_dump_json(),
        note=due.note,
        created_at=now,
    ))

    if commit:
        db.commit()
        db.refresh(due)
    else:
        db.flush()

    return SupplierDueMutationResponse(
        success=True,
        idempotent_replay=False,
        item=_serialize_supplier_due(due),
    )


def pay_supplier_due(
    db: Session,
    outlet: Outlet,
    user: User,
    due_id: str,
    req: SupplierDuePayRequest,
    *,
    commit: bool = True,
) -> SupplierDueMutationResponse:
    clean_key = req.idempotency_key.strip()
    pay_poisha = bdt_to_poisha_exact(req.amount_bdt, "amount_bdt")

    req_hash = _canonical_hash({
        "op": "pay_supplier_due",
        "outlet_id": outlet.outlet_id,
        "due_id": due_id.strip(),
        "amount_poisha": pay_poisha,
        "note": (req.note or "").strip() or None,
    })

    existing_tx = _check_idempotency_tx(db, outlet.outlet_id, clean_key, req_hash)
    if existing_tx:
        if existing_tx.response_json:
            return SupplierDueMutationResponse(
                success=True,
                idempotent_replay=True,
                item=SupplierDueItem.model_validate_json(existing_tx.response_json),
            )
        due_row = db.execute(
            select(SupplierDue).where(
                SupplierDue.due_id == due_id.strip(),
                SupplierDue.outlet_id == outlet.outlet_id,
            )
        ).scalar_one_or_none()
        if due_row:
            return SupplierDueMutationResponse(
                success=True,
                idempotent_replay=True,
                item=_serialize_supplier_due(due_row),
            )

    due = db.execute(
        select(SupplierDue).where(
            SupplierDue.due_id == due_id.strip(),
            SupplierDue.outlet_id == outlet.outlet_id,
        )
    ).scalar_one_or_none()
    if not due:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Supplier due '{due_id}' not found for outlet '{outlet.outlet_id}'.",
        )

    if req.expected_version is not None and due.version != req.expected_version:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "VERSION_CONFLICT",
                "message": "Supplier payable was modified on another session before this payment synced.",
                "expected_version": req.expected_version,
                "server_version": due.version,
                "server_record": _serialize_supplier_due(due).model_dump(),
            },
        )

    if due.remaining_amount_poisha <= 0 or due.status == "paid":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "ALREADY_PAID",
                "message": "This supplier invoice is already settled.",
                "server_record": _serialize_supplier_due(due).model_dump(),
            },
        )

    if pay_poisha > due.remaining_amount_poisha:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Payment amount ({_poisha_to_bdt(pay_poisha)} BDT) exceeds remaining payable "
                f"({_poisha_to_bdt(due.remaining_amount_poisha)} BDT)."
            ),
        )

    now = _now_iso()
    due.paid_amount_poisha += pay_poisha
    due.remaining_amount_poisha = max(0, due.amount_poisha - due.paid_amount_poisha)
    due.status = "paid" if due.remaining_amount_poisha == 0 else "partial"
    due.version += 1
    due.updated_at = now

    item_dto = _serialize_supplier_due(due)
    db.add(LedgerTransaction(
        tx_id=f"LTX-{uuid.uuid4().hex[:12].upper()}",
        outlet_id=outlet.outlet_id,
        user_id=user.id,
        idempotency_key=clean_key,
        request_hash=req_hash,
        entity_type="supplier_due",
        entity_id=due.due_id,
        action="payment",
        amount_poisha=pay_poisha,
        is_opening_balance=bool(due.is_opening_balance),
        response_json=item_dto.model_dump_json(),
        note=(req.note or "").strip() or None,
        created_at=now,
    ))

    if commit:
        db.commit()
        db.refresh(due)
    else:
        db.flush()

    return SupplierDueMutationResponse(
        success=True,
        idempotent_replay=False,
        item=_serialize_supplier_due(due),
    )


# ─── Expenses ─────────────────────────────────────────────────────────────────

def list_expenses(db: Session, outlet: Outlet) -> ExpenseListResponse:
    rows = db.execute(
        select(ShopExpense)
        .where(ShopExpense.outlet_id == outlet.outlet_id)
        .order_by(ShopExpense.expense_date.desc(), ShopExpense.created_at.desc())
    ).scalars().all()

    items = [_serialize_expense(r) for r in rows]
    total_poisha = sum(r.amount_poisha for r in rows)
    opening_poisha = sum(r.amount_poisha for r in rows if r.is_opening_balance)
    subsequent_poisha = total_poisha - opening_poisha

    return ExpenseListResponse(
        outlet_id=outlet.outlet_id,
        outlet_name=outlet.outlet_name,
        total_expenses_bdt=_poisha_to_bdt(total_poisha),
        opening_expenses_bdt=_poisha_to_bdt(opening_poisha),
        subsequent_expenses_bdt=_poisha_to_bdt(subsequent_poisha),
        total_count=len(items),
        items=items,
    )


def create_expense(
    db: Session,
    outlet: Outlet,
    user: User,
    req: ExpenseCreateRequest,
    *,
    commit: bool = True,
) -> ExpenseMutationResponse:
    clean_key = req.idempotency_key.strip()
    clean_title = req.title.strip()
    if not clean_title:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Expense title is required.")

    clean_cat = req.category.strip().lower()
    if clean_cat not in VALID_EXPENSE_CATEGORIES:
        clean_cat = "other"

    amount_poisha = bdt_to_poisha_exact(req.amount_bdt, "amount_bdt")
    exp_date = _parse_optional_iso_date(req.expense_date, "expense_date") or date.today()

    req_hash = _canonical_hash({
        "op": "create_expense",
        "outlet_id": outlet.outlet_id,
        "category": clean_cat,
        "title": clean_title,
        "amount_poisha": amount_poisha,
        "expense_date": exp_date.isoformat(),
        "is_opening_balance": bool(req.is_opening_balance),
        "note": (req.note or "").strip() or None,
    })

    existing_tx = _check_idempotency_tx(db, outlet.outlet_id, clean_key, req_hash)
    if existing_tx:
        existing_exp = db.get(ShopExpense, existing_tx.entity_id)
        if existing_exp:
            return ExpenseMutationResponse(
                success=True,
                idempotent_replay=True,
                item=_serialize_expense(existing_exp),
            )

    now = _now_iso()
    expense_id = f"EXP-{uuid.uuid4().hex[:12].upper()}"
    exp = ShopExpense(
        expense_id=expense_id,
        outlet_id=outlet.outlet_id,
        user_id=user.id,
        idempotency_key=clean_key,
        category=clean_cat,
        title=clean_title,
        amount_poisha=amount_poisha,
        expense_date=exp_date,
        is_opening_balance=bool(req.is_opening_balance),
        note=(req.note or "").strip() or None,
        version=1,
        created_at=now,
        updated_at=now,
    )
    db.add(exp)

    item_dto = _serialize_expense(exp)
    db.add(LedgerTransaction(
        tx_id=f"LTX-{uuid.uuid4().hex[:12].upper()}",
        outlet_id=outlet.outlet_id,
        user_id=user.id,
        idempotency_key=clean_key,
        request_hash=req_hash,
        entity_type="expense",
        entity_id=expense_id,
        action="opening_balance" if req.is_opening_balance else "create",
        amount_poisha=amount_poisha,
        is_opening_balance=bool(req.is_opening_balance),
        response_json=item_dto.model_dump_json(),
        note=exp.note,
        created_at=now,
    ))

    if commit:
        db.commit()
        db.refresh(exp)
    else:
        db.flush()

    return ExpenseMutationResponse(
        success=True,
        idempotent_replay=False,
        item=_serialize_expense(exp),
    )


# ─── Unified Ledger Summary ───────────────────────────────────────────────────

def get_ledger_summary(db: Session, outlet: Outlet) -> LedgerSummaryResponse:
    credits = db.execute(
        select(CustomerCredit).where(CustomerCredit.outlet_id == outlet.outlet_id)
    ).scalars().all()
    dues = db.execute(
        select(SupplierDue).where(SupplierDue.outlet_id == outlet.outlet_id)
    ).scalars().all()
    expenses = db.execute(
        select(ShopExpense).where(ShopExpense.outlet_id == outlet.outlet_id)
    ).scalars().all()

    unpaid_credits = [c for c in credits if not c.is_paid and c.remaining_amount_poisha > 0]
    c_total = sum(c.remaining_amount_poisha for c in unpaid_credits)
    c_open = sum(c.remaining_amount_poisha for c in unpaid_credits if c.is_opening_balance)
    c_sub = c_total - c_open

    # Aggregate unpaid dues by customer name to find highest debtor truthfully
    by_customer: Dict[str, Dict[str, Any]] = {}
    for c in unpaid_credits:
        key = c.customer_name.strip().lower()
        entry = by_customer.setdefault(key, {
            "name": c.customer_name.strip(),
            "poisha": 0,
            "is_opening": True,
        })
        entry["poisha"] += c.remaining_amount_poisha
        entry["is_opening"] = entry["is_opening"] and bool(c.is_opening_balance)

    highest_debtor: Optional[DebtorSummary] = None
    if by_customer:
        top = max(by_customer.values(), key=lambda x: x["poisha"])
        highest_debtor = DebtorSummary(
            customer_name=top["name"],
            outstanding_bdt=_poisha_to_bdt(top["poisha"]),
            is_opening_balance=bool(top["is_opening"]),
        )

    unpaid_dues = [d for d in dues if d.remaining_amount_poisha > 0]
    s_total = sum(d.remaining_amount_poisha for d in unpaid_dues)
    s_open = sum(d.remaining_amount_poisha for d in unpaid_dues if d.is_opening_balance)
    s_sub = s_total - s_open

    e_total = sum(e.amount_poisha for e in expenses)
    e_open = sum(e.amount_poisha for e in expenses if e.is_opening_balance)
    e_sub = e_total - e_open

    return LedgerSummaryResponse(
        outlet_id=outlet.outlet_id,
        outlet_name=outlet.outlet_name,
        business_start_date=outlet.business_start_date.isoformat() if outlet.business_start_date else None,
        customer_dues_total_bdt=_poisha_to_bdt(c_total),
        customer_dues_opening_bdt=_poisha_to_bdt(c_open),
        customer_dues_subsequent_bdt=_poisha_to_bdt(c_sub),
        unpaid_customer_credits_count=len(unpaid_credits),
        highest_debtor=highest_debtor,
        supplier_dues_total_bdt=_poisha_to_bdt(s_total),
        supplier_dues_opening_bdt=_poisha_to_bdt(s_open),
        supplier_dues_subsequent_bdt=_poisha_to_bdt(s_sub),
        unpaid_supplier_dues_count=len(unpaid_dues),
        expenses_total_bdt=_poisha_to_bdt(e_total),
        expenses_opening_bdt=_poisha_to_bdt(e_open),
        expenses_subsequent_bdt=_poisha_to_bdt(e_sub),
        server_timestamp=_now_iso(),
    )


# ─── Scenario 2: Opening Balances Onboarding ──────────────────────────────────

def apply_opening_balances(
    db: Session,
    outlet: Outlet,
    user: User,
    req: OpeningBalancesRequest,
) -> OpeningBalancesResponse:
    """
    Atomically persists Scenario 2 existing-shop opening balances:
    - outlet.business_start_date
    - Optional opening stock batches (InventoryBatch + OutletProduct with average_daily_demand=0.0; NEVER fake Sale rows)
    - Optional opening customer dues (CustomerCredit with is_opening_balance=True)
    - Optional opening supplier payables (SupplierDue with is_opening_balance=True)
    - Marks user onboarding completed cleanly
    """
    clean_key = req.idempotency_key.strip()
    start_date = _parse_optional_iso_date(req.business_start_date, "business_start_date") or date.today()

    req_hash = _canonical_hash({
        "op": "opening_balances",
        "outlet_id": outlet.outlet_id,
        "business_start_date": start_date.isoformat(),
        "opening_stocks": [s.model_dump(mode="json") for s in req.opening_stocks],
        "opening_customer_credits": [c.model_dump(mode="json") for c in req.opening_customer_credits],
        "opening_supplier_dues": [d.model_dump(mode="json") for d in req.opening_supplier_dues],
    })

    existing_tx = _check_idempotency_tx(db, outlet.outlet_id, clean_key, req_hash)
    if existing_tx and existing_tx.response_json:
        resp = OpeningBalancesResponse.model_validate_json(existing_tx.response_json)
        resp.idempotent_replay = True
        return resp

    now = _now_iso()
    outlet.business_start_date = start_date

    created_products = 0
    created_batches = 0
    created_credits = 0
    created_dues = 0
    opening_credits_poisha = 0
    opening_dues_poisha = 0

    for idx, stock in enumerate(req.opening_stocks):
        cost_poisha = bdt_to_poisha_exact(stock.purchase_cost_bdt, f"opening_stocks[{idx}].purchase_cost_bdt")
        sell_poisha = bdt_to_poisha_exact(stock.selling_price_bdt, f"opening_stocks[{idx}].selling_price_bdt")
        exp_date = _parse_optional_iso_date(stock.expiry_date, f"opening_stocks[{idx}].expiry_date")
        if exp_date is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"opening_stocks[{idx}].expiry_date is required.",
            )

        prod_id = f"PRD-USR-{uuid.uuid4().hex[:8].upper()}"
        op_id = f"OP-USR-{uuid.uuid4().hex[:10].upper()}"
        batch_id = f"BAT-OPN-{uuid.uuid4().hex[:10].upper()}"

        db.add(Product(
            product_id=prod_id,
            product_name=stock.product_name.strip(),
            product_name_bn=(stock.product_name_bn or stock.product_name).strip(),
            category=stock.category.strip(),
            unit=stock.unit.strip(),
            perishable_status="Perishable",
            typical_shelf_life_days=max(1, (exp_date - start_date).days),
            storage_type="Ambient",
            average_cost_price_poisha=cost_poisha,
            average_selling_price_poisha=sell_poisha,
            is_essential_item=False,
        ))
        db.flush()

        db.add(OutletProduct(
            outlet_product_id=op_id,
            outlet_id=outlet.outlet_id,
            product_id=prod_id,
            selling_price_poisha=sell_poisha,
            purchase_cost_poisha=cost_poisha,
            minimum_stock_level=1,
            maximum_stock_level=max(100, stock.quantity * 2),
            reorder_point=stock.reorder_point,
            average_daily_demand=0.0,
            is_active=True,
        ))
        created_products += 1

        db.add(InventoryBatch(
            batch_id=batch_id,
            outlet_id=outlet.outlet_id,
            product_id=prod_id,
            batch_received_date=start_date,
            manufacturing_date=None,
            expiry_date=exp_date,
            initial_quantity=stock.quantity,
            remaining_quantity=stock.quantity,
            purchase_cost_per_unit_poisha=cost_poisha,
            selling_price_per_unit_poisha=sell_poisha,
            storage_condition="Ambient",
            batch_status="In stock",
        ))
        created_batches += 1

    for idx, cr in enumerate(req.opening_customer_credits):
        res = create_customer_credit(
            db,
            outlet,
            user,
            CustomerCreditCreateRequest(
                idempotency_key=f"{clean_key}:crd:{idx}",
                customer_name=cr.customer_name,
                customer_phone=cr.customer_phone,
                amount_bdt=cr.amount_bdt,
                description=cr.description or "প্রারম্ভিক বাকি (Opening Balance)",
                due_date=cr.due_date,
                is_opening_balance=True,
                opening_balance_date=start_date.isoformat(),
            ),
            commit=False,
        )
        created_credits += 1
        opening_credits_poisha += bdt_to_poisha_exact(cr.amount_bdt)

    for idx, sd in enumerate(req.opening_supplier_dues):
        res = create_supplier_due(
            db,
            outlet,
            user,
            SupplierDueCreateRequest(
                idempotency_key=f"{clean_key}:due:{idx}",
                supplier_name=sd.supplier_name,
                company_name=sd.company_name,
                supplier_phone=sd.supplier_phone,
                amount_bdt=sd.amount_bdt,
                due_date=sd.due_date,
                is_opening_balance=True,
                opening_balance_date=start_date.isoformat(),
                note=sd.note or "প্রারম্ভিক ডিলার দেনা (Opening Balance)",
            ),
            commit=False,
        )
        created_dues += 1
        opening_dues_poisha += bdt_to_poisha_exact(sd.amount_bdt)

    user.onboarding_status = "completed"
    user.onboarding_completed = True

    resp = OpeningBalancesResponse(
        success=True,
        idempotent_replay=False,
        outlet_id=outlet.outlet_id,
        business_start_date=start_date.isoformat(),
        created_products_count=created_products,
        created_batches_count=created_batches,
        created_credits_count=created_credits,
        created_supplier_dues_count=created_dues,
        opening_customer_dues_bdt=_poisha_to_bdt(opening_credits_poisha),
        opening_supplier_dues_bdt=_poisha_to_bdt(opening_dues_poisha),
        onboarding_completed=True,
        onboarding_status="completed",
    )

    db.add(LedgerTransaction(
        tx_id=f"LTX-{uuid.uuid4().hex[:12].upper()}",
        outlet_id=outlet.outlet_id,
        user_id=user.id,
        idempotency_key=clean_key,
        request_hash=req_hash,
        entity_type="opening_balance",
        entity_id=outlet.outlet_id,
        action="opening_balance",
        amount_poisha=opening_credits_poisha + opening_dues_poisha,
        is_opening_balance=True,
        response_json=resp.model_dump_json(),
        note=f"Opening balances initialized as of {start_date.isoformat()}",
        created_at=now,
    ))
    db.commit()
    return resp


# ─── Hybrid Outbox Batch Sync ─────────────────────────────────────────────────

def sync_ledger_operations(
    db: Session,
    outlet: Outlet,
    user: User,
    req: LedgerSyncRequest,
) -> LedgerSyncResponse:
    """
    Processes queued offline ledger operations sequentially inside isolated SAVEPOINTs
    so a CONFLICT or validation failure on one entry never discards or corrupts others.
    """
    results: List[LedgerSyncItemResult] = []
    synced_count = 0
    conflict_count = 0
    failed_count = 0

    for op in req.operations:
        sp = db.begin_nested()
        try:
            res_item = _execute_single_sync_op(db, outlet, user, op)
            sp.commit()
            results.append(res_item)
            synced_count += 1
        except HTTPException as exc:
            sp.rollback()
            if exc.status_code == status.HTTP_409_CONFLICT:
                conflict_count += 1
                detail = exc.detail
                server_record = detail.get("server_record") if isinstance(detail, dict) else None
                msg = detail.get("message") if isinstance(detail, dict) else str(detail)
                results.append(LedgerSyncItemResult(
                    operation_id=op.operation_id,
                    entity_type=op.entity_type,
                    action=op.action,
                    idempotency_key=op.idempotency_key,
                    status="CONFLICT",
                    entity_id=op.target_id,
                    error=msg,
                    server_record=server_record,
                ))
            else:
                failed_count += 1
                results.append(LedgerSyncItemResult(
                    operation_id=op.operation_id,
                    entity_type=op.entity_type,
                    action=op.action,
                    idempotency_key=op.idempotency_key,
                    status="FAILED",
                    entity_id=op.target_id,
                    error=str(exc.detail),
                ))
        except Exception as exc:
            sp.rollback()
            failed_count += 1
            results.append(LedgerSyncItemResult(
                operation_id=op.operation_id,
                entity_type=op.entity_type,
                action=op.action,
                idempotency_key=op.idempotency_key,
                status="FAILED",
                entity_id=op.target_id,
                error=str(exc),
            ))

    db.commit()
    summary = get_ledger_summary(db, outlet)
    return LedgerSyncResponse(
        success=(failed_count == 0 and conflict_count == 0),
        outlet_id=outlet.outlet_id,
        synced_count=synced_count,
        conflict_count=conflict_count,
        failed_count=failed_count,
        results=results,
        summary=summary,
    )


def _execute_single_sync_op(
    db: Session,
    outlet: Outlet,
    user: User,
    op: LedgerSyncOperation,
) -> LedgerSyncItemResult:
    p = op.payload or {}
    if op.entity_type == "customer_credit" and op.action == "create":
        res = create_customer_credit(
            db,
            outlet,
            user,
            CustomerCreditCreateRequest(
                idempotency_key=op.idempotency_key,
                customer_name=p.get("customer_name") or p.get("customerName") or "",
                customer_phone=p.get("customer_phone") or p.get("customerPhone"),
                amount_bdt=p.get("amount_bdt") if p.get("amount_bdt") is not None else p.get("amount"),
                description=p.get("description"),
                due_date=p.get("due_date") or p.get("dueDate"),
                is_opening_balance=bool(p.get("is_opening_balance", False)),
                opening_balance_date=p.get("opening_balance_date"),
            ),
            commit=False,
        )
        return LedgerSyncItemResult(
            operation_id=op.operation_id,
            entity_type=op.entity_type,
            action=op.action,
            idempotency_key=op.idempotency_key,
            status="SYNCED",
            idempotent_replay=res.idempotent_replay,
            entity_id=res.item.credit_id,
            server_record=res.item.model_dump(),
        )

    if op.entity_type == "customer_credit" and op.action == "pay":
        if not op.target_id:
            raise HTTPException(status_code=422, detail="target_id is required for credit payment sync.")
        res = pay_customer_credit(
            db,
            outlet,
            user,
            op.target_id,
            CustomerCreditPayRequest(
                idempotency_key=op.idempotency_key,
                amount_bdt=p.get("amount_bdt") if p.get("amount_bdt") is not None else p.get("amount"),
                expected_version=op.expected_version,
                note=p.get("note"),
            ),
            commit=False,
        )
        return LedgerSyncItemResult(
            operation_id=op.operation_id,
            entity_type=op.entity_type,
            action=op.action,
            idempotency_key=op.idempotency_key,
            status="SYNCED",
            idempotent_replay=res.idempotent_replay,
            entity_id=res.item.credit_id,
            server_record=res.item.model_dump(),
        )

    if op.entity_type == "supplier_due" and op.action == "create":
        res = create_supplier_due(
            db,
            outlet,
            user,
            SupplierDueCreateRequest(
                idempotency_key=op.idempotency_key,
                supplier_name=p.get("supplier_name") or p.get("supplierName") or "",
                company_name=p.get("company_name") or p.get("companyName") or "",
                supplier_phone=p.get("supplier_phone") or p.get("supplierPhone"),
                amount_bdt=p.get("amount_bdt") if p.get("amount_bdt") is not None else p.get("amount"),
                due_date=p.get("due_date") or p.get("dueDate"),
                is_opening_balance=bool(p.get("is_opening_balance", False)),
                opening_balance_date=p.get("opening_balance_date"),
                note=p.get("note"),
            ),
            commit=False,
        )
        return LedgerSyncItemResult(
            operation_id=op.operation_id,
            entity_type=op.entity_type,
            action=op.action,
            idempotency_key=op.idempotency_key,
            status="SYNCED",
            idempotent_replay=res.idempotent_replay,
            entity_id=res.item.due_id,
            server_record=res.item.model_dump(),
        )

    if op.entity_type == "supplier_due" and op.action == "pay":
        if not op.target_id:
            raise HTTPException(status_code=422, detail="target_id is required for supplier payment sync.")
        res = pay_supplier_due(
            db,
            outlet,
            user,
            op.target_id,
            SupplierDuePayRequest(
                idempotency_key=op.idempotency_key,
                amount_bdt=p.get("amount_bdt") if p.get("amount_bdt") is not None else p.get("amount"),
                expected_version=op.expected_version,
                note=p.get("note"),
            ),
            commit=False,
        )
        return LedgerSyncItemResult(
            operation_id=op.operation_id,
            entity_type=op.entity_type,
            action=op.action,
            idempotency_key=op.idempotency_key,
            status="SYNCED",
            idempotent_replay=res.idempotent_replay,
            entity_id=res.item.due_id,
            server_record=res.item.model_dump(),
        )

    if op.entity_type == "expense" and op.action == "create":
        res = create_expense(
            db,
            outlet,
            user,
            ExpenseCreateRequest(
                idempotency_key=op.idempotency_key,
                category=p.get("category") or "other",
                title=p.get("title") or "",
                amount_bdt=p.get("amount_bdt") if p.get("amount_bdt") is not None else p.get("amount"),
                expense_date=p.get("expense_date") or p.get("date"),
                is_opening_balance=bool(p.get("is_opening_balance", False)),
                note=p.get("note"),
            ),
            commit=False,
        )
        return LedgerSyncItemResult(
            operation_id=op.operation_id,
            entity_type=op.entity_type,
            action=op.action,
            idempotency_key=op.idempotency_key,
            status="SYNCED",
            idempotent_replay=res.idempotent_replay,
            entity_id=res.item.expense_id,
            server_record=res.item.model_dump(),
        )

    raise HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail=f"Unsupported sync operation: entity_type='{op.entity_type}', action='{op.action}'.",
    )
