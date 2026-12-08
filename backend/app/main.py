from __future__ import annotations

import logging
import os
import uuid
from contextlib import asynccontextmanager
from typing import Any

from fastapi import APIRouter, FastAPI, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.v1.router import api_v1_router
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.responses import err, ok
from app.core.security import decode_staff_access_token, decode_user_access_token
from app.db.base import Base
from app.db.models import Category, Setting
from app.db.session import SessionLocal, engine
from app.realtime.hub import realtime_hub
from app.services.backup_service import create_mysql_backup
from app.services.settings_service import DEFAULT_COURIERS

logger = logging.getLogger(__name__)
health_live_router = APIRouter(tags=["Health & Metadata"])


@health_live_router.get("/health/live")
def liveness() -> dict[str, Any]:
    """Confirms that the API process is responding without depending on MySQL."""
    return ok({"status": "ok"})


def _validation_details(exc: RequestValidationError) -> list[dict[str, Any]]:
    # Do not echo `input` or `ctx`; request fields can contain passwords or PII.
    return [
        {
            "location": list(error.get("loc", ())),
            "message": error.get("msg", "Nilai tidak valid."),
            "type": error.get("type", "value_error"),
        }
        for error in exc.errors()
    ]


def _ensure_non_destructive_db_ready() -> None:
    """
    Guarantees all 12 tables and essential master settings/categories exist on startup
    WITHOUT ever dropping tables, truncating rows, or overwriting existing user data.
    """
    Base.metadata.create_all(bind=engine, checkfirst=True)
    default_settings = {
        "transaction_fee": (500, "Biaya layanan platform per transaksi/item (IDR)"),
        "posting_fee": (1000, "Biaya posting iklan baru penjual (IDR)"),
        "delivery_tax_fee": (10000, "Pajak pengiriman untuk metode DELIVERY; 0 untuk MEETUP (IDR)"),
        "fee_cadence": ("PER_ITEM", "Basis perhitungan biaya: PER_ITEM atau PER_ORDER"),
        "dispute_maker_checker_threshold": (2_000_000, "Ambang nominal dispute wajib dual-control (IDR)"),
        "payout_maker_checker_threshold": (5_000_000, "Ambang nominal payout wajib dual-control (IDR)"),
        "require_pre_moderation": (True, "Listing baru wajib melewati pre-moderation App Pengelola"),
        "couriers": (DEFAULT_COURIERS, "Daftar kurir & tarif pengiriman"),
    }
    default_cats = [
        ("cat-elektronik", "elektronik", "Elektronik", 1),
        ("cat-fashion", "fashion", "Fashion", 2),
        ("cat-furnitur", "furnitur", "Furnitur", 3),
        ("cat-hobi", "hobi", "Hobi", 4),
        ("cat-otomotif", "otomotif", "Otomotif", 5),
        ("cat-olahraga", "olahraga", "Olahraga", 6),
        ("cat-koleksi", "koleksi", "Koleksi", 7),
    ]
    with SessionLocal() as db:
        for key, (val, desc) in default_settings.items():
            if db.get(Setting, key) is None:
                db.add(Setting(setting_key=key, setting_value_json=val, description=desc))
        for cid, slug, name, sort_idx in default_cats:
            if db.get(Category, cid) is None:
                db.add(Category(id=cid, slug=slug, name=name, is_active=True, sort_order=sort_idx))
        db.commit()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    settings.upload_path.mkdir(parents=True, exist_ok=True)
    settings.private_storage_path.mkdir(parents=True, exist_ok=True)
    if not os.getenv("PYTEST_CURRENT_TEST"):
        try:
            _ensure_non_destructive_db_ready()
            create_mysql_backup(max_keep=20)
        except Exception as exc:
            logger.warning("Startup non-destructive sync/backup notice: %s", exc)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    settings.upload_path.mkdir(parents=True, exist_ok=True)
    settings.private_storage_path.mkdir(parents=True, exist_ok=True)

    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        description=(
            "Shared Python FastAPI + MySQL REST JSON Backend for SECOND (Barang Bekas). "
            "Serves Web User (/api/v1/public/*, /api/v1/user/*) and App Pengelola (/api/v1/admin/*) "
            "from one Single Source of Truth MySQL database."
        ),
        debug=settings.app_debug,
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "Idempotency-Key",
            "If-Match",
            "X-Request-Id",
            "X-Webhook-Signature",
        ],
        expose_headers=["X-Request-Id"],
    )

    @app.middleware("http")
    async def attach_request_id(request: Request, call_next):
        req_id = request.headers.get("X-Request-Id") or str(uuid.uuid4())
        request.state.request_id = req_id
        response = await call_next(request)
        response.headers["X-Request-Id"] = req_id
        return response

    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        req_id = getattr(request.state, "request_id", None)
        return JSONResponse(
            status_code=exc.status_code,
            content=err(exc.code, exc.message, details=exc.details, meta={"request_id": req_id}),
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        req_id = getattr(request.state, "request_id", None)
        return JSONResponse(
            status_code=422,
            content=err(
                "VALIDATION_ERROR",
                "Periksa kembali data yang dikirim.",
                details=_validation_details(exc),
                meta={"request_id": req_id},
            ),
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_error(
        request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        req_id = getattr(request.state, "request_id", None)
        message = exc.detail if isinstance(exc.detail, str) else "Permintaan tidak dapat diproses."
        code = {
            401: "UNAUTHORIZED",
            403: "FORBIDDEN",
            404: "NOT_FOUND",
            405: "METHOD_NOT_ALLOWED",
        }.get(exc.status_code, "HTTP_ERROR")
        return JSONResponse(
            status_code=exc.status_code,
            content=err(code, message, meta={"request_id": req_id}),
            headers=exc.headers,
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        req_id = getattr(request.state, "request_id", None)
        logger.exception("Unhandled API error", exc_info=exc)
        return JSONResponse(
            status_code=500,
            content=err(
                "INTERNAL_SERVER_ERROR",
                "Terjadi kesalahan pada server.",
                meta={"request_id": req_id},
            ),
        )

    # Mount ONLY public media directory (private_storage/ for KYC & dispute evidence is NEVER mounted!)
    app.mount("/uploads", StaticFiles(directory=str(settings.upload_path)), name="uploads")

    @app.get("/", tags=["Root"])
    def root() -> dict[str, Any]:
        return ok(
            {
                "service": settings.app_name,
                "version": "1.0.0",
                "docs": "/docs",
                "openapi_json": "/openapi.json",
                "api_prefix": settings.api_v1_prefix,
                "websocket": "/ws/events",
            }
        )

    app.include_router(api_v1_router, prefix=settings.api_v1_prefix)
    app.include_router(health_live_router, prefix=settings.api_v1_prefix)

    @app.websocket("/ws/events")
    async def websocket_events(
        websocket: WebSocket,
        token: str | None = Query(default=None),
        audience: str = Query(default="public", pattern=r"^(public|user|staff)$"),
    ):
        channels = ["public"]
        if audience == "user" and token:
            try:
                payload = decode_user_access_token(token)
                channels.append(f"user:{payload['sub']}")
            except Exception:
                await websocket.close(code=4401)
                return
        elif audience == "staff" and token:
            try:
                decode_staff_access_token(token)
                channels.append("staff")
            except Exception:
                await websocket.close(code=4401)
                return

        await realtime_hub.connect(websocket, channels)
        try:
            await websocket.send_json({"type": "connected", "channels": channels})
            while True:
                msg = await websocket.receive_text()
                if msg.strip().lower() == "ping":
                    await websocket.send_json({"type": "pong"})
        except WebSocketDisconnect:
            realtime_hub.disconnect(websocket)

    return app


app = create_app()
