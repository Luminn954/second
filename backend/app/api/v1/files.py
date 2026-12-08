from __future__ import annotations

import mimetypes

from fastapi import APIRouter
from fastapi.responses import FileResponse

from app.core.config import get_settings
from app.core.errors import ForbiddenError, NotFoundError
from app.core.security import verify_signed_private_file_token

router = APIRouter(prefix="/files", tags=["Private Signed Media"])


@router.get("/private/{token}")
def api_download_private_file(token: str):
    """Serves sensitive KYC/Dispute evidence ONLY via a valid short-lived signed token."""
    payload = verify_signed_private_file_token(token)
    rel_path = str(payload.get("path", "")).lstrip("/\\")
    base = get_settings().private_storage_path.resolve()
    target = (base / rel_path).resolve()
    try:
        target.relative_to(base)
    except ValueError as exc:
        raise ForbiddenError("Path file tidak diizinkan.", code="INVALID_FILE_PATH") from exc
    if not target.is_file():
        raise NotFoundError("File privat tidak ditemukan.", code="PRIVATE_FILE_NOT_FOUND")
    guessed_mime, _ = mimetypes.guess_type(target.name)
    return FileResponse(path=str(target), media_type=guessed_mime or "application/octet-stream")
