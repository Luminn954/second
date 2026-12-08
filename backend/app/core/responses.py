from __future__ import annotations

from typing import Any


def ok(data: Any = None, *, meta: dict[str, Any] | None = None) -> dict[str, Any]:
    return {
        "success": True,
        "data": data,
        "meta": meta or {},
        "error": None,
    }


def paginated(
    items: list[Any],
    *,
    total: int,
    page: int,
    page_size: int,
    extra_meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    total_pages = (total + page_size - 1) // page_size if page_size > 0 else 1
    meta: dict[str, Any] = {
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
        "has_next": page < total_pages,
    }
    if extra_meta:
        meta.update(extra_meta)
    return ok(items, meta=meta)


def err(
    code: str,
    message: str,
    *,
    details: Any = None,
    meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    return {
        "success": False,
        "data": None,
        "meta": meta or {},
        "error": {
            "code": code,
            "message": message,
            "details": details,
        },
    }
