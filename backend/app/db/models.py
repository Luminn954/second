from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.security import utcnow
from app.db.base import Base, TimestampMixin, new_id

MYSQL_TABLE_ARGS = {
    "mysql_engine": "InnoDB",
    "mysql_charset": "utf8mb4",
    "mysql_collate": "utf8mb4_unicode_ci",
}

STAFF_ROLES = {"SUPER_ADMIN", "MODERATOR", "CS_DISPUTE", "FINANCE"}


class User(TimestampMixin, Base):
    __tablename__ = "pengguna"
    __table_args__ = MYSQL_TABLE_ARGS

    id: Mapped[str] = mapped_column("id", String(64), primary_key=True, default=lambda: new_id("usr"))
    username: Mapped[str] = mapped_column("username", String(64), unique=True, nullable=False)
    email: Mapped[str | None] = mapped_column("email", String(191), unique=True, nullable=True)
    phone: Mapped[str | None] = mapped_column("telepon", String(32), unique=True, nullable=True)
    password_hash: Mapped[str] = mapped_column("kata_sandi_hash", String(255), nullable=False)
    full_name: Mapped[str] = mapped_column("nama_lengkap", String(120), nullable=False)
    city: Mapped[str] = mapped_column("kota", String(100), nullable=False, default="Jakarta Selatan")
    avatar_url: Mapped[str | None] = mapped_column("foto_profil", String(512), nullable=True)
    role: Mapped[str] = mapped_column("peran", String(32), nullable=False, default="USER")
    status: Mapped[str] = mapped_column("status", String(32), nullable=False, default="ACTIVE")
    verified_kyc: Mapped[bool] = mapped_column("kyc_terverifikasi", Boolean, nullable=False, default=False)
    kyc_json: Mapped[dict[str, Any] | None] = mapped_column("data_kyc_json", JSON, nullable=True)
    addresses_json: Mapped[list[dict[str, Any]] | None] = mapped_column("alamat_json", JSON, nullable=True)
    bank_accounts_json: Mapped[list[dict[str, Any]] | None] = mapped_column("rekening_json", JSON, nullable=True)
    saved_listing_ids_json: Mapped[list[str] | None] = mapped_column("favorit_json", JSON, nullable=True)
    wallet_balance: Mapped[int] = mapped_column("saldo_dompet", BigInteger, nullable=False, default=0)
    held_balance: Mapped[int] = mapped_column("saldo_ditahan", BigInteger, nullable=False, default=0)
    refresh_token_hash: Mapped[str | None] = mapped_column("token_refresh_hash", String(128), nullable=True)
    version: Mapped[int] = mapped_column("versi", Integer, nullable=False, default=1)


