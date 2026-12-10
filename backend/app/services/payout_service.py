from __future__ import annotations

from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import ForbiddenError, NotFoundError, ValidationAppError
from app.core.security import encrypt_pii, mask_account_number
from app.db.base import new_id
from app.db.models import User, WalletTransaction
from app.schemas.finance import PayoutCreateRequest, WalletTopupRequest
from app.services.outbox_service import record_event


def get_admin_pocket_user(db: Session, *, for_update: bool = False) -> User | None:
    for preferred_username in ("kumpay", "admin"):
        stmt = select(User).where(User.username == preferred_username, User.role == "SUPER_ADMIN")
        if for_update:
            stmt = stmt.with_for_update()
        found = db.execute(stmt).scalar_one_or_none()
        if found is not None:
            return found
    stmt = select(User).where(User.role == "SUPER_ADMIN").order_by(User.created_at.asc()).limit(1)
    if for_update:
        stmt = stmt.with_for_update()
    return db.execute(stmt).scalar_one_or_none()


def credit_admin_pocket(
    db: Session,
    *,
    amount: int,
    order_code: str,
    description: str,
    actor_id: str | None = None,
    order_id: str | None = None,
) -> WalletTransaction | None:
    if amount <= 0:
        return None
    pocket = get_admin_pocket_user(db, for_update=True)
    if pocket is None:
        return None
    pocket.wallet_balance = int(pocket.wallet_balance or 0) + int(amount)
    wtx = WalletTransaction(
        id=new_id("afee"),
        user_id=pocket.id,
        order_id=order_id,
        order_code=order_code,
        tx_type="ADMIN_FEE_INCOME",
        amount=int(amount),
        status="SETTLED",
        description=description,
    )
    db.add(wtx)
    db.flush()
    record_event(
        db,
        actor_id=actor_id or pocket.id,
        actor_role="SYSTEM",
        action="ADMIN_FEE_INCOME",
        entity_type="wallet",
        entity_id=wtx.id,
        detail=f"{description} (+Rp {int(amount):,}) masuk ke Kantong Admin ({pocket.username}).",
        channel="staff",
    )
    return wtx


def get_wallet_summary(db: Session, user: User) -> dict[str, Any]:
    txs = (
        db.execute(
            select(WalletTransaction)
            .where(
                WalletTransaction.user_id == user.id,
                WalletTransaction.tx_type != "ORDER_RECORD",
            )
            .order_by(desc(WalletTransaction.created_at))
            .limit(50)
        )
        .scalars()
        .all()
    )
    payouts = [t for t in txs if t.tx_type == "PAYOUT"]
    topups = [t for t in txs if t.tx_type == "WALLET_TOPUP"]
    refunds = [t for t in txs if t.tx_type == "REFUND"]
    pending_topup_amount = sum(int(t.amount) for t in topups if t.status == "PENDING" and int(t.amount) > 0)
    public_banks = [
        {k: v for k, v in b.items() if k != "account_number_encrypted"}
        for b in list(user.bank_accounts_json or [])
    ]
    return {
        "available_balance": user.wallet_balance,
        "held_balance": user.held_balance,
        "pending_topup_amount": pending_topup_amount,
        "verified_kyc": user.verified_kyc,
        "bank_accounts": public_banks,
        "ledger": [
            {
                "id": e.id,
                "date": e.created_at.strftime("%d %b • %H:%M"),
                "title": e.description,
                "orderCode": e.order_code,
                "type": e.tx_type,
                "amount": e.amount,
                "status": e.status,
                "created_at": e.created_at.isoformat() + "Z",
            }
            for e in txs
        ],
        "payouts": [
            {
                "id": p.id,
                "order_code": p.order_code,
                "amount": abs(p.amount),
                "status": p.status,
                "bank_info": p.bank_info_json,
                "created_at": p.created_at.isoformat() + "Z",
            }
            for p in payouts
        ],
        "topups": [
            {
                "id": t.id,
                "reference": t.order_code,
                "amount": abs(t.amount),
                "status": t.status,
                "description": t.description,
                "method": (t.bank_info_json or {}).get("method") if isinstance(t.bank_info_json, dict) else "QRIS",
                "created_at": t.created_at.isoformat() + "Z",
            }
            for t in topups
        ],
        "refunds": [
            {
                "id": r.id,
                "order_id": r.order_id,
                "amount": r.amount,
                "status": r.status,
                "description": r.description,
                "created_at": r.created_at.isoformat() + "Z",
            }
            for r in refunds
        ],
    }


