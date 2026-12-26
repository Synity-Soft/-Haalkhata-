"""
BazarBondhu / Haalkhata AI — Centralized Authentication & Multi-Branch Router
=============================================================================

Secure, production-grade authentication with:
- Argon2id password hashing and automatic SHA-256 legacy migration.
- PyJWT 24-hour access token issuance on login and registration.
- Multi-branch ownership and branch synchronization with SQLite `outlets` and `user_outlets`.
- Strict access control preventing unauthorized cross-outlet access.
"""

import uuid
import logging
from datetime import datetime, date, timedelta, timezone
from typing import Optional, List, Dict, Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import select, func

from backend.database import get_db
from backend.locations import (
    DHAKA_PILOT_ZONES,
    BENCHMARK_AREA_TYPES,
    VALID_BUSINESS_SIZES,
    VALID_SHOPKEEPER_TYPES,
    resolve_dhaka_zone,
    validate_zone_neighbourhood,
    normalize_area_type,
    normalize_business_size,
)
from backend.models import (
    User,
    Outlet,
    UserOutlet,
    OutletProduct,
    InventoryBatch,
    Sale,
    WastageRecord,
    CustomerCredit,
    SupplierDue,
    ShopExpense,
)
from backend.security import (
    hash_password,
    verify_and_check_rehash,
    create_access_token,
    get_current_user,
    verify_outlet_access,
)

logger = logging.getLogger("bazarbondhu.auth")

router = APIRouter(prefix="/auth", tags=["Authentication"])


# ─── Request / Response Schemas ───────────────────────────────────────────────

class BranchInput(BaseModel):
    id: Optional[str] = None
    name: str = Field(..., min_length=1)
    country: Optional[str] = "Bangladesh"
    district: Optional[str] = "Dhaka"
    city: Optional[str] = "Dhaka"
    zone_id: Optional[str] = None
    zone_name: Optional[str] = None
    area: Optional[str] = None
    area_type: Optional[str] = None
    business_size: Optional[str] = None
    has_refrigeration: bool = False
    outlet_type: Optional[str] = "Grocery shop"
    business_start_date: Optional[str] = None


class BranchSummary(BaseModel):
    outlet_id: str
    outlet_name: str
    outlet_type: str
    country: Optional[str] = "Bangladesh"
    district: Optional[str] = None
    city: Optional[str] = None
    zone_id: Optional[str] = None
    zone_name: Optional[str] = None
    neighbourhood: Optional[str] = None
    area: Optional[str] = None
    area_type: Optional[str] = None
    business_size: Optional[str] = None
    has_refrigeration: bool = False
    initial_budget_bdt: Optional[float] = None
    business_start_date: Optional[str] = None
    role: str
    is_primary: bool


class BranchesListResponse(BaseModel):
    success: bool
    branches: List[BranchSummary]


class BranchCreateResponse(BaseModel):
    success: bool
    outlet_id: str
    outlet_name: str


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1)
    password: str = Field(..., min_length=1)


class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=3)
    password: str = Field(..., min_length=4)
    shopkeeper_type: str = Field(default="existing")
    fullName: Optional[str] = None
    shopName: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    country: Optional[str] = "Bangladesh"
    district: Optional[str] = "Dhaka"
    city: Optional[str] = "Dhaka"
    zone_id: Optional[str] = None
    area: Optional[str] = None
    area_type: Optional[str] = None
    business_size: Optional[str] = None
    has_refrigeration: bool = False
    initial_budget_bdt: Optional[float] = None
    business_start_date: Optional[str] = None
    branches: Optional[List[BranchInput]] = None


class UserProfileResponse(BaseModel):
    id: str
    username: str
    fullName: str
    shopName: str
    role: str
    phone: str
    address: str
    district: Optional[str] = None
    area: Optional[str] = None
    shopkeeper_type: str = "existing"
    onboarding_status: str = "completed"
    onboarding_completed: bool = True
    createdAt: str
    branches: Optional[List[BranchSummary]] = None


class AuthResult(BaseModel):
    success: bool
    user: Optional[UserProfileResponse] = None
    access_token: Optional[str] = None
    token_type: Optional[str] = "bearer"
    error: Optional[str] = None


# ─── Helper Functions ─────────────────────────────────────────────────────────

