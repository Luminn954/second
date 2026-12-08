from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class CartAddRequest(BaseModel):
    listing_id: str = Field(..., min_length=2, max_length=64)
    selected: bool = True
    note: str = Field(default="", max_length=255)


class CartUpdateRequest(BaseModel):
    selected: bool | None = None
    note: str | None = Field(default=None, max_length=255)


class CheckoutItemInput(BaseModel):
    listing_id: str = Field(..., min_length=2, max_length=64)
    offer_id: str | None = None
    note: str | None = Field(default=None, max_length=255)


class CheckoutRequest(BaseModel):
    items: list[CheckoutItemInput] | None = Field(
        default=None,
        description="Optional explicit items; if omitted, uses selected items from user cart.",
    )
    fulfillment_method: Literal["DELIVERY", "MEETUP", "delivery", "meetup"] = "DELIVERY"
    courier_code: str | None = Field(default="J&T", max_length=32)
    meetup_location: str | None = Field(default=None, max_length=255)
    address_id: str | None = None
    payment_method: Literal["qris", "va", "saldo", "QRIS", "VA", "SALDO"] = "qris"


class ShipOrderRequest(BaseModel):
    courier_code: str | None = Field(default=None, max_length=32)
    tracking_number: str | None = Field(default=None, min_length=4, max_length=128)
    note: str | None = Field(default=None, max_length=255)


class DeliverOrderRequest(BaseModel):
    note: str | None = Field(default="Paket tiba di alamat tujuan.", max_length=255)
    proof_url: str | None = Field(default=None, max_length=512)


class ConfirmOrderRequest(BaseModel):
    note: str | None = Field(default="Barang diterima sesuai deskripsi.", max_length=255)
