"""
Haalkhata — Hybrid Financial Ledger Pydantic Schemas
===================================================

Contracts for outlet-scoped, idempotent, conflict-aware financial records:
- Customer Credits / Receivables (বাকি খাতা)
- Supplier Payables (মহাজন / ডিস্ট্রিবিউটর দেনা)
- Shop Operating Expenses (দোকান খরচ)
- Opening Balances for Existing Shops (প্রারম্ভিক ব্যালেন্স ও স্টক)
- Hybrid Offline Outbox Batch Synchronization
"""

from decimal import Decimal
from typing import Any, Dict, List, Optional, Union
from pydantic import BaseModel, Field

MonetaryInput = Union[Decimal, int, float, str]


# ─── Customer Credits ─────────────────────────────────────────────────────────

class CustomerCreditItem(BaseModel):
    credit_id: str
    outlet_id: str
    customer_name: str
    customer_phone: Optional[str] = None
    original_amount_bdt: float
    paid_amount_bdt: float
    remaining_amount_bdt: float
    description: Optional[str] = None
    due_date: Optional[str] = None
    is_paid: bool
    is_opening_balance: bool = False
    opening_balance_date: Optional[str] = None
    last_sms_sent_at: Optional[str] = None
    sms_count: int = 0
    version: int = 1
    created_at: str
    updated_at: str
    paid_at: Optional[str] = None


class CustomerCreditCreateRequest(BaseModel):
    idempotency_key: str = Field(..., min_length=1, max_length=64)
    customer_name: str = Field(..., min_length=1, max_length=128)
    customer_phone: Optional[str] = Field(default=None, max_length=32)
    amount_bdt: MonetaryInput
    description: Optional[str] = Field(default=None, max_length=256)
    due_date: Optional[str] = Field(default=None, description="YYYY-MM-DD")
    is_opening_balance: bool = False
    opening_balance_date: Optional[str] = Field(default=None, description="YYYY-MM-DD")


class CustomerCreditPayRequest(BaseModel):
    idempotency_key: str = Field(..., min_length=1, max_length=64)
    amount_bdt: MonetaryInput
    expected_version: Optional[int] = Field(default=None, ge=1)
    note: Optional[str] = Field(default=None, max_length=256)


class CustomerCreditSmsRequest(BaseModel):
    customer_phone: Optional[str] = Field(default=None, max_length=32)


class CustomerCreditListResponse(BaseModel):
    success: bool = True
    outlet_id: str
    outlet_name: str
    total_outstanding_bdt: float
    opening_outstanding_bdt: float
    subsequent_outstanding_bdt: float
    unpaid_count: int
    total_count: int
    items: List[CustomerCreditItem]


class CustomerCreditMutationResponse(BaseModel):
    success: bool = True
    idempotent_replay: bool = False
    item: CustomerCreditItem


# ─── Supplier Dues ────────────────────────────────────────────────────────────

class SupplierDueItem(BaseModel):
    due_id: str
    outlet_id: str
    supplier_name: str
    company_name: str
    supplier_phone: Optional[str] = None
    amount_bdt: float
    paid_amount_bdt: float
    remaining_amount_bdt: float
    due_date: Optional[str] = None
    status: str
    is_opening_balance: bool = False
    opening_balance_date: Optional[str] = None
    note: Optional[str] = None
    version: int = 1
    created_at: str
    updated_at: str


class SupplierDueCreateRequest(BaseModel):
    idempotency_key: str = Field(..., min_length=1, max_length=64)
    supplier_name: str = Field(..., min_length=1, max_length=128)
    company_name: str = Field(..., min_length=1, max_length=128)
    supplier_phone: Optional[str] = Field(default=None, max_length=32)
    amount_bdt: MonetaryInput
    due_date: Optional[str] = Field(default=None, description="YYYY-MM-DD")
    is_opening_balance: bool = False
    opening_balance_date: Optional[str] = Field(default=None, description="YYYY-MM-DD")
    note: Optional[str] = Field(default=None, max_length=256)


class SupplierDuePayRequest(BaseModel):
    idempotency_key: str = Field(..., min_length=1, max_length=64)
    amount_bdt: MonetaryInput
    expected_version: Optional[int] = Field(default=None, ge=1)
    note: Optional[str] = Field(default=None, max_length=256)


class SupplierDueListResponse(BaseModel):
    success: bool = True
    outlet_id: str
    outlet_name: str
    total_payable_bdt: float
    opening_payable_bdt: float
    subsequent_payable_bdt: float
    unpaid_count: int
    total_count: int
    items: List[SupplierDueItem]


class SupplierDueMutationResponse(BaseModel):
    success: bool = True
    idempotent_replay: bool = False
    item: SupplierDueItem


# ─── Expenses ─────────────────────────────────────────────────────────────────

class ExpenseItem(BaseModel):
    expense_id: str
    outlet_id: str
    category: str
    title: str
    amount_bdt: float
    expense_date: str
    is_opening_balance: bool = False
    note: Optional[str] = None
    version: int = 1
    created_at: str
    updated_at: str


