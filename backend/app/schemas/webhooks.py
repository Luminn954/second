from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class PaymentWebhookPayload(BaseModel):
    event_id: str = Field(..., min_length=3, max_length=128)
    provider: str = Field(default="SECOND_PG_MOCK", max_length=48)
    provider_reference: str = Field(..., min_length=3, max_length=128)
    status: Literal["PAID", "EXPIRED", "FAILED", "CHARGEBACK"]
    amount: int = Field(..., ge=0)


class ShippingWebhookPayload(BaseModel):
    event_id: str = Field(..., min_length=3, max_length=128)
    provider: str = Field(default="SECOND_SHIP_MOCK", max_length=48)
    courier_code: str = Field(..., min_length=2, max_length=32)
    tracking_number: str = Field(..., min_length=4, max_length=128)
    status: Literal["PICKED_UP", "IN_TRANSIT", "DELIVERED", "RETURN_DELIVERED"]
    location: str = Field(default="Hub Transit", max_length=180)
    description: str = Field(default="Update status pengiriman kurir", max_length=255)
