from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

ConditionGrade = Literal[
    "Seperti Baru",
    "Sangat Baik",
    "Baik",
    "Layak Pakai",
    "Layak Pakai (Ada Minus)",
]


class ListingPhotoInput(BaseModel):
    url: str = Field(..., min_length=3, max_length=512)
    storage_path: str | None = None
    sha256_hash: str | None = None
    mime_type: str = "image/jpeg"
    width: int | None = None
    height: int | None = None
    size_bytes: int | None = None
    exif_stripped: bool = True


class ListingCreateRequest(BaseModel):
    title: str = Field(..., min_length=4, max_length=180)
    category: str = Field(..., min_length=2, max_length=100, description="Category ID, slug, or name")
    condition: ConditionGrade = "Sangat Baik"
    summary: str = Field(default="Barang bekas terkurasi siap dibayar lewat checkout SECOND.", max_length=4000)
    condition_notes: str = Field(default="Kondisi sesuai foto dan deskripsi.", max_length=4000)
    price: int = Field(..., ge=10_000, le=500_000_000)
    net_price: int | None = Field(default=None, ge=10_000, le=500_000_000)
    negotiable: bool = True
    stock_qty: int = Field(default=1, ge=1, le=100)
    weight_grams: int = Field(default=1000, ge=50, le=100_000)
    city: str | None = Field(default=None, max_length=100)
    tag: str | None = Field(default=None, max_length=64)
    attributes: dict[str, Any] = Field(default_factory=dict)
    photos: list[ListingPhotoInput | str] = Field(
        ..., min_length=1, max_length=10, description="Mandatory >= 1 photo URL or uploaded object"
    )


class ListingUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=4, max_length=180)
    category: str | None = Field(default=None, min_length=2, max_length=100)
    condition: ConditionGrade | None = None
    summary: str | None = Field(default=None, max_length=4000)
    condition_notes: str | None = Field(default=None, max_length=4000)
    price: int | None = Field(default=None, ge=10_000, le=500_000_000)
    net_price: int | None = Field(default=None, ge=10_000, le=500_000_000)
    negotiable: bool | None = None
    stock_qty: int | None = Field(default=None, ge=0, le=100)
    city: str | None = Field(default=None, max_length=100)
    attributes: dict[str, Any] | None = None
    photos: list[ListingPhotoInput | str] | None = Field(default=None, min_length=1, max_length=10)
    expected_version: int | None = None


class ReportCreateRequest(BaseModel):
    target_type: Literal["LISTING", "USER"] = "LISTING"
    target_id: str = Field(..., min_length=2, max_length=64)
    reason_code: str = Field(..., min_length=2, max_length=64)
    description: str | None = Field(default=None, max_length=2000)


class CategoryCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    slug: str = Field(..., min_length=2, max_length=64, pattern=r"^[a-z0-9-]+$")
    parent_id: str | None = None
    attributes_schema: dict[str, Any] = Field(default_factory=dict)
    sort_order: int = 0
    is_active: bool = True


class CategoryUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    is_active: bool | None = None
    sort_order: int | None = None
