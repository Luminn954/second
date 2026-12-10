from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class ConversationStartRequest(BaseModel):
    listing_id: str = Field(..., min_length=2, max_length=64)
    message: str = Field(..., min_length=1, max_length=2000)
    offer_amount: int | None = Field(default=None, ge=0)


class MessageCreateRequest(BaseModel):
    body: str = Field(..., min_length=1, max_length=2000)
    offer_amount: int | None = Field(default=None, ge=0)
    is_net_price: bool = False


class OfferActionRequest(BaseModel):
    action: Literal["ACCEPT", "REJECT", "COUNTER"]
    counter_amount: int | None = Field(default=None, ge=0)
    agreed_amount: int | None = Field(default=None, ge=0)
    message: str | None = Field(default=None, max_length=1000)
