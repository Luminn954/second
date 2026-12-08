from __future__ import annotations

from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.errors import ForbiddenError, NotFoundError, ValidationAppError
from app.db.base import new_id
from app.db.models import User, WalletTransaction
from app.schemas.finance import PayoutCreateRequest, WalletTopupDemoRequest
from app.services.outbox_service import record_event


def get_wallet_summary(db: Session, user: User) -> dict[str, Any]:
    txs = (
        db.execute(
            select(WalletTransaction)
            .where(WalletTransaction.user_id == user.id)
            .order_by(desc(WalletTransaction.created_at))
            .limit(50)
        )
        .scalars()
        .all()
    )
    payouts = [t for t in txs if t.tx_type == "PAYOUT"]
    refunds = [t for t in txs if t.tx_type == "REFUND"]
    return {
        "available_balance": user.wallet_balance,
        "held_balance": user.held_balance,
        "verified_kyc": user.verified_kyc,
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
                "amount": abs(p.amount),
                "status": p.status,
                "bank_info": p.bank_info_json,
                "created_at": p.created_at.isoformat() + "Z",
            }
            for p in payouts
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

    if not seller_locked.verified_kyc:
        raise ForbiddenError(
            "Verifikasi KYC wajib disetujui sebelum mengajukan pencairan saldo (payout).",
            code="KYC_REQUIRED_FOR_PAYOUT",
        )
    if seller_locked.wallet_balance < req.amount:
        raise ValidationAppError(
            f"Saldo siap tarik (Rp {seller_locked.wallet_balance:,}) tidak mencukupi.",
            code="INSUFFICIENT_WALLET_BALANCE",
        )

    banks = list(seller_locked.bank_accounts_json or [])
    bank = next((b for b in banks if b.get("id") == req.bank_account_id), None)
    if bank is None:
        raise NotFoundError("Rekening bank tujuan tidak ditemukan.", code="BANK_ACCOUNT_NOT_FOUND")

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
        description=f"Pencairan Saldo ke {bank['bank_name']} {bank['account_number_masked']}",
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
        detail=f"Pengajuan payout {payout_code} Rp {req.amount:,}",
        channel="staff",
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


def topup_wallet_dev(db: Session, user: User, req: WalletTopupDemoRequest) -> dict[str, Any]:
    locked = db.execute(select(User).where(User.id == user.id).with_for_update()).scalar_one()
    locked.wallet_balance += req.amount
    ref = f"TOPUP-{new_id('tp')[-6:].upper()}"
    db.add(
        WalletTransaction(
            id=new_id("wtx"),
            user_id=user.id,
            order_code=ref,
            tx_type="WALLET_TOPUP",
            amount=req.amount,
            status="SETTLED",
            description=req.note,
        )
    )
    db.commit()
    return {"wallet_balance": locked.wallet_balance, "reference": ref}
