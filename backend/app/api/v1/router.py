from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import (
    admin,
    auth,
    files,
    meta,
    public,
    user_commerce,
    user_listings,
    user_negotiations,
    user_profile,
    user_wallet,
    webhooks,
)

api_v1_router = APIRouter()
api_v1_router.include_router(meta.router)
api_v1_router.include_router(auth.router)
api_v1_router.include_router(public.router)
api_v1_router.include_router(files.router)
api_v1_router.include_router(user_profile.router)
api_v1_router.include_router(user_listings.router)
api_v1_router.include_router(user_negotiations.router)
api_v1_router.include_router(user_commerce.router)
api_v1_router.include_router(user_wallet.router)
api_v1_router.include_router(admin.router)
api_v1_router.include_router(webhooks.router)
