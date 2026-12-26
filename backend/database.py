"""
BazarBondhu AI — Centralized Database Configuration
===================================================

SQLAlchemy 2.0 database engine, connection event hooks, and session factory.
Configured for SQLite with strict foreign key enforcement and Write-Ahead Logging (WAL).
"""

import os
from pathlib import Path
from typing import Generator
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import sessionmaker, DeclarativeBase, Session

# Centralized DB path resolving to repo root
REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = REPO_ROOT / "bazarbondhu.db"

DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH}")

# Create engine with multi-threading compatibility for SQLite
engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
    echo=False,
)

# Enable SQLite foreign key enforcement and WAL mode on every new connection
if DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys = ON;")
        cursor.execute("PRAGMA journal_mode = WAL;")
        cursor.execute("PRAGMA synchronous = NORMAL;")
        cursor.execute("PRAGMA busy_timeout = 10000;")
        cursor.close()

# Session factory
SessionLocal = sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    """Base declarative class for all SQLAlchemy 2.0 domain models."""
    pass


def ensure_phase3_schema_columns(target_engine=engine) -> None:
    """
    Safely apply additive, non-destructive column migrations for Phase 3 Step 1
    on existing SQLite databases without touching or deleting existing rows.
    """
    insp = inspect(target_engine)
    existing_tables = set(insp.get_table_names())

    migrations = {
        "users": [
            ("shopkeeper_type", "VARCHAR(32) NOT NULL DEFAULT 'existing'"),
            ("onboarding_status", "VARCHAR(32) NOT NULL DEFAULT 'completed'"),
            ("onboarding_completed", "BOOLEAN NOT NULL DEFAULT 1"),
        ],
        "outlets": [
            ("country", "VARCHAR(64) NOT NULL DEFAULT 'Bangladesh'"),
            ("zone_id", "VARCHAR(16)"),
            ("zone_name", "VARCHAR(64)"),
            ("initial_budget_poisha", "INTEGER"),
            ("business_start_date", "DATE"),
        ],
    }

    with target_engine.begin() as conn:
        for table_name, cols in migrations.items():
            if table_name not in existing_tables:
                continue
            existing_cols = {c["name"] for c in insp.get_columns(table_name)}
            for col_name, col_ddl in cols:
                if col_name not in existing_cols:
                    conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_ddl}"))
        if "outlets" in existing_tables:
            conn.execute(text("CREATE INDEX IF NOT EXISTS ix_outlets_zone_id ON outlets (zone_id)"))

        # Phase 3 Step 2.2B additive idempotency table for starter-assortment application
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS starter_assortment_applications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                outlet_id VARCHAR(32) NOT NULL REFERENCES outlets(outlet_id) ON DELETE CASCADE,
                user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                idempotency_key VARCHAR(64) NOT NULL,
                request_hash VARCHAR(64) NOT NULL,
                snapshot_id VARCHAR(64) NOT NULL,
                status VARCHAR(32) NOT NULL,
                response_json TEXT,
                created_at VARCHAR(32) NOT NULL,
                completed_at VARCHAR(32),
                UNIQUE (outlet_id, idempotency_key),
                UNIQUE (outlet_id, snapshot_id)
            )
        """))
        conn.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_starter_app_outlet_id ON starter_assortment_applications (outlet_id)"
        ))
        conn.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_starter_app_user_id ON starter_assortment_applications (user_id)"
        ))

        # Hybrid Financial Ledger additive tables (non-destructive)
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS customer_credits (
                credit_id VARCHAR(48) PRIMARY KEY,
                outlet_id VARCHAR(32) NOT NULL REFERENCES outlets(outlet_id) ON DELETE CASCADE,
                user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                idempotency_key VARCHAR(64) NOT NULL,
                customer_name VARCHAR(128) NOT NULL,
                customer_phone VARCHAR(32),
                original_amount_poisha INTEGER NOT NULL,
                paid_amount_poisha INTEGER NOT NULL DEFAULT 0,
                remaining_amount_poisha INTEGER NOT NULL,
                description VARCHAR(256),
                due_date DATE,
                is_paid BOOLEAN NOT NULL DEFAULT 0,
                is_opening_balance BOOLEAN NOT NULL DEFAULT 0,
                opening_balance_date DATE,
                last_sms_sent_at VARCHAR(32),
                sms_count INTEGER NOT NULL DEFAULT 0,
                version INTEGER NOT NULL DEFAULT 1,
                created_at VARCHAR(32) NOT NULL,
                updated_at VARCHAR(32) NOT NULL,
                paid_at VARCHAR(32),
                UNIQUE (outlet_id, idempotency_key)
            )
        """))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_customer_credits_outlet_id ON customer_credits (outlet_id)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_customer_credits_user_id ON customer_credits (user_id)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_customer_credit_outlet_paid ON customer_credits (outlet_id, is_paid)"))

        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS supplier_dues (
                due_id VARCHAR(48) PRIMARY KEY,
                outlet_id VARCHAR(32) NOT NULL REFERENCES outlets(outlet_id) ON DELETE CASCADE,
                user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                idempotency_key VARCHAR(64) NOT NULL,
                supplier_name VARCHAR(128) NOT NULL,
                company_name VARCHAR(128) NOT NULL,
                supplier_phone VARCHAR(32),
                amount_poisha INTEGER NOT NULL,
                paid_amount_poisha INTEGER NOT NULL DEFAULT 0,
                remaining_amount_poisha INTEGER NOT NULL,
                due_date DATE,
                status VARCHAR(16) NOT NULL DEFAULT 'unpaid',
                is_opening_balance BOOLEAN NOT NULL DEFAULT 0,
                opening_balance_date DATE,
                note VARCHAR(256),
                version INTEGER NOT NULL DEFAULT 1,
                created_at VARCHAR(32) NOT NULL,
                updated_at VARCHAR(32) NOT NULL,
                UNIQUE (outlet_id, idempotency_key)
            )
        """))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_supplier_dues_outlet_id ON supplier_dues (outlet_id)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_supplier_dues_user_id ON supplier_dues (user_id)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_supplier_due_outlet_status ON supplier_dues (outlet_id, status)"))

        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS shop_expenses (
                expense_id VARCHAR(48) PRIMARY KEY,
                outlet_id VARCHAR(32) NOT NULL REFERENCES outlets(outlet_id) ON DELETE CASCADE,
                user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                idempotency_key VARCHAR(64) NOT NULL,
                category VARCHAR(32) NOT NULL,
                title VARCHAR(160) NOT NULL,
                amount_poisha INTEGER NOT NULL,
                expense_date DATE NOT NULL,
                is_opening_balance BOOLEAN NOT NULL DEFAULT 0,
                note VARCHAR(256),
                version INTEGER NOT NULL DEFAULT 1,
                created_at VARCHAR(32) NOT NULL,
                updated_at VARCHAR(32) NOT NULL,
                UNIQUE (outlet_id, idempotency_key)
            )
        """))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_shop_expenses_outlet_id ON shop_expenses (outlet_id)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_shop_expenses_user_id ON shop_expenses (user_id)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_shop_expense_outlet_date ON shop_expenses (outlet_id, expense_date)"))

        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS ledger_transactions (
                tx_id VARCHAR(48) PRIMARY KEY,
                outlet_id VARCHAR(32) NOT NULL REFERENCES outlets(outlet_id) ON DELETE CASCADE,
                user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                idempotency_key VARCHAR(64) NOT NULL,
                request_hash VARCHAR(64) NOT NULL,
                entity_type VARCHAR(32) NOT NULL,
                entity_id VARCHAR(48) NOT NULL,
                action VARCHAR(32) NOT NULL,
                amount_poisha INTEGER NOT NULL,
                is_opening_balance BOOLEAN NOT NULL DEFAULT 0,
                response_json TEXT,
                note VARCHAR(256),
                created_at VARCHAR(32) NOT NULL,
                UNIQUE (outlet_id, idempotency_key)
            )
        """))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_ledger_transactions_outlet_id ON ledger_transactions (outlet_id)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_ledger_transactions_user_id ON ledger_transactions (user_id)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_ledger_tx_outlet_entity ON ledger_transactions (outlet_id, entity_type, entity_id)"))


# Apply additive schema updates if the local persistent SQLite DB already exists
ensure_phase3_schema_columns(engine)


def get_db() -> Generator[Session, None, None]:
    """
    FastAPI / worker dependency that provides a transactional database session.
    Automatically commits on success or rolls back on exception.
    """
    db = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