def _seed_demo_outlet_inventory_if_empty(db: Session, demo_outlet_id: str, tag: str) -> None:
    """
    Populate an isolated demo outlet with starter products, batches, sales, and wastage
    cloned from reference outlet OUT001 and date-shifted so sales end yesterday (`date.today() - 1d`).
    Preserves strict multi-branch isolation (demo accounts still own only OUT-DEMO-*).
    """
    target_end_date = date.today() - timedelta(days=1)

    has_products = db.execute(
        select(OutletProduct.outlet_product_id)
        .where(OutletProduct.outlet_id == demo_outlet_id)
        .limit(1)
    ).scalar_one_or_none()
    if has_products:
        # If previously seeded with frozen 2026-11-15 demo records, align dates forward once
        max_demo_sale = db.execute(
            select(func.max(Sale.sale_date)).where(Sale.outlet_id == demo_outlet_id)
        ).scalar()
        if max_demo_sale and max_demo_sale <= date(2026, 11, 15):
            shift = target_end_date - date(2026, 11, 15)
            if shift.days > 0:
                for b in db.execute(select(InventoryBatch).where(InventoryBatch.outlet_id == demo_outlet_id)).scalars().all():
                    b.batch_received_date = b.batch_received_date + shift
                    if b.manufacturing_date:
                        b.manufacturing_date = b.manufacturing_date + shift
                    b.expiry_date = b.expiry_date + shift
                for s in db.execute(select(Sale).where(Sale.outlet_id == demo_outlet_id)).scalars().all():
                    s.sale_date = s.sale_date + shift
                for w in db.execute(select(WastageRecord).where(WastageRecord.outlet_id == demo_outlet_id)).scalars().all():
                    w.wastage_date = w.wastage_date + shift
                db.flush()
        return

    ref_outlet = db.execute(select(Outlet).where(Outlet.outlet_id == "OUT001")).scalar_one_or_none()
    if not ref_outlet:
        return

    prefix = f"DEMO-{tag}-"
    shift = target_end_date - date(2026, 11, 15)

    ref_ops = db.execute(select(OutletProduct).where(OutletProduct.outlet_id == "OUT001")).scalars().all()
    for op in ref_ops:
        db.add(OutletProduct(
            outlet_product_id=f"{prefix}{op.outlet_product_id}"[:32],
            outlet_id=demo_outlet_id,
            product_id=op.product_id,
            selling_price_poisha=op.selling_price_poisha,
            purchase_cost_poisha=op.purchase_cost_poisha,
            minimum_stock_level=op.minimum_stock_level,
            maximum_stock_level=op.maximum_stock_level,
            reorder_point=op.reorder_point,
            average_daily_demand=op.average_daily_demand,
            preferred_supplier_id=op.preferred_supplier_id,
            is_active=op.is_active,
        ))

    batch_id_map: Dict[str, str] = {}
    ref_batches = db.execute(select(InventoryBatch).where(InventoryBatch.outlet_id == "OUT001")).scalars().all()
    for b in ref_batches:
        new_bid = f"{prefix}{b.batch_id}"[:32]
        batch_id_map[b.batch_id] = new_bid
        db.add(InventoryBatch(
            batch_id=new_bid,
            outlet_id=demo_outlet_id,
            product_id=b.product_id,
            supplier_id=b.supplier_id,
            batch_received_date=b.batch_received_date + shift,
            manufacturing_date=(b.manufacturing_date + shift) if b.manufacturing_date else None,
            expiry_date=b.expiry_date + shift,
            initial_quantity=b.initial_quantity,
            remaining_quantity=b.remaining_quantity,
            purchase_cost_per_unit_poisha=b.purchase_cost_per_unit_poisha,
            selling_price_per_unit_poisha=b.selling_price_per_unit_poisha,
            storage_condition=b.storage_condition,
            batch_status=b.batch_status,
        ))
    db.flush()

    ref_sales = db.execute(select(Sale).where(Sale.outlet_id == "OUT001")).scalars().all()
    for s in ref_sales:
        db.add(Sale(
            sale_id=f"{prefix}{s.sale_id}"[:32],
            transaction_id=f"{prefix}{s.transaction_id}"[:32],
            outlet_id=demo_outlet_id,
            product_id=s.product_id,
            batch_id=batch_id_map.get(s.batch_id) if s.batch_id else None,
            sale_date=s.sale_date + shift,
            sale_time=s.sale_time,
            quantity_sold=s.quantity_sold,
            unit_selling_price_poisha=s.unit_selling_price_poisha,
            unit_cost_price_poisha=s.unit_cost_price_poisha,
            discount_percentage=s.discount_percentage,
            total_sales_poisha=s.total_sales_poisha,
            payment_method=s.payment_method,
            customer_segment=s.customer_segment,
        ))

    ref_wastage = db.execute(select(WastageRecord).where(WastageRecord.outlet_id == "OUT001")).scalars().all()
    for w in ref_wastage:
        db.add(WastageRecord(
            wastage_id=f"{prefix}{w.wastage_id}"[:32],
            outlet_id=demo_outlet_id,
            product_id=w.product_id,
            batch_id=batch_id_map.get(w.batch_id) if w.batch_id else None,
            wastage_date=w.wastage_date + shift,
            wasted_quantity=w.wasted_quantity,
            wastage_reason=w.wastage_reason,
            unit_cost_poisha=w.unit_cost_poisha,
            total_wastage_value_poisha=w.total_wastage_value_poisha,
        ))
    db.flush()


