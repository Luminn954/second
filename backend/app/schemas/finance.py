from __future__ import annotations

from pydantic import BaseModel, Field


class PayoutCreateRequest(BaseModel):
    bank_account_id: str = Field(..., min_length=2, max_length=64)
    amount: int = Field(..., ge=10_000, le=500_000_000)


class WalletTopupDemoRequest(BaseModel):
    amount: int = Field(..., ge=10_000, le=100_000_000)
    note: str = Field(default="Top-up saldo dev", max_length=180)
