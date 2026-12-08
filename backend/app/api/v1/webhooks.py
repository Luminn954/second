from __future__ import annotations

from fastapi import APIRouter, Depends, Header, Request
from sqlalchemy.orm import Session

from app.core.responses import ok
from app.db.session import get_db
from app.schemas.webhooks import PaymentWebhookPayload, ShippingWebhookPayload
from app.services.webhook_service import handle_payment_webhook, handle_shipping_webhook

router = APIRouter(prefix="/webhooks", tags=["Webhooks (Payment Gateway & Courier)"])


@router.post("/payment")
async def api_payment_webhook(
    request: Request,
    x_webhook_signature: str | None = Header(default=None, alias="X-Webhook-Signature"),
    db: Session = Depends(get_db),
):
    raw_body = await request.body()
    payload = PaymentWebhookPayload.model_validate_json(raw_body)
    data = handle_payment_webhook(
        db, raw_body=raw_body, signature=x_webhook_signature, payload=payload
    )
    return ok(data)


@router.post("/shipping")
async def api_shipping_webhook(
    request: Request,
    x_webhook_signature: str | None = Header(default=None, alias="X-Webhook-Signature"),
    db: Session = Depends(get_db),
):
    raw_body = await request.body()
    payload = ShippingWebhookPayload.model_validate_json(raw_body)
    data = handle_shipping_webhook(
        db, raw_body=raw_body, signature=x_webhook_signature, payload=payload
    )
    return ok(data)