def _seed_demo_outlet_ledger_if_empty(
    db: Session, demo_outlet_id: str, demo_user_id: str, tag: str
) -> None:
    """
    Populate isolated demo financial ledger (customer credits, supplier payables,
    and operating expenses) exclusively for OUT-DEMO-OWNER / OUT-DEMO-ADMIN.
    Never seeds ordinary user accounts or OUT001-OUT200 benchmark outlets.
    """
    if not demo_outlet_id.startswith("OUT-DEMO-"):
        return

    now_iso = datetime.now(timezone.utc).isoformat()
    today_d = date.today()

    has_credits = db.execute(
        select(CustomerCredit.credit_id)
        .where(CustomerCredit.outlet_id == demo_outlet_id)
        .limit(1)
    ).scalar_one_or_none()
    if not has_credits:
        demo_credits = [
            CustomerCredit(
                credit_id=f"DEMO-{tag}-CRD-01",
                outlet_id=demo_outlet_id,
                user_id=demo_user_id,
                idempotency_key=f"demo-seed-{tag}-crd-01",
                customer_name="করিম সাহেব",
                customer_phone="01712-345678",
                original_amount_poisha=425000,
                paid_amount_poisha=0,
                remaining_amount_poisha=425000,
                description="মাসিক চাল, সয়াবিন তেল ও ডাল বাকি",
                due_date=today_d + timedelta(days=5),
                is_paid=False,
                is_opening_balance=False,
                sms_count=1,
                last_sms_sent_at=now_iso,
                version=1,
                created_at=(datetime.now(timezone.utc) - timedelta(days=7)).isoformat(),
                updated_at=now_iso,
            ),
            CustomerCredit(
                credit_id=f"DEMO-{tag}-CRD-02",
                outlet_id=demo_outlet_id,
                user_id=demo_user_id,
                idempotency_key=f"demo-seed-{tag}-crd-02",
                customer_name="রহিমা খাতুন",
                customer_phone="01612-987654",
                original_amount_poisha=185000,
                paid_amount_poisha=50000,
                remaining_amount_poisha=135000,
                description="চিনি, আটা ও মসলা বাকি",
                due_date=today_d - timedelta(days=2),
                is_paid=False,
                is_opening_balance=False,
                sms_count=0,
                version=1,
                created_at=(datetime.now(timezone.utc) - timedelta(days=12)).isoformat(),
                updated_at=now_iso,
            ),
            CustomerCredit(
                credit_id=f"DEMO-{tag}-CRD-03",
                outlet_id=demo_outlet_id,
                user_id=demo_user_id,
                idempotency_key=f"demo-seed-{tag}-crd-03",
                customer_name="তানভীর হোসেন",
                customer_phone="01845-234567",
                original_amount_poisha=95000,
                paid_amount_poisha=95000,
                remaining_amount_poisha=0,
                description="বিস্কুট ও চা বাকি",
                due_date=today_d - timedelta(days=5),
                is_paid=True,
                is_opening_balance=False,
                sms_count=0,
                version=2,
                created_at=(datetime.now(timezone.utc) - timedelta(days=20)).isoformat(),
                updated_at=now_iso,
                paid_at=(datetime.now(timezone.utc) - timedelta(days=4)).isoformat(),
            ),
        ]
        db.add_all(demo_credits)

    has_dues = db.execute(
        select(SupplierDue.due_id)
        .where(SupplierDue.outlet_id == demo_outlet_id)
        .limit(1)
    ).scalar_one_or_none()
    if not has_dues:
        demo_dues = [
            SupplierDue(
                due_id=f"DEMO-{tag}-DUE-01",
                outlet_id=demo_outlet_id,
                user_id=demo_user_id,
                idempotency_key=f"demo-seed-{tag}-due-01",
                supplier_name="তারেক মাহমুদ (এরিয়া ম্যানেজার)",
                company_name="মেঘনা গ্রুপ (ফ্রেশ ডিস্ট্রিবিউশন)",
                supplier_phone="01711-234567",
                amount_poisha=1850000,
                paid_amount_poisha=1000000,
                remaining_amount_poisha=850000,
                due_date=today_d + timedelta(days=5),
                status="partial",
                is_opening_balance=False,
                note="সয়াবিন তেল ও ময়দা চালানের বকেয়া",
                version=1,
                created_at=(datetime.now(timezone.utc) - timedelta(days=10)).isoformat(),
                updated_at=now_iso,
            ),
            SupplierDue(
                due_id=f"DEMO-{tag}-DUE-02",
                outlet_id=demo_outlet_id,
                user_id=demo_user_id,
                idempotency_key=f"demo-seed-{tag}-due-02",
                supplier_name="সোহেল রানা",
                company_name="সিটি গ্রুপ (তীর ডিলার)",
                supplier_phone="01912-345678",
                amount_poisha=950000,
                paid_amount_poisha=0,
                remaining_amount_poisha=950000,
                due_date=today_d + timedelta(days=3),
                status="unpaid",
                is_opening_balance=False,
                note="চিনি ও ডাল সরবরাহের পাওনা",
                version=1,
                created_at=(datetime.now(timezone.utc) - timedelta(days=6)).isoformat(),
                updated_at=now_iso,
            ),
        ]
        db.add_all(demo_dues)

    has_expenses = db.execute(
        select(ShopExpense.expense_id)
        .where(ShopExpense.outlet_id == demo_outlet_id)
        .limit(1)
    ).scalar_one_or_none()
    if not has_expenses:
        demo_expenses = [
            ShopExpense(
                expense_id=f"DEMO-{tag}-EXP-01",
                outlet_id=demo_outlet_id,
                user_id=demo_user_id,
                idempotency_key=f"demo-seed-{tag}-exp-01",
                category="rent",
                title="দোকান ভাড়া (চলতি মাস)",
                amount_poisha=800000,
                expense_date=today_d - timedelta(days=15),
                is_opening_balance=False,
                note="মার্কেট মালিক সমিতিকে পরিশোধ",
                version=1,
                created_at=(datetime.now(timezone.utc) - timedelta(days=15)).isoformat(),
                updated_at=now_iso,
            ),
            ShopExpense(
                expense_id=f"DEMO-{tag}-EXP-02",
                outlet_id=demo_outlet_id,
                user_id=demo_user_id,
                idempotency_key=f"demo-seed-{tag}-exp-02",
                category="utility",
                title="বিদ্যুৎ বিল ও ডেসকো চার্জ",
                amount_poisha=145000,
                expense_date=today_d - timedelta(days=5),
                is_opening_balance=False,
                note="দোকান বিদ্যুৎ বিল",
                version=1,
                created_at=(datetime.now(timezone.utc) - timedelta(days=5)).isoformat(),
                updated_at=now_iso,
            ),
            ShopExpense(
                expense_id=f"DEMO-{tag}-EXP-03",
                outlet_id=demo_outlet_id,
                user_id=demo_user_id,
                idempotency_key=f"demo-seed-{tag}-exp-03",
                category="transport",
                title="মোকাম থেকে ভ্যান ও কুলি খরচ",
                amount_poisha=60000,
                expense_date=today_d - timedelta(days=2),
                is_opening_balance=False,
                note="চাল ও তেলের বস্তা আনয়ন",
                version=1,
                created_at=(datetime.now(timezone.utc) - timedelta(days=2)).isoformat(),
                updated_at=now_iso,
            ),
        ]
        db.add_all(demo_expenses)
    db.flush()


