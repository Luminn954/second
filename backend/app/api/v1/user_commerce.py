from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_idempotency_key
from app.core.responses import ok
from app.db.models import User
from app.db.session import get_db
from app.schemas.commerce import (
    CartAddRequest,
    CartUpdateRequest,
    CheckoutRequest,
    ConfirmOrderRequest,
    DeliverOrderRequest,
    ShipOrderRequest,
)
from app.schemas.disputes import (
    DisputeEvidenceCreateRequest,
    DisputeOpenRequest,
    DisputeSellerResponseRequest,
    ReturnConfirmRequest,
    ReturnShipRequest,
)
from app.services.dispute_service import (
    add_dispute_evidence,
    get_dispute_for_user,
    open_dispute,
    seller_confirm_return,
    seller_respond_dispute,
    submit_return_shipment,
)
from app.services.order_service import (
    add_to_cart,
    checkout_orders,
    confirm_order_by_buyer,
    deliver_order_by_seller,
    get_order_detail,
    get_order_timeline,
    list_cart,
    list_user_orders,
    remove_from_cart,
    ship_order_by_seller,
    update_cart_item,
)

router = APIRouter(prefix="/user", tags=["User Cart, Checkout, Orders & Disputes"])


@router.get("/cart")
def api_get_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return ok({"items": list_cart(db, user.id)})


@router.post("/cart", status_code=201)
def api_add_cart(req: CartAddRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return ok(add_to_cart(db, user, req))


@router.patch("/cart/{listing_id}")
def api_update_cart(
    listing_id: str,
    req: CartUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(update_cart_item(db, user.id, listing_id, req))


@router.delete("/cart/{listing_id}")
def api_delete_cart(
    listing_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(remove_from_cart(db, user.id, listing_id))


@router.post("/checkout", status_code=201)
def api_checkout(
    req: CheckoutRequest,
    user: User = Depends(get_current_user),
    idem_key: str | None = Depends(get_idempotency_key),
    db: Session = Depends(get_db),
):
    return ok(checkout_orders(db, user, req, idempotency_key=idem_key))


@router.get("/orders")
def api_list_orders(
    role: str | None = Query(default=None, pattern=r"^(buyer|seller)$"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(list_user_orders(db, user.id, role_filter=role))


@router.get("/orders/{order_id}")
def api_get_order(order_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return ok(get_order_detail(db, user.id, order_id))


@router.get("/orders/{order_id}/timeline")
def api_order_timeline(order_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return ok(get_order_timeline(db, user.id, order_id))


@router.post("/orders/{order_id}/ship")
def api_ship_order(
    order_id: str,
    req: ShipOrderRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(ship_order_by_seller(db, user, order_id, req))


@router.post("/orders/{order_id}/deliver")
def api_deliver_order(
    order_id: str,
    req: DeliverOrderRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(deliver_order_by_seller(db, user, order_id, req))


@router.post("/orders/{order_id}/confirm")
def api_confirm_order(
    order_id: str,
    req: ConfirmOrderRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(confirm_order_by_buyer(db, user, order_id, req))


@router.post("/orders/{order_id}/disputes", status_code=201)
def api_open_dispute(
    order_id: str,
    req: DisputeOpenRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(open_dispute(db, user, order_id, req))


@router.get("/disputes/{dispute_id}")
def api_get_dispute(dispute_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return ok(get_dispute_for_user(db, user.id, dispute_id))


@router.post("/disputes/{dispute_id}/evidence", status_code=201)
def api_add_dispute_evidence(
    dispute_id: str,
    req: DisputeEvidenceCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(add_dispute_evidence(db, user, dispute_id, req))


@router.post("/disputes/{dispute_id}/seller-response")
def api_seller_respond_dispute(
    dispute_id: str,
    req: DisputeSellerResponseRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(seller_respond_dispute(db, user, dispute_id, req))


@router.post("/disputes/{dispute_id}/return-ship")
def api_return_ship(
    dispute_id: str,
    req: ReturnShipRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(submit_return_shipment(db, user, dispute_id, req))


@router.post("/disputes/{dispute_id}/return-confirm")
def api_return_confirm(
    dispute_id: str,
    req: ReturnConfirmRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(seller_confirm_return(db, user, dispute_id, req))