def request_payout(
    db: Session,
    seller: User,
    req: PayoutCreateRequest,
    *,
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    seller_locked = db.execute(select(User).where(User.id == seller.id).with_for_update()).scalar_one()

    if idempotency_key:
        existing = db.execute(
            select(WalletTransaction)
            .where(
                WalletTransaction.user_id == seller.id,
                WalletTransaction.idempotency_key == idempotency_key,
            )
            .with_for_update()
        ).scalar_one_or_none()
        if existing is not None:
            return {
                "id": existing.id,
                "amount": abs(existing.amount),
                "status": existing.status,
                "bank_info": existing.bank_info_json,
                "wallet_balance": seller_locked.wallet_balance,
                "version": existing.version,
            }

    if seller_locked.wallet_balance < req.amount:
        raise ValidationAppError(
            f"Saldo siap tarik (Rp {seller_locked.wallet_balance:,}) tidak mencukupi.",
            code="INSUFFICIENT_WALLET_BALANCE",
        )

    banks = list(seller_locked.bank_accounts_json or [])
    bank: dict[str, Any] | None = None
    if req.bank_account_id:
        bank = next((b for b in banks if b.get("id") == req.bank_account_id), None)
        if bank is None:
            raise NotFoundError("Rekening bank tujuan tidak ditemukan.", code="BANK_ACCOUNT_NOT_FOUND")
    elif req.bank_name and req.account_number:
        clean_bank_name = req.bank_name.strip()
        clean_acc_num = req.account_number.strip()
        clean_holder = (req.account_holder_name or seller_locked.full_name or seller_locked.username).strip()
        masked = mask_account_number(clean_acc_num)
        bank = next(
            (
                b
                for b in banks
                if str(b.get("bank_name", "")).lower() == clean_bank_name.lower()
                and b.get("account_number_masked") == masked
            ),
            None,
        )
        if bank is None:
            for existing_bank in banks:
                existing_bank["is_primary"] = False
            bank = {
                "id": new_id("bank"),
                "bank_code": clean_bank_name.upper().replace(" ", "_")[:16],
                "bank_name": clean_bank_name,
                "account_holder_name": clean_holder,
                "account_number_encrypted": encrypt_pii(clean_acc_num),
                "account_number_masked": masked,
                "is_verified": seller_locked.verified_kyc,
                "is_primary": True,
            }
            banks.append(bank)
            seller_locked.bank_accounts_json = list(banks)
            seller_locked.version += 1
    else:
        bank = next((b for b in banks if b.get("is_primary")), None) or (banks[0] if banks else None)
        if bank is None:
            raise ValidationAppError(
                "Pilih bank/e-wallet dan isi nomor rekening tujuan penarikan terlebih dahulu.",
                code="BANK_DETAILS_REQUIRED",
            )

    seller_locked.wallet_balance -= req.amount
    wtx_id = new_id("payo")
    payout_code = f"PAYOUT-{wtx_id[-6:].upper()}"
    bank_public = {
        "id": bank["id"],
        "bank_code": bank["bank_code"],
        "bank_name": bank["bank_name"],
        "account_holder_name": bank["account_holder_name"],
        "account_number_masked": bank["account_number_masked"],
    }
    wtx = WalletTransaction(
        id=wtx_id,
        user_id=seller.id,
        order_code=payout_code,
        tx_type="PAYOUT",
        amount=-req.amount,
        status="PENDING",
        description=f"Tarik Saldo ke {bank['bank_name']} {bank['account_number_masked']}",
        bank_info_json=bank_public,
        idempotency_key=idempotency_key,
        version=1,
    )
    db.add(wtx)
    db.flush()
    record_event(
        db,
        actor_id=seller.id,
        actor_role="USER",
        action="PAYOUT_REQUESTED",
        entity_type="payout",
        entity_id=wtx.id,
        detail=f"Tarik saldo {payout_code} Rp {req.amount:,} ke {bank['bank_name']} {bank['account_number_masked']}",
        channel="staff",
    )
    record_event(
        db,
        actor_id=seller.id,
        actor_role="USER",
        action="WALLET_PAYOUT",
        entity_type="payout",
        entity_id=wtx.id,
        detail=f"Penarikan saldo Rp {req.amount:,} ke {bank['bank_name']} {bank['account_number_masked']}",
        channel=f"user:{seller.id}",
    )
    db.commit()
    return {
        "id": wtx.id,
        "amount": req.amount,
        "status": wtx.status,
        "bank_info": bank_public,
        "wallet_balance": seller_locked.wallet_balance,
        "version": wtx.version,
        "created_at": wtx.created_at.isoformat() + "Z",
    }


def topup_wallet(db: Session, user: User, req: WalletTopupRequest) -> dict[str, Any]:
    locked = db.execute(select(User).where(User.id == user.id).with_for_update()).scalar_one()
    wtx_id = new_id("topup")
    ref = f"TOPUP-{wtx_id[-6:].upper()}"
    method_label = req.method.strip() or "QRIS"
    desc = (req.note or "").strip() or f"Permintaan Top Up Saldo via {method_label}"
    wtx = WalletTransaction(
        id=wtx_id,
        user_id=user.id,
        order_code=ref,
        tx_type="WALLET_TOPUP",
        amount=req.amount,
        status="PENDING",
        description=desc,
        bank_info_json={
            "method": method_label,
            "note": (req.note or "").strip(),
        },
        version=1,
    )
    db.add(wtx)
    db.flush()
    record_event(
        db,
        actor_id=user.id,
        actor_role="USER",
        action="TOPUP_REQUESTED",
        entity_type="topup",
        entity_id=wtx.id,
        detail=f"Permintaan top up {ref} Rp {req.amount:,} via {method_label} menunggu izin Admin.",
        channel=[f"user:{user.id}", "staff"],
    )
    db.commit()
    return {
        "id": wtx.id,
        "amount": req.amount,
        "method": method_label,
        "status": wtx.status,
        "requires_admin_approval": True,
        "wallet_balance": locked.wallet_balance,
        "reference": ref,
        "version": wtx.version,
        "created_at": wtx.created_at.isoformat() + "Z",
    }


def topup_wallet_dev(db: Session, user: User, req: WalletTopupRequest) -> dict[str, Any]:
    return topup_wallet(db, user, req)