def seed_default_users_if_needed(db: Session):
    """
    Ensure default demo accounts exist on every new deployment.
    Does NOT grant access to arbitrary dataset outlets; demo accounts
    are strictly mapped to their own demo stores or isolated accounts.
    """
    demo_accounts = [
        ("admin", "password123", "Shop Owner", "হালখাতা জেনারেল স্টোর", "ADM"),
        ("owner", "password123", "Shop Owner", "হালখাতা জেনারেল স্টোর", "OWN"),
    ]
    for username, pwd, role, shop, tag in demo_accounts:
        existing = db.execute(select(User).where(User.username == username)).scalar_one_or_none()
        demo_outlet_id = f"OUT-DEMO-{username.upper()}"
        if not existing:
            new_user = User(
                id=f"user-{username}",
                username=username,
                password_hash=hash_password(pwd),
                full_name=role,
                shop_name=shop,
                role=role,
                phone="",
                address="",
                created_at=datetime.now(timezone.utc).isoformat(),
            )
            db.add(new_user)
            db.flush()

            # Create an isolated demo outlet for the account if needed
            demo_outlet = db.execute(select(Outlet).where(Outlet.outlet_id == demo_outlet_id)).scalar_one_or_none()
            if not demo_outlet:
                demo_outlet = Outlet(
                    outlet_id=demo_outlet_id,
                    outlet_name=shop,
                    outlet_type="Grocery",
                    division="Dhaka",
                    district="Dhaka",
                    city="Dhaka",
                    neighbourhood="Dhanmondi",
                    area_type="mixed",
                )
                db.add(demo_outlet)
                db.flush()

            # Associate demo account ONLY with demo outlet
            link_exists = db.execute(
                select(UserOutlet).where(
                    UserOutlet.user_id == new_user.id,
                    UserOutlet.outlet_id == demo_outlet_id,
                )
            ).scalar_one_or_none()
            if not link_exists:
                db.add(UserOutlet(
                    user_id=new_user.id,
                    outlet_id=demo_outlet_id,
                    role="owner",
                    is_primary=True,
                    created_at=datetime.now(timezone.utc).isoformat(),
                ))

        demo_user_row = existing or db.execute(select(User).where(User.username == username)).scalar_one()
        _seed_demo_outlet_inventory_if_empty(db, demo_outlet_id, tag)
        _seed_demo_outlet_ledger_if_empty(db, demo_outlet_id, demo_user_row.id, tag)
    db.commit()


