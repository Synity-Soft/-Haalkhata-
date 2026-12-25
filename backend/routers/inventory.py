"""
BazarBondhu AI — Outlet Inventory Router
========================================

Exposes product-level inventory reads and authoritative SQLite writes
(product creation/update and batch intake) scoped to authenticated outlet ownership.
"""

from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Outlet
from backend.security import verify_outlet_access
from backend.schemas.business import (
    OutletInventoryResponse,
    ProductCreateRequest,
    ProductUpdateRequest,
    ProductWriteResponse,
    BatchCreateRequest,
    BatchWriteResponse,
)
from backend.services.inventory_service import (
    list_outlet_inventory,
    create_outlet_product,
    update_outlet_product,
    create_inventory_batch,
)

router = APIRouter(prefix="/api/v1/outlets", tags=["Business — Inventory"])


@router.get(
    "/{outlet_id}/inventory",
    response_model=OutletInventoryResponse,
    summary="Outlet Active Inventory",
    description="Returns outlet inventory grouped by product with low-stock flags and FEFO batch details.",
)
def get_outlet_inventory(
    category: Optional[str] = Query(None, description="Optional category filter (e.g. 'Rice and grains')"),
    search: Optional[str] = Query(None, description="Optional product name or ID search"),
    include_out_of_stock: bool = Query(default=False, description="Include registered products with 0 stock"),
    limit: int = Query(default=50, ge=1, le=500, description="Maximum products per page"),
    offset: int = Query(default=0, ge=0, description="Pagination offset"),
    outlet: Outlet = Depends(verify_outlet_access),
    db: Session = Depends(get_db),
) -> OutletInventoryResponse:
    return list_outlet_inventory(
        db=db,
        outlet=outlet,
        category=category,
        search=search,
        include_out_of_stock=include_out_of_stock,
        limit=limit,
        offset=offset,
    )


@router.post(
    "/{outlet_id}/products",
    response_model=ProductWriteResponse,
    summary="Add Product to Outlet Catalog",
)
def add_outlet_product(
    req: ProductCreateRequest,
    outlet: Outlet = Depends(verify_outlet_access),
    db: Session = Depends(get_db),
) -> ProductWriteResponse:
    return create_outlet_product(db=db, outlet=outlet, req=req)


@router.put(
    "/{outlet_id}/products/{product_id}",
    response_model=ProductWriteResponse,
    summary="Update Outlet Product Pricing & Thresholds",
)
def edit_outlet_product(
    product_id: str,
    req: ProductUpdateRequest,
    outlet: Outlet = Depends(verify_outlet_access),
    db: Session = Depends(get_db),
) -> ProductWriteResponse:
    return update_outlet_product(db=db, outlet=outlet, product_id=product_id, req=req)


@router.post(
    "/{outlet_id}/batches",
    response_model=BatchWriteResponse,
    summary="Receive New Inventory Batch",
)
def add_outlet_batch(
    req: BatchCreateRequest,
    outlet: Outlet = Depends(verify_outlet_access),
    db: Session = Depends(get_db),
) -> BatchWriteResponse:
    return create_inventory_batch(db=db, outlet=outlet, req=req)
