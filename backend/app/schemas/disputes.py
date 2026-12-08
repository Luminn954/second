from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class DisputeOpenRequest(BaseModel):
    reason_code: str = Field(..., min_length=2, max_length=64)
    description: str = Field(..., min_length=10, max_length=3000)


class DisputeEvidenceCreateRequest(BaseModel):
    media_type: Literal["image", "video"] = "image"
    file_url: str = Field(..., min_length=3, max_length=512)
    storage_path: str | None = None
    sha256_hash: str | None = None
    caption: str | None = Field(default=None, max_length=255)


class DisputeSellerResponseRequest(BaseModel):
    response_text: str = Field(..., min_length=5, max_length=3000)


class ReturnShipRequest(BaseModel):
    courier_code: str = Field(..., min_length=2, max_length=32)
    tracking_number: str = Field(..., min_length=4, max_length=128)


class ReturnConfirmRequest(BaseModel):
    accepted: bool = True
    note: str | None = Field(default=None, max_length=1000)
