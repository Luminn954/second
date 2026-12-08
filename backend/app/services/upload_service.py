from __future__ import annotations

import hashlib
import io
import uuid
from typing import Any

from fastapi import UploadFile
from PIL import Image, ImageOps

from app.core.config import get_settings
from app.core.errors import ValidationAppError
from app.core.security import create_signed_private_file_token

ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}
PRIVATE_PURPOSES = {"kyc", "disputes"}


async def process_and_store_image(
    file: UploadFile,
    *,
    subfolder: str = "listings",
    actor_id: str = "system",
) -> dict[str, Any]:
    """
    Validates image format & size, strips EXIF/GPS metadata by re-encoding pixel data
    into a clean WebP file, computes SHA-256 hash, and stores:
    - Public media (listings, avatars) under uploads/<subfolder>/
    - Sensitive PII/evidence media (kyc, disputes) under private_storage/<subfolder>/
      accessible ONLY via short-lived signed URLs (never publicly mounted).
    """
    settings = get_settings()
    if not file.content_type or file.content_type.lower() not in ALLOWED_MIME_TYPES:
        raise ValidationAppError(
            "Format foto harus JPG, PNG, atau WEBP.",
            code="INVALID_IMAGE_TYPE",
        )

    raw_bytes = await file.read()
    max_bytes = settings.max_upload_mb * 1024 * 1024
    if not raw_bytes:
        raise ValidationAppError("File foto kosong.", code="EMPTY_FILE")
    if len(raw_bytes) > max_bytes:
        raise ValidationAppError(
            f"Ukuran foto maksimal {settings.max_upload_mb} MB.",
            code="FILE_TOO_LARGE",
        )

    try:
        img = Image.open(io.BytesIO(raw_bytes))
        img = ImageOps.exif_transpose(img)
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGB")
        elif img.mode == "RGBA":
            bg = Image.new("RGB", img.size, (255, 255, 255))
            bg.paste(img, mask=img.split()[3])
            img = bg

        max_dim = 1600
        if max(img.width, img.height) > max_dim:
            img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

        # Strip ALL EXIF/GPS/ICC metadata by copying raw pixel buffer into fresh Image
        clean_img = Image.new("RGB", img.size)
        clean_img.paste(img)

        out_buf = io.BytesIO()
        clean_img.save(out_buf, format="WEBP", quality=84, method=4)
        clean_bytes = out_buf.getvalue()
        width, height = clean_img.size
    except ValidationAppError:
        raise
    except Exception as exc:
        raise ValidationAppError("File bukan gambar yang valid.", code="CORRUPT_IMAGE") from exc

    sha256_hash = hashlib.sha256(clean_bytes).hexdigest()
    is_private = subfolder in PRIVATE_PURPOSES
    base_dir = settings.private_storage_path if is_private else settings.upload_path
    target_dir = base_dir / subfolder
    target_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}.webp"
    dest = target_dir / filename
    dest.write_bytes(clean_bytes)

    rel_path = f"{subfolder}/{filename}"
    if is_private:
        signed_token = create_signed_private_file_token(rel_path, actor_id=actor_id)
        signed_path = f"{settings.api_v1_prefix}/files/private/{signed_token}"
        return {
            "url": signed_path,
            "signed_url": f"{settings.public_base_url.rstrip('/')}{signed_path}",
            "storage_path": rel_path,
            "is_private": True,
            "expires_in_seconds": settings.private_url_ttl_seconds,
            "sha256_hash": sha256_hash,
            "mime_type": "image/webp",
            "width": width,
            "height": height,
            "size_bytes": len(clean_bytes),
            "exif_stripped": True,
        }

    public_url = f"/uploads/{rel_path}"
    return {
        "url": public_url,
        "absolute_url": f"{settings.public_base_url.rstrip('/')}{public_url}",
        "storage_path": rel_path,
        "is_private": False,
        "sha256_hash": sha256_hash,
        "mime_type": "image/webp",
        "width": width,
        "height": height,
        "size_bytes": len(clean_bytes),
        "exif_stripped": True,
    }
