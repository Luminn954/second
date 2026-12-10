from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import DateTime
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.core.security import utcnow


def new_id(prefix: str = "") -> str:
    raw = str(uuid.uuid4())
    return f"{prefix}-{raw[:12]}" if prefix else raw


class Base(DeclarativeBase):
    pass


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        "dibuat_pada", DateTime, default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        "diperbarui_pada", DateTime, default=utcnow, onupdate=utcnow, nullable=False
    )