def get_user_branch_summaries(user_id: str, db: Session) -> List[BranchSummary]:
    """Fetch authorized branch summaries for a given user."""
    stmt = (
        select(UserOutlet, Outlet)
        .join(Outlet, UserOutlet.outlet_id == Outlet.outlet_id)
        .where(UserOutlet.user_id == user_id)
        .order_by(UserOutlet.is_primary.desc(), UserOutlet.id.asc())
    )
    rows = db.execute(stmt).all()
    return [
        BranchSummary(
            outlet_id=o.outlet_id,
            outlet_name=o.outlet_name,
            outlet_type=o.outlet_type,
            country=o.country or "Bangladesh",
            district=o.district,
            city=o.city,
            zone_id=o.zone_id,
            zone_name=o.zone_name,
            neighbourhood=o.neighbourhood,
            area=o.neighbourhood or o.area_type,
            area_type=o.area_type,
            business_size=o.business_size,
            has_refrigeration=bool(o.has_refrigeration),
            initial_budget_bdt=(
                round(o.initial_budget_poisha / 100.0, 2)
                if o.initial_budget_poisha is not None
                else None
            ),
            business_start_date=(
                o.business_start_date.isoformat()
                if getattr(o, "business_start_date", None) is not None
                else None
            ),
            role=uo.role,
            is_primary=uo.is_primary,
        )
        for uo, o in rows
    ]