class Category(Base):
    __tablename__ = "kategori"
    __table_args__ = MYSQL_TABLE_ARGS

    id: Mapped[str] = mapped_column("id", String(64), primary_key=True, default=lambda: new_id("cat"))
    slug: Mapped[str] = mapped_column("slug", String(64), unique=True, nullable=False)
    name: Mapped[str] = mapped_column("nama", String(100), unique=True, nullable=False)
    is_active: Mapped[bool] = mapped_column("aktif", Boolean, nullable=False, default=True)
    sort_order: Mapped[int] = mapped_column("urutan", Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column("dibuat_pada", DateTime, default=utcnow, nullable=False)


class Listing(TimestampMixin, Base):
    __tablename__ = "barang"
    __table_args__ = MYSQL_TABLE_ARGS

    id: Mapped[str] = mapped_column("id", String(64), primary_key=True, default=lambda: new_id("lst"))
    seller_id: Mapped[str] = mapped_column(
        "id_penjual", String(64), ForeignKey("pengguna.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    category_id: Mapped[str] = mapped_column(
        "id_kategori", String(64), ForeignKey("kategori.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column("judul", String(180), nullable=False)
    slug: Mapped[str] = mapped_column("slug", String(220), nullable=False)
    summary: Mapped[str] = mapped_column("ringkasan", Text, nullable=False)
    condition_grade: Mapped[str] = mapped_column("kondisi", String(48), nullable=False)
    condition_notes: Mapped[str] = mapped_column("catatan_kondisi", Text, nullable=False)
    price: Mapped[int] = mapped_column("harga", BigInteger, nullable=False, index=True)
    net_price: Mapped[int] = mapped_column("harga_pas", BigInteger, nullable=False)
    negotiable: Mapped[bool] = mapped_column("bisa_nego", Boolean, nullable=False, default=True)
    stock_qty: Mapped[int] = mapped_column("stok", Integer, nullable=False, default=1)
    city: Mapped[str] = mapped_column("kota", String(100), nullable=False)
    tag: Mapped[str] = mapped_column("label", String(64), nullable=False, default="KURASI TERVERIFIKASI")
    photos_json: Mapped[list[dict[str, Any]]] = mapped_column("foto_json", JSON, nullable=False)
    status: Mapped[str] = mapped_column("status", String(32), nullable=False, default="PENDING_REVIEW")
    moderation_reason: Mapped[str | None] = mapped_column("alasan_moderasi", Text, nullable=True)
    views_count: Mapped[int] = mapped_column("jumlah_dilihat", Integer, nullable=False, default=0)
    offers_count: Mapped[int] = mapped_column("jumlah_tawaran", Integer, nullable=False, default=0)
    reserved_until: Mapped[datetime | None] = mapped_column("dipesan_sampai", DateTime, nullable=True)
    reserved_by_user_id: Mapped[str | None] = mapped_column("dipesan_oleh", String(64), nullable=True)
    version: Mapped[int] = mapped_column("versi", Integer, nullable=False, default=1)

    category: Mapped["Category"] = relationship()
    seller: Mapped["User"] = relationship()


class CartItem(TimestampMixin, Base):
    __tablename__ = "keranjang"
    __table_args__ = (
        UniqueConstraint("id_pengguna", "id_barang", name="uq_keranjang_pengguna_barang"),
        MYSQL_TABLE_ARGS,
    )

    id: Mapped[str] = mapped_column("id", String(64), primary_key=True, default=lambda: new_id("crt"))
    user_id: Mapped[str] = mapped_column(
        "id_pengguna", String(64), ForeignKey("pengguna.id", ondelete="CASCADE"), nullable=False
    )
    listing_id: Mapped[str] = mapped_column(
        "id_barang", String(64), ForeignKey("barang.id", ondelete="CASCADE"), nullable=False
    )
    selected: Mapped[bool] = mapped_column("dipilih", Boolean, nullable=False, default=True)
    note: Mapped[str] = mapped_column("catatan", String(255), nullable=False, default="")


class Conversation(TimestampMixin, Base):
    __tablename__ = "chat_nego"
    __table_args__ = (
        UniqueConstraint("id_barang", "id_pembeli", "id_penjual", name="uq_chat_nego_barang_pembeli_penjual"),
        MYSQL_TABLE_ARGS,
    )

    id: Mapped[str] = mapped_column("id", String(64), primary_key=True, default=lambda: new_id("neg"))
    listing_id: Mapped[str] = mapped_column(
        "id_barang", String(64), ForeignKey("barang.id", ondelete="CASCADE"), nullable=False
    )
    buyer_id: Mapped[str] = mapped_column(
        "id_pembeli", String(64), ForeignKey("pengguna.id", ondelete="CASCADE"), nullable=False
    )
    seller_id: Mapped[str] = mapped_column(
        "id_penjual", String(64), ForeignKey("pengguna.id", ondelete="CASCADE"), nullable=False
    )
    latest_offer_amount: Mapped[int | None] = mapped_column("nominal_tawaran", BigInteger, nullable=True)
    latest_offer_status: Mapped[str] = mapped_column("status_tawaran", String(48), nullable=False, default="NONE")
    latest_offer_by_user_id: Mapped[str | None] = mapped_column("penawar_terakhir_id", String(64), nullable=True)
    offer_listing_version: Mapped[int | None] = mapped_column("versi_barang_tawaran", Integer, nullable=True)
    offer_expires_at: Mapped[datetime | None] = mapped_column("tawaran_berlaku_sampai", DateTime, nullable=True)
    buyer_unread_count: Mapped[int] = mapped_column("belum_dibaca_pembeli", Integer, nullable=False, default=0)
    seller_unread_count: Mapped[int] = mapped_column("belum_dibaca_penjual", Integer, nullable=False, default=0)
    last_message_at: Mapped[datetime] = mapped_column("pesan_terakhir_pada", DateTime, default=utcnow, nullable=False)
    messages_json: Mapped[list[dict[str, Any]]] = mapped_column("pesan_json", JSON, nullable=False, default=list)


class WalletTransaction(TimestampMixin, Base):
    __tablename__ = "dompet"
    __table_args__ = (
        UniqueConstraint("id_pengguna", "kunci_idempoten", name="uq_dompet_pengguna_idempoten"),
        MYSQL_TABLE_ARGS,
    )

    id: Mapped[str] = mapped_column("id", String(64), primary_key=True, default=lambda: new_id("wtx"))
    user_id: Mapped[str] = mapped_column(
        "id_pengguna", String(64), ForeignKey("pengguna.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    order_id: Mapped[str | None] = mapped_column("id_pesanan", String(64), nullable=True)
    order_code: Mapped[str] = mapped_column("kode_pesanan", String(64), nullable=False)
    tx_type: Mapped[str] = mapped_column("jenis_transaksi", String(48), nullable=False)
    amount: Mapped[int] = mapped_column("nominal", BigInteger, nullable=False)
    status: Mapped[str] = mapped_column("status", String(32), nullable=False, default="SETTLED")
    description: Mapped[str] = mapped_column("keterangan", String(255), nullable=False)
    bank_info_json: Mapped[dict[str, Any] | None] = mapped_column("rekening_json", JSON, nullable=True)
    maker_staff_id: Mapped[str | None] = mapped_column("id_petugas_maker", String(64), nullable=True)
    checker_staff_id: Mapped[str | None] = mapped_column("id_petugas_checker", String(64), nullable=True)
    idempotency_key: Mapped[str | None] = mapped_column("kunci_idempoten", String(128), nullable=True)
    version: Mapped[int] = mapped_column("versi", Integer, nullable=False, default=1)


class PlatformSetting(TimestampMixin, Base):
    """Shared platform configuration stored in MySQL, not per-server files."""

    __tablename__ = "pengaturan"
    __table_args__ = MYSQL_TABLE_ARGS

    key: Mapped[str] = mapped_column("kunci", String(96), primary_key=True)
    value_json: Mapped[Any] = mapped_column("nilai_json", JSON, nullable=False)
    description: Mapped[str] = mapped_column("keterangan", String(255), nullable=False, default="")


class AuditEvent(Base):
    """Durable audit and sync cursor shared by web, admin panel, and Android WebView."""

    __tablename__ = "jejak_aktivitas"
    __table_args__ = (
        UniqueConstraint("kunci_idempoten", name="uq_jejak_aktivitas_idempoten"),
        MYSQL_TABLE_ARGS,
    )

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True
    )
    actor_id: Mapped[str] = mapped_column("id_pelaku", String(64), nullable=False)
    actor_role: Mapped[str] = mapped_column("peran_pelaku", String(32), nullable=False)
    action: Mapped[str] = mapped_column("aksi", String(80), nullable=False, index=True)
    entity_type: Mapped[str] = mapped_column("jenis_entitas", String(48), nullable=False)
    entity_id: Mapped[str] = mapped_column("id_entitas", String(128), nullable=False)
    detail: Mapped[str | None] = mapped_column("detail", Text, nullable=True)
    metadata_json: Mapped[dict[str, Any]] = mapped_column("metadata_json", JSON, nullable=False, default=dict)
    idempotency_key: Mapped[str | None] = mapped_column("kunci_idempoten", String(160), nullable=True)
    created_at: Mapped[datetime] = mapped_column("dibuat_pada", DateTime, default=utcnow, nullable=False)
