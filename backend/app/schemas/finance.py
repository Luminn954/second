from __future__ import annotations

from pydantic import BaseModel, Field


class PayoutCreateRequest(BaseModel):
    bank_account_id: str | None = Field(default=None, min_length=2, max_length=64)
    bank_name: str | None = Field(default=None, min_length=2, max_length=64)
    account_number: str | None = Field(default=None, min_length=5, max_length=36)
    account_holder_name: str | None = Field(default=None, min_length=2, max_length=120)
    amount: int = Field(..., ge=10_000, le=500_000_000)


class WalletTopupRequest(BaseModel):
    amount: int = Field(..., ge=1_000, le=500_000_000)
    method: str = Field(default="QRIS", min_length=2, max_length=64)
    note: str | None = Field(default=None, max_length=180)


class WalletTopupDemoRequest(WalletTopupRequest):
    pass