def _build_user_profile_response(user: User, db: Session) -> UserProfileResponse:
    branches = get_user_branch_summaries(user.id, db)
    return UserProfileResponse(
        id=user.id,
        username=user.username,
        fullName=user.full_name or user.username,
        shopName=user.shop_name or "হালখাতা স্টোর",
        role=user.role,
        phone=user.phone or "",
        address=user.address or "",
        district=user.district,
        area=user.area,
        shopkeeper_type=getattr(user, "shopkeeper_type", None) or "existing",
        onboarding_status=getattr(user, "onboarding_status", None) or "completed",
        onboarding_completed=bool(getattr(user, "onboarding_completed", True)),
        createdAt=user.created_at,
        branches=branches,
    )


# ─── Auth Endpoints ───────────────────────────────────────────────────────────

@router.get("/pilot-metadata")
def get_dhaka_pilot_metadata():
    """Return canonical Dhaka City Pilot zones, market area types, and business sizes."""
    return {
        "country": "Bangladesh",
        "city": "Dhaka",
        "zones": DHAKA_PILOT_ZONES,
        "area_types": BENCHMARK_AREA_TYPES,
        "business_sizes": VALID_BUSINESS_SIZES,
    }


@router.post("/register", response_model=AuthResult)
def register_user(req: RegisterRequest, db: Session = Depends(get_db)):
    """
    Registers a new user account with Argon2id password hashing, two-journey
    shopkeeper onboarding state, Dhaka pilot zone + market environment metadata,
    multi-branch ownership links, and a 24h JWT access token.
    """
    clean_username = req.username.strip().lower()
    clean_password = req.password.strip()

    if len(clean_username) < 3:
        return AuthResult(success=False, error="Username must be at least 3 characters long.")
    if len(clean_password) < 4:
        return AuthResult(success=False, error="Password must be at least 4 characters long.")

    clean_shopkeeper_type = (req.shopkeeper_type or "existing").strip().lower()
    if clean_shopkeeper_type not in VALID_SHOPKEEPER_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid shopkeeper_type '{req.shopkeeper_type}'. Must be 'existing' or 'new'.",
        )

    if clean_shopkeeper_type == "new":
        if req.initial_budget_bdt is not None and req.initial_budget_bdt <= 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Initial budget (initial_budget_bdt) must be greater than 0 BDT for a new shopkeeper.",
            )
        budget_poisha = (
            int(round(float(req.initial_budget_bdt) * 100))
            if req.initial_budget_bdt is not None
            else None
        )
        onboarding_status = "pending_starter_kit"
    else:
        # Existing shopkeepers are never required to supply a startup budget
        budget_poisha = None
        onboarding_status = "pending_existing_stock"

    try:
        top_zone_id, top_zone_name = resolve_dhaka_zone(req.zone_id)
        top_neighbourhood = validate_zone_neighbourhood(top_zone_id, req.area)
        top_area_type = (
            normalize_area_type(req.area_type)
            if req.area_type is not None
            else "mixed"
        )
        top_business_size = normalize_business_size(req.business_size)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        )

    # Check for duplicate username
    existing = db.execute(select(User).where(User.username == clean_username)).scalar_one_or_none()
    if existing:
        return AuthResult(success=False, error="Username already taken. Please choose another username.")

    user_id = f"user-{uuid.uuid4().hex[:12]}"
    now_iso = datetime.now(timezone.utc).isoformat()

    # Hash with Argon2id
    argon2_hash = hash_password(clean_password)

    new_user = User(
        id=user_id,
        username=clean_username,
        password_hash=argon2_hash,
        full_name=req.fullName or clean_username,
        shop_name=req.shopName or "হালখাতা স্টোর",
        role="Shop Owner",
        phone=req.phone or "",
        address=req.address or "",
        district=req.district or "Dhaka",
        area=req.area or "",
        shopkeeper_type=clean_shopkeeper_type,
        onboarding_status=onboarding_status,
        onboarding_completed=False,
        created_at=now_iso,
    )
    db.add(new_user)
    db.flush()

    # Process and link multiple branches
    created_branches: List[BranchInput] = []
    if req.branches and len(req.branches) > 0:
        created_branches = req.branches
    else:
        created_branches = [BranchInput(
            name=req.shopName or "হালখাতা স্টোর",
            country=req.country or "Bangladesh",
            district=req.district or "Dhaka",
            city=req.city or "Dhaka",
            zone_id=top_zone_id,
            area=req.area,
            area_type=top_area_type,
            business_size=top_business_size,
            has_refrigeration=req.has_refrigeration,
            outlet_type="Grocery shop",
        )]

    for idx, b in enumerate(created_branches):
        outlet_id = b.id if (b.id and b.id.startswith("OUT")) else f"OUT-{uuid.uuid4().hex[:8].upper()}"

        try:
            b_zone_id, b_zone_name = resolve_dhaka_zone(b.zone_id if b.zone_id is not None else top_zone_id)
            b_neighbourhood = validate_zone_neighbourhood(
                b_zone_id,
                b.area if b.area is not None else (top_neighbourhood if top_neighbourhood is not None else req.area),
            )
            b_area_type = (
                normalize_area_type(b.area_type)
                if b.area_type is not None
                else top_area_type
            )
            b_business_size = (
                normalize_business_size(b.business_size)
                if b.business_size is not None
                else top_business_size
            )
        except ValueError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            )

        # Ensure Outlet record exists in DB
        existing_outlet = db.execute(select(Outlet).where(Outlet.outlet_id == outlet_id)).scalar_one_or_none()
        if not existing_outlet:
            parsed_start_date = None
            raw_bsd = b.business_start_date if b.business_start_date is not None else req.business_start_date
            if raw_bsd and str(raw_bsd).strip():
                try:
                    parsed_start_date = date.fromisoformat(str(raw_bsd).strip())
                except ValueError as exc:
                    db.rollback()
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=f"Invalid business_start_date '{raw_bsd}'. Expected YYYY-MM-DD.",
                    ) from exc
            new_outlet = Outlet(
                outlet_id=outlet_id,
                outlet_name=b.name,
                outlet_type=b.outlet_type or "Grocery shop",
                business_size=b_business_size,
                country=(b.country or req.country or "Bangladesh").strip(),
                division="Dhaka" if (b_zone_id or (b.district or req.district or "").lower() == "dhaka") else None,
                district=b.district or req.district or "Dhaka",
                city=b.city or req.city or "Dhaka",
                zone_id=b_zone_id,
                zone_name=b_zone_name,
                neighbourhood=(b_neighbourhood or b.area or req.area or "Dhanmondi").strip(),
                area_type=b_area_type,
                has_refrigeration=bool(b.has_refrigeration or req.has_refrigeration),
                initial_budget_poisha=budget_poisha if idx == 0 else None,
                business_start_date=parsed_start_date,
            )
            db.add(new_outlet)
            db.flush()

        # Link in user_outlets
        db.add(UserOutlet(
            user_id=new_user.id,
            outlet_id=outlet_id,
            role="owner",
            is_primary=(idx == 0),
            created_at=now_iso,
        ))

    db.commit()
    db.refresh(new_user)

    # Issue JWT access token
    token = create_access_token({
        "sub": new_user.id,
        "username": new_user.username,
        "role": new_user.role,
    })

    return AuthResult(
        success=True,
        access_token=token,
        token_type="bearer",
        user=_build_user_profile_response(new_user, db),
    )


