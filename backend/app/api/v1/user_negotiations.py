from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.responses import ok
from app.db.models import User
from app.db.session import get_db
from app.schemas.negotiations import (
    ConversationStartRequest,
    MessageCreateRequest,
    OfferActionRequest,
)
from app.services.negotiation_service import (
    get_conversation,
    list_user_conversations,
    post_message,
    respond_to_offer,
    start_or_get_conversation,
)

router = APIRouter(prefix="/user", tags=["User Chat & Offer Negotiation"])


@router.get("/conversations")
def api_list_conversations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return ok(list_user_conversations(db, user.id))


@router.post("/conversations", status_code=201)
def api_start_conversation(
    req: ConversationStartRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(start_or_get_conversation(db, user, req))


@router.get("/conversations/{conversation_id}")
def api_get_conversation(
    conversation_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(get_conversation(db, user.id, conversation_id))


@router.post("/conversations/{conversation_id}/messages", status_code=201)
def api_post_message(
    conversation_id: str,
    req: MessageCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(post_message(db, user, conversation_id, req))


@router.post("/offers/{offer_id}/action")
def api_offer_action(
    offer_id: str,
    req: OfferActionRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(respond_to_offer(db, user, offer_id, req))
