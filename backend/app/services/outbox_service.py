from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from datetime import datetime
from threading import Lock
from typing import Any

from sqlalchemy import event, select
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.db.models import AuditEvent
from app.realtime.hub import realtime_hub

_PENDING_KEY = "pending_realtime_events"
_EVENTS_LOCK = Lock()
_EVENTS: deque["EventRecord"] = deque(maxlen=2000)


@dataclass(slots=True)
class EventRecord:
    id: int
    actor_id: str
    actor_role: str
    action: str
    entity_type: str
    entity_id: str
    detail: str | None
    metadata_json: dict[str, Any]
    created_at: datetime


def reset_events() -> None:
    with _EVENTS_LOCK:
        _EVENTS.clear()


def _to_record(row: AuditEvent) -> EventRecord:
    return EventRecord(
        id=int(row.id),
        actor_id=row.actor_id,
        actor_role=row.actor_role,
        action=row.action,
        entity_type=row.entity_type,
        entity_id=row.entity_id,
        detail=row.detail,
        metadata_json=row.metadata_json or {},
        created_at=row.created_at,
    )


def has_event(db: Session, action: str, entity_id: str, *, idempotency_key: str | None = None) -> bool:
    stmt = select(AuditEvent.id).where(AuditEvent.action == action)
    if idempotency_key:
        stmt = stmt.where(AuditEvent.idempotency_key == idempotency_key)
    else:
        stmt = stmt.where(AuditEvent.entity_id == entity_id)
    return db.execute(stmt.limit(1)).scalar_one_or_none() is not None


def list_recent_events(db: Session | None = None, *, limit: int = 100) -> list[EventRecord]:
    bounded_limit = min(max(limit, 1), 500)
    if db is not None:
        rows = db.execute(
            select(AuditEvent).order_by(AuditEvent.id.desc()).limit(bounded_limit)
        ).scalars().all()
        return [_to_record(row) for row in rows]
    with _EVENTS_LOCK:
        return list(reversed(_EVENTS))[:bounded_limit]


def list_events_after(
    db: Session | None = None,
    *,
    after_seq_id: int = 0,
    limit: int = 100,
) -> list[EventRecord]:
    bounded_limit = min(max(limit, 1), 500)
    if db is not None:
        rows = db.execute(
            select(AuditEvent)
            .where(AuditEvent.id > after_seq_id)
            .order_by(AuditEvent.id.asc())
            .limit(bounded_limit)
        ).scalars().all()
        return [_to_record(row) for row in rows]
    with _EVENTS_LOCK:
        return [e for e in _EVENTS if e.id > after_seq_id][:bounded_limit]


@event.listens_for(Session, "after_commit")
def _dispatch_after_commit(session: Session) -> None:
    pending: list[tuple[EventRecord, list[str]]] = session.info.pop(_PENDING_KEY, [])
    if not pending:
        return
    with _EVENTS_LOCK:
        for rec, _channels in pending:
            _EVENTS.append(rec)
    for rec, channels in pending:
        payload = {
            "seq_id": rec.id,
            "action": rec.action,
            "entity_type": rec.entity_type,
            "entity_id": rec.entity_id,
            "detail": rec.detail,
            "metadata": rec.metadata_json,
            "created_at": rec.created_at.isoformat() + "Z",
        }
        seen: set[str] = set()
        for ch in channels:
            if ch and ch not in seen:
                seen.add(ch)
                realtime_hub.publish_sync(ch, payload)


@event.listens_for(Session, "after_rollback")
def _discard_after_rollback(session: Session) -> None:
    session.info.pop(_PENDING_KEY, None)


def record_event(
    db: Session,
    *,
    actor_id: str,
    actor_role: str,
    action: str,
    entity_type: str,
    entity_id: str,
    detail: str | None = None,
    metadata: dict[str, Any] | None = None,
    channel: str | list[str] | tuple[str, ...] | None = None,
    idempotency_key: str | None = None,
) -> EventRecord:
    """Persist an audit row in the current transaction and notify channels after commit."""
    row = AuditEvent(
        actor_id=actor_id,
        actor_role=actor_role,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        detail=detail,
        metadata_json=metadata or {},
        idempotency_key=idempotency_key,
        created_at=utcnow(),
    )
    db.add(row)
    db.flush()
    rec = _to_record(row)
    if channel is None:
        channels: list[str] = []
    elif isinstance(channel, str):
        channels = [channel]
    else:
        channels = [c for c in channel if c]
    pending: list[tuple[EventRecord, list[str]]] = db.info.setdefault(_PENDING_KEY, [])
    pending.append((rec, channels))
    return rec