@router.post("/login", response_model=AuthResult)
def login_user(req: LoginRequest, db: Session = Depends(get_db)):
    """
    Logs in an existing user from any device, validates credentials,
    automatically upgrades legacy SHA-256 hashes to Argon2id, and issues a 24h JWT.
    """
    clean_username = req.username.strip().lower()
    clean_password = req.password.strip()

    # Ensure bootstrap accounts exist
    seed_default_users_if_needed(db)

    user = db.execute(select(User).where(User.username == clean_username)).scalar_one_or_none()
    if not user:
        return AuthResult(success=False, error="Invalid username or password. Please try again.")

    # Verify password with backward compatibility
    is_valid, needs_rehash = verify_and_check_rehash(clean_password, user.password_hash)
    if not is_valid:
        return AuthResult(success=False, error="Invalid username or password. Please try again.")

    # Automatic upgrade from legacy SHA-256 to Argon2id
    if needs_rehash:
        try:
            user.password_hash = hash_password(clean_password)
            db.commit()
            logger.info(f"Upgraded password hash to Argon2id for user '{user.username}'")
        except Exception as e:
            logger.warning(f"Could not upgrade password hash for '{user.username}': {e}")
            db.rollback()

    # Issue JWT access token
    token = create_access_token({
        "sub": user.id,
        "username": user.username,
        "role": user.role,
    })

    return AuthResult(
        success=True,
        access_token=token,
        token_type="bearer",
        user=_build_user_profile_response(user, db),
    )


