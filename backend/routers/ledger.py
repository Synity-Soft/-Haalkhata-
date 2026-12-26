"""
Haalkhata — Hybrid Financial Ledger Router
===========================================

Exposes outlet-scoped, JWT-authenticated endpoints for:
- Customer credits / receivables & repayments
- Supplier / distributor payables & repayments
- Operating expenses
- Unified ledger summary
- Scenario 2 existing-shop opening balances
- Hybrid offline outbox batch sync
"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Outlet, User
from backend.security import get_current_user, verify_outlet_access
from backend.schemas.ledger import (
    CustomerCreditCreateRequest,
    CustomerCreditListResponse,
    CustomerCreditMutationResponse,
    CustomerCreditPayRequest,
    CustomerCreditSmsRequest,
    ExpenseCreateRequest,
    ExpenseListResponse,
    ExpenseMutationResponse,
    LedgerSummaryResponse,
    LedgerSyncRequest,
    LedgerSyncResponse,
    OpeningBalancesRequest,
    OpeningBalancesResponse,
    SupplierDueCreateRequest,
    SupplierDueListResponse,
    SupplierDueMutationResponse,
    SupplierDuePayRequest,
)
from backend.services.ledger_service import (
    apply_opening_balances,
    create_customer_credit,
    create_expense,
    create_supplier_due,
    get_ledger_summary,
    list_customer_credits,
    list_expenses,
    list_supplier_dues,
    log_customer_credit_sms,
    pay_customer_credit,
    pay_supplier_due,
    sync_ledger_operations,
)

router = APIRouter(prefix="/api/v1/outlets", tags=["Business — Hybrid Financial Ledger"])


@router.get("/{outlet_id}/ledger/summary", response_model=LedgerSummaryResponse)
def get_outlet_ledger_summary(
    outlet: Outlet = Depends(verify_outlet_access),
    db: Session = Depends(get_db),
) -> LedgerSummaryResponse:
    return get_ledger_summary(db=db, outlet=outlet)


@router.get("/{outlet_id}/credits", response_model=CustomerCreditListResponse)
def get_outlet_credits(
    outlet: Outlet = Depends(verify_outlet_access),
    db: Session = Depends(get_db),
) -> CustomerCreditListResponse:
    return list_customer_credits(db=db, outlet=outlet)


@router.post("/{outlet_id}/credits", response_model=CustomerCreditMutationResponse)
def post_outlet_credit(
    req: CustomerCreditCreateRequest,
    outlet: Outlet = Depends(verify_outlet_access),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CustomerCreditMutationResponse:
    return create_customer_credit(db=db, outlet=outlet, user=current_user, req=req)


@router.post("/{outlet_id}/credits/{credit_id}/pay", response_model=CustomerCreditMutationResponse)
def post_pay_credit(
    credit_id: str,
    req: CustomerCreditPayRequest,
    outlet: Outlet = Depends(verify_outlet_access),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CustomerCreditMutationResponse:
    return pay_customer_credit(db=db, outlet=outlet, user=current_user, credit_id=credit_id, req=req)


@router.post("/{outlet_id}/credits/{credit_id}/sms", response_model=CustomerCreditMutationResponse)
def post_credit_sms(
    credit_id: str,
    req: CustomerCreditSmsRequest,
    outlet: Outlet = Depends(verify_outlet_access),
    db: Session = Depends(get_db),
) -> CustomerCreditMutationResponse:
    return log_customer_credit_sms(db=db, outlet=outlet, credit_id=credit_id, req=req)


@router.get("/{outlet_id}/supplier-dues", response_model=SupplierDueListResponse)
def get_outlet_supplier_dues(
    outlet: Outlet = Depends(verify_outlet_access),
    db: Session = Depends(get_db),
) -> SupplierDueListResponse:
    return list_supplier_dues(db=db, outlet=outlet)


@router.post("/{outlet_id}/supplier-dues", response_model=SupplierDueMutationResponse)
def post_outlet_supplier_due(
    req: SupplierDueCreateRequest,
    outlet: Outlet = Depends(verify_outlet_access),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SupplierDueMutationResponse:
    return create_supplier_due(db=db, outlet=outlet, user=current_user, req=req)


@router.post("/{outlet_id}/supplier-dues/{due_id}/pay", response_model=SupplierDueMutationResponse)
def post_pay_supplier_due(
    due_id: str,
    req: SupplierDuePayRequest,
    outlet: Outlet = Depends(verify_outlet_access),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SupplierDueMutationResponse:
    return pay_supplier_due(db=db, outlet=outlet, user=current_user, due_id=due_id, req=req)


@router.get("/{outlet_id}/expenses", response_model=ExpenseListResponse)
def get_outlet_expenses(
    outlet: Outlet = Depends(verify_outlet_access),
    db: Session = Depends(get_db),
) -> ExpenseListResponse:
    return list_expenses(db=db, outlet=outlet)


@router.post("/{outlet_id}/expenses", response_model=ExpenseMutationResponse)
def post_outlet_expense(
    req: ExpenseCreateRequest,
    outlet: Outlet = Depends(verify_outlet_access),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseMutationResponse:
    return create_expense(db=db, outlet=outlet, user=current_user, req=req)


@router.post("/{outlet_id}/opening-balances", response_model=OpeningBalancesResponse)
def post_opening_balances(
    req: OpeningBalancesRequest,
    outlet: Outlet = Depends(verify_outlet_access),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OpeningBalancesResponse:
    return apply_opening_balances(db=db, outlet=outlet, user=current_user, req=req)


@router.post("/{outlet_id}/ledger/sync", response_model=LedgerSyncResponse)
def post_sync_ledger(
    req: LedgerSyncRequest,
    outlet: Outlet = Depends(verify_outlet_access),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LedgerSyncResponse:
    return sync_ledger_operations(db=db, outlet=outlet, user=current_user, req=req)
