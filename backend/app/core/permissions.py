from __future__ import annotations

STAFF_ROLE_PERMISSIONS: dict[str, set[str]] = {
    "SUPER_ADMIN": {
        "dashboard:read",
        "queue:manage",
        "listings:moderate",
        "kyc:review",
        "kyc:view_pii",
        "disputes:read",
        "disputes:resolve",
        "approvals:decide",
        "finance:read",
        "payouts:approve",
        "users:moderate",
        "categories:manage",
        "settings:manage",
        "staff:manage",
        "audit:read",
        "sync:read",
    },
    "MODERATOR": {
        "dashboard:read",
        "queue:manage",
        "listings:moderate",
        "kyc:review",
        "kyc:view_pii",
        "users:moderate",
        "sync:read",
    },
    "CS_DISPUTE": {
        "dashboard:read",
        "queue:manage",
        "disputes:read",
        "disputes:resolve",
        "approvals:decide",
        "sync:read",
    },
    "FINANCE": {
        "dashboard:read",
        "queue:manage",
        "finance:read",
        "payouts:approve",
        "approvals:decide",
        "audit:read",
        "sync:read",
    },
}


def has_permission(role: str, permission: str) -> bool:
    return permission in STAFF_ROLE_PERMISSIONS.get(role.upper(), set())