# ─── Protected Multi-Branch & Onboarding Endpoints ────────────────────────────

@router.get("/me", response_model=UserProfileResponse)
def get_current_user_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve authenticated user's profile and authorized branches."""
    return _build_user_profile_response(current_user, db)


@router.post("/onboarding/complete", response_model=UserProfileResponse)
def complete_user_onboarding(
    outlet_id: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Mark the authenticated user's onboarding state as completed.
    If outlet_id is supplied, strictly verifies ownership (returns 403 for other users' outlets).
    """
    if outlet_id:
        verify_outlet_access(outlet_id, current_user, db)
    current_user.onboarding_status = "completed"
    current_user.onboarding_completed = True
    db.commit()
    db.refresh(current_user)
    return _build_user_profile_response(current_user, db)


@router.get("/branches", response_model=BranchesListResponse)
def list_authorized_branches(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Retrieve all physical branches authorized for the authenticated user.
    Enforces multi-branch ownership boundary.
    """
    branches = get_user_branch_summaries(current_user.id, db)
    return BranchesListResponse(success=True, branches=branches)


@router.post("/branches", response_model=BranchCreateResponse)
def add_authorized_branch(
    req: BranchInput,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Register and associate a new physical store branch for the authenticated user.
    """
    outlet_id = req.id if (req.id and req.id.startswith("OUT")) else f"OUT-{uuid.uuid4().hex[:8].upper()}"

    # Create Outlet record if it doesn't already exist
    existing_outlet = db.execute(select(Outlet).where(Outlet.outlet_id == outlet_id)).scalar_one_or_none()
    if not existing_outlet:
        try:
            b_zone_id, b_zone_name = resolve_dhaka_zone(req.zone_id)
            b_neighbourhood = validate_zone_neighbourhood(b_zone_id, req.area)
            b_area_type = (
                normalize_area_type(req.area_type)
                if req.area_type is not None
                else "mixed"
            )
            b_business_size = normalize_business_size(req.business_size)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            )
        new_outlet = Outlet(
            outlet_id=outlet_id,
            outlet_name=req.name,
            outlet_type=req.outlet_type or "Grocery shop",
            business_size=b_business_size,
            country=(req.country or "Bangladesh").strip(),
            district=req.district or "Dhaka",
            city=req.city or "Dhaka",
            zone_id=b_zone_id,
            zone_name=b_zone_name,
            neighbourhood=b_neighbourhood or req.area or "Dhanmondi",
            area_type=b_area_type,
            has_refrigeration=bool(req.has_refrigeration),
        )
        db.add(new_outlet)
        db.flush()

    # Link in user_outlets
    existing_link = db.execute(
        select(UserOutlet).where(
            UserOutlet.user_id == current_user.id,
            UserOutlet.outlet_id == outlet_id,
        )
    ).scalar_one_or_none()

    if not existing_link:
        # Check if user already has a primary branch
        has_primary = db.execute(
            select(UserOutlet).where(
                UserOutlet.user_id == current_user.id,
                UserOutlet.is_primary == True,  # noqa: E712
            )
        ).scalar_one_or_none()

        db.add(UserOutlet(
            user_id=current_user.id,
            outlet_id=outlet_id,
            role="owner",
            is_primary=(has_primary is None),
            created_at=datetime.now(timezone.utc).isoformat(),
        ))
        db.commit()

    return BranchCreateResponse(
        success=True,
        outlet_id=outlet_id,
        outlet_name=req.name,
    )


@router.get("/verify-access/{outlet_id}")
def verify_branch_permission(
    outlet: Outlet = Depends(verify_outlet_access),
    current_user: User = Depends(get_current_user),
):
    """
    Security validation endpoint: returns 200 OK only if the user owns/manages the branch.
    Returns 401 if unauthenticated, 403 if unauthorized, 404 if outlet does not exist.
    """
    return {
        "success": True,
        "authorized": True,
        "user_id": current_user.id,
        "outlet_id": outlet.outlet_id,
        "outlet_name": outlet.outlet_name,
    }
