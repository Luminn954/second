from __future__ import annotations

from typing import Any

from sqlalchemy import event
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.db.models import AuditLog
from app.realtime.hub import realtime_hub

_PENDING_KEY = "pending_realtime_events"


@event.listens_for(Session, "after_commit")
def _dispatch_after_commit(session: Session) -> None:
    pending: list[tuple[str, dict[str, Any]]] = session.info.pop(_PENDING_KEY, [])
    for channel, message in pending:
        realtime_hub.publish_sync(channel, message)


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
    channel: str | None = None,
) -> AuditLog:
    """Writes an immutable AuditLog entry and queues post-commit WebSocket notification."""
    log = AuditLog(
        actor_id=actor_id,
        actor_role=actor_role,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        detail=detail,
        metadata_json=metadata or {},
        created_at=utcnow(),
    )
    db.add(log)
    db.flush()

    if channel:
        pending: list[tuple[str, dict[str, Any]]] = db.info.setdefault(_PENDING_KEY, [])
        pending.append(
            (
                channel,
                {
                    "seq_id": log.id,
                    "action": action,
                    "entity_type": entity_type,
                    "entity_id": entity_id,
                    "detail": detail,
                    "metadata": metadata or {},
                    "created_at": log.created_at.isoformat() + "Z",
                },
            )
        )
    return log