class ExpenseCreateRequest(BaseModel):
    idempotency_key: str = Field(..., min_length=1, max_length=64)
    category: str = Field(default="other", min_length=1, max_length=32)
    title: str = Field(..., min_length=1, max_length=160)
    amount_bdt: MonetaryInput
    expense_date: Optional[str] = Field(default=None, description="YYYY-MM-DD")
    is_opening_balance: bool = False
    note: Optional[str] = Field(default=None, max_length=256)


class ExpenseListResponse(BaseModel):
    success: bool = True
    outlet_id: str
    outlet_name: str
    total_expenses_bdt: float
    opening_expenses_bdt: float
    subsequent_expenses_bdt: float
    total_count: int
    items: List[ExpenseItem]


class ExpenseMutationResponse(BaseModel):
    success: bool = True
    idempotent_replay: bool = False
    item: ExpenseItem


# ─── Opening Balances (Scenario 2: Existing Shop Onboarding) ──────────────────

class OpeningStockLine(BaseModel):
    product_name: str = Field(..., min_length=1, max_length=128)
    product_name_bn: Optional[str] = Field(default=None, max_length=128)
    category: str = Field(default="grain", min_length=1, max_length=64)
    unit: str = Field(default="kg", min_length=1, max_length=32)
    quantity: int = Field(..., gt=0)
    purchase_cost_bdt: MonetaryInput
    selling_price_bdt: MonetaryInput
    expiry_date: str = Field(..., description="YYYY-MM-DD")
    reorder_point: int = Field(default=5, ge=0)


class OpeningCreditLine(BaseModel):
    customer_name: str = Field(..., min_length=1, max_length=128)
    customer_phone: Optional[str] = Field(default=None, max_length=32)
    amount_bdt: MonetaryInput
    description: Optional[str] = Field(default=None, max_length=256)
    due_date: Optional[str] = Field(default=None, description="YYYY-MM-DD")


class OpeningSupplierDueLine(BaseModel):
    supplier_name: str = Field(..., min_length=1, max_length=128)
    company_name: str = Field(..., min_length=1, max_length=128)
    supplier_phone: Optional[str] = Field(default=None, max_length=32)
    amount_bdt: MonetaryInput
    due_date: Optional[str] = Field(default=None, description="YYYY-MM-DD")
    note: Optional[str] = Field(default=None, max_length=256)


class OpeningBalancesRequest(BaseModel):
    idempotency_key: str = Field(..., min_length=1, max_length=64)
    business_start_date: Optional[str] = Field(default=None, description="YYYY-MM-DD")
    opening_stocks: List[OpeningStockLine] = Field(default_factory=list)
    opening_customer_credits: List[OpeningCreditLine] = Field(default_factory=list)
    opening_supplier_dues: List[OpeningSupplierDueLine] = Field(default_factory=list)


class OpeningBalancesResponse(BaseModel):
    success: bool = True
    idempotent_replay: bool = False
    outlet_id: str
    business_start_date: str
    created_products_count: int
    created_batches_count: int
    created_credits_count: int
    created_supplier_dues_count: int
    opening_customer_dues_bdt: float
    opening_supplier_dues_bdt: float
    onboarding_completed: bool
    onboarding_status: str


# ─── Unified Ledger Summary & Batch Outbox Sync ──────────────────────────────

class DebtorSummary(BaseModel):
    customer_name: str
    outstanding_bdt: float
    is_opening_balance: bool = False


class LedgerSummaryResponse(BaseModel):
    success: bool = True
    outlet_id: str
    outlet_name: str
    business_start_date: Optional[str] = None
    customer_dues_total_bdt: float
    customer_dues_opening_bdt: float
    customer_dues_subsequent_bdt: float
    unpaid_customer_credits_count: int
    highest_debtor: Optional[DebtorSummary] = None
    supplier_dues_total_bdt: float
    supplier_dues_opening_bdt: float
    supplier_dues_subsequent_bdt: float
    unpaid_supplier_dues_count: int
    expenses_total_bdt: float
    expenses_opening_bdt: float
    expenses_subsequent_bdt: float
    server_timestamp: str


class LedgerSyncOperation(BaseModel):
    operation_id: str = Field(..., min_length=1, max_length=64)
    entity_type: str = Field(
        ...,
        description="'customer_credit' | 'supplier_due' | 'expense'",
    )
    action: str = Field(
        ...,
        description="'create' | 'pay'",
    )
    idempotency_key: str = Field(..., min_length=1, max_length=64)
    target_id: Optional[str] = Field(default=None, max_length=48)
    expected_version: Optional[int] = Field(default=None, ge=1)
    payload: Dict[str, Any] = Field(default_factory=dict)


class LedgerSyncRequest(BaseModel):
    operations: List[LedgerSyncOperation] = Field(..., min_length=1, max_length=100)


class LedgerSyncItemResult(BaseModel):
    operation_id: str
    entity_type: str
    action: str
    idempotency_key: str
    status: str = Field(description="'SYNCED' | 'CONFLICT' | 'FAILED'")
    idempotent_replay: bool = False
    entity_id: Optional[str] = None
    error: Optional[str] = None
    server_record: Optional[Dict[str, Any]] = None


class LedgerSyncResponse(BaseModel):
    success: bool = True
    outlet_id: str
    synced_count: int
    conflict_count: int
    failed_count: int
    results: List[LedgerSyncItemResult]
    summary: LedgerSummaryResponse
