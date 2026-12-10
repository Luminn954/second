from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class QueueClaimRequest(BaseModel):
    queue_type: Literal["LISTING_MODERATION", "KYC_REVIEW", "DISPUTE", "PAYOUT", "REPORT"]
    entity_id: str = Field(..., min_length=2, max_length=64)
    lease_minutes: int = Field(default=15, ge=1, le=60)


class QueueReleaseRequest(BaseModel):
    queue_type: Literal["LISTING_MODERATION", "KYC_REVIEW", "DISPUTE", "PAYOUT", "REPORT"]
    entity_id: str = Field(..., min_length=2, max_length=64)


class ListingModerationDecisionRequest(BaseModel):
    decision: Literal["APPROVE", "NEEDS_REVISION", "REJECT", "TAKEDOWN"]
    reason: str | None = Field(default=None, max_length=1000)
    expected_version: int | None = None


class KycDecisionRequest(BaseModel):
    decision: Literal["APPROVE", "REJECT"]
    reason: str | None = Field(default=None, max_length=1000)
    expected_version: int | None = None


class DisputeResolveRequest(BaseModel):
    decision: Literal["RELEASE_TO_SELLER", "REFUND_BUYER", "RETURN_REQUIRED"]
    reason: str = Field(..., min_length=5, max_length=2000)
    return_shipping_bearer: Literal["SELLER", "PLATFORM_SUBSIDY", "BUYER"] = "SELLER"
    expected_version: int | None = None


class PayoutDecisionRequest(BaseModel):
    decision: Literal["APPROVE", "REJECT"]
    reason: str | None = Field(default=None, max_length=1000)
    expected_version: int | None = None


class ApprovalDecisionRequest(BaseModel):
    decision: Literal["APPROVE", "REJECT"]
    note: str | None = Field(default=None, max_length=1000)
    expected_version: int | None = None


class UserModerationRequest(BaseModel):
    action: Literal["WARN", "SUSPEND", "BAN", "REACTIVATE"]
    reason: str = Field(..., min_length=5, max_length=1000)


class SellerPermissionDecisionRequest(BaseModel):
    decision: Literal["APPROVE", "REJECT", "REVOKE"]
    reason: str | None = Field(default=None, max_length=1000)


class PlatformSettingUpdateRequest(BaseModel):
    value: Any
    description: str | None = Field(default=None, max_length=255)
