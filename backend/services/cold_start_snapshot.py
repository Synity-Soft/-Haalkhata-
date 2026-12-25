"""
Haalkhata Phase 3 — Step 2.2B: HS256 Signed Cold-Start Recommendation Snapshot
==============================================================================

Generates and verifies server-signed recommendation snapshots binding:
- snapshot_id
- outlet_id
- user_id
- confirmed initial_product_budget_poisha
- benchmark artifact checksum
- exact approved {product_id: [recommended_initial_qty, estimated_unit_cost_poisha]}
- issued/expiry timestamps (24-hour TTL for new applications)

Two-phase verification allows an authenticated, authorized owner to idempotently
replay an already-completed application (>24h or across restarts) ONLY after
verifying HS256 signature and user/outlet identity binding, while still rejecting
unknown expired snapshots.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterable, Tuple

import jwt
from fastapi import HTTPException, status

from backend.security import JWT_ALGORITHM, get_jwt_secret_key

SNAPSHOT_TOKEN_TYPE = "cold_start_snapshot"
SNAPSHOT_TTL_HOURS = 24


class SnapshotValidationError(HTTPException):
    """Typed HTTP error for snapshot signature, binding, tampering, or expiry failures."""


def issue_recommendation_snapshot(
    *,
    outlet_id: str,
    user_id: str,
    budget_poisha: int,
    artifact_sha256: str,
    items: Iterable[Any],
    ttl_hours: int = SNAPSHOT_TTL_HOURS,
) -> Tuple[str, str, str]:
    """
    Create an HS256-signed recommendation snapshot token bound to outlet_id & user_id.
    Returns (snapshot_id, expires_at_iso, token_str).
    """
    now = datetime.now(timezone.utc)
    expire = now + timedelta(hours=ttl_hours)
    snapshot_id = f"SNAP-{uuid.uuid4().hex[:16].upper()}"

    items_map: Dict[str, list[int]] = {}
    for item in items:
        pid = item.product_id if hasattr(item, "product_id") else item["product_id"]
        qty = int(item.recommended_initial_qty if hasattr(item, "recommended_initial_qty") else item["recommended_initial_qty"])
        cost_p = int(
            item.estimated_unit_cost_poisha
            if hasattr(item, "estimated_unit_cost_poisha")
            else item["estimated_unit_cost_poisha"]
        )
        items_map[pid] = [qty, cost_p]

    payload = {
        "type": SNAPSHOT_TOKEN_TYPE,
        "snapshot_id": snapshot_id,
        "outlet_id": outlet_id,
        "user_id": user_id,
        "budget_poisha": int(budget_poisha),
        "artifact_sha256": artifact_sha256,
        "items": items_map,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    token = jwt.encode(payload, get_jwt_secret_key(), algorithm=JWT_ALGORITHM)
    return snapshot_id, expire.isoformat(), token


def verify_recommendation_snapshot(
    token: str,
    *,
    expected_outlet_id: str,
    expected_user_id: str,
    verify_exp: bool = True,
) -> Dict[str, Any]:
    """
    Decode and verify snapshot HS256 signature, type, required schema, and outlet/user binding.
    When verify_exp=False, expiration is NOT checked yet so an already-committed idempotency
    replay can be served after signature and identity binding are verified; the caller
    MUST still check `is_snapshot_expired(claims)` for any non-replay (new) application.
    """
    if not token or not isinstance(token, str):
        raise SnapshotValidationError(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Missing or invalid recommendation_token.",
        )

    try:
        claims = jwt.decode(
            token.strip(),
            get_jwt_secret_key(),
            algorithms=[JWT_ALGORITHM],
            options={"verify_exp": verify_exp},
        )
    except jwt.ExpiredSignatureError as exc:
        raise SnapshotValidationError(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Recommendation snapshot has expired; please generate a new recommendation.",
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise SnapshotValidationError(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid recommendation snapshot signature or malformed token.",
        ) from exc

    if not isinstance(claims, dict) or claims.get("type") != SNAPSHOT_TOKEN_TYPE:
        raise SnapshotValidationError(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid snapshot token type.",
        )

    required_keys = ("snapshot_id", "outlet_id", "user_id", "budget_poisha", "items", "exp")
    if any(k not in claims for k in required_keys):
        raise SnapshotValidationError(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Malformed snapshot payload: missing required claims.",
        )

    # Identity binding check BEFORE any replay or mutation
    if claims["outlet_id"] != expected_outlet_id:
        raise SnapshotValidationError(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"Recommendation snapshot belongs to outlet '{claims['outlet_id']}', "
                f"not '{expected_outlet_id}'."
            ),
        )
    if claims["user_id"] != expected_user_id:
        raise SnapshotValidationError(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Recommendation snapshot belongs to a different user.",
        )

    raw_items = claims.get("items")
    if not isinstance(raw_items, dict):
        raise SnapshotValidationError(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Malformed snapshot items payload.",
        )

    parsed_items: Dict[str, Tuple[int, int]] = {}
    for pid, vals in raw_items.items():
        if (
            not isinstance(pid, str)
            or not isinstance(vals, (list, tuple))
            or len(vals) != 2
            or isinstance(vals[0], bool)
            or isinstance(vals[1], bool)
            or not isinstance(vals[0], int)
            or not isinstance(vals[1], int)
            or vals[0] <= 0
            or vals[1] <= 0
        ):
            raise SnapshotValidationError(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Corrupted snapshot item quantities or costs.",
            )
        parsed_items[pid] = (vals[0], vals[1])

    claims["items_map"] = parsed_items
    return claims


def assert_snapshot_not_expired(claims: Dict[str, Any], now_ts: float | None = None) -> None:
    """Enforce strict 24-hour expiration rule (exp <= now_epoch rejected) for new applications."""
    now_epoch = datetime.now(timezone.utc).timestamp() if now_ts is None else float(now_ts)
    exp_val = claims.get("exp")
    if not isinstance(exp_val, (int, float)) or float(exp_val) <= now_epoch:
        raise SnapshotValidationError(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Recommendation snapshot has expired; please generate fresh recommendations before applying.",
        )
