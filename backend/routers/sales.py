"""
Haalkhata — Authoritative Sales Transaction Router
==================================================

Exposes authenticated, outlet-scoped POS sales endpoints backed by SQLite
with atomic FEFO batch stock deduction and idempotency protection.
"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Outlet
from backend.security import verify_outlet_access
from backend.schemas.business import (
    SaleCreateRequest,
    SaleCreateResponse,
    OutletSalesListResponse,
)
from backend.services.inventory_service import (
    record_sale_transaction,
    list_outlet_sales,
)

router = APIRouter(prefix="/api/v1/outlets", tags=["Business — Sales"])


@router.post(
    "/{outlet_id}/sales",
    response_model=SaleCreateResponse,
    summary="Record POS Sale (FEFO Stock Deduction)",
    description=(
        "Records a multi-item sale in SQLite and atomically deducts quantities from "
        "active unexpired inventory batches in FEFO (First Expired, First Out) order."
    ),
)
def create_outlet_sale(
    req: SaleCreateRequest,
    outlet: Outlet = Depends(verify_outlet_access),
    db: Session = Depends(get_db),
) -> SaleCreateResponse:
    return record_sale_transaction(db=db, outlet=outlet, req=req)


@router.get(
    "/{outlet_id}/sales",
    response_model=OutletSalesListResponse,
    summary="List Recent Outlet Sales",
)
def get_outlet_sales(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    outlet: Outlet = Depends(verify_outlet_access),
    db: Session = Depends(get_db),
) -> OutletSalesListResponse:
    return list_outlet_sales(db=db, outlet=outlet, limit=limit, offset=offset)
