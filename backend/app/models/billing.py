"""Billing ORM models — Nitro tiers, subscriptions, credits, gifts, payment methods, invoices."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class NitroTier(Base):
    """Static catalog row keyed by tier name ('none' | 'basic' | 'full')."""

    __tablename__ = "nitro_tiers"

    tier_key: Mapped[str] = mapped_column(String(16), primary_key=True)
    file_upload_limit_mb: Mapped[int] = mapped_column(Integer, nullable=False)
    message_char_limit: Mapped[int] = mapped_column(Integer, nullable=False)
    animated_emoji_external: Mapped[int] = mapped_column(Integer, nullable=False)
    custom_emoji_external: Mapped[int] = mapped_column(Integer, nullable=False)
    banner_allowed: Mapped[int] = mapped_column(Integer, nullable=False)
    boost_slots: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))

    __table_args__ = (
        CheckConstraint("tier_key IN ('none','basic','full')", name="nitro_tier_check"),
    )


class NitroSubscription(Base):
    __tablename__ = "nitro_subscriptions"

    subscription_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True
    )
    tier: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default=text("'active'")
    )
    billing_cycle: Mapped[str] = mapped_column(String(16), nullable=False)
    price_amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), nullable=False, server_default=text("'USD'"))
    started_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
    current_period_start: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    current_period_end: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    cancel_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    ended_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    payment_method_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("payment_methods.payment_method_id", ondelete="SET NULL")
    )
    source: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=text("'direct'")
    )

    __table_args__ = (
        CheckConstraint("tier IN ('basic','full')", name="nitro_subs_tier_check"),
        CheckConstraint(
            "status IN ('active','pending_cancellation','lapsed','grace_period','canceled','gifted')",
            name="nitro_subs_status_check",
        ),
        CheckConstraint(
            "billing_cycle IN ('monthly','annual')", name="nitro_subs_cycle_check"
        ),
        CheckConstraint(
            "source IN ('direct','gift','credit')", name="nitro_subs_source_check"
        ),
    )


class AccountCredit(Base):
    __tablename__ = "account_credits"

    credit_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True
    )
    tier: Mapped[str] = mapped_column(String(16), nullable=False)
    billing_cycle: Mapped[str] = mapped_column(String(16), nullable=False)
    months_remaining: Mapped[int] = mapped_column(Integer, nullable=False)
    source_gift_id: Mapped[Optional[int]] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
    consumed_at: Mapped[Optional[datetime]] = mapped_column(DateTime)

    __table_args__ = (
        CheckConstraint("tier IN ('basic','full')", name="credits_tier_check"),
        CheckConstraint("billing_cycle IN ('monthly','annual')", name="credits_cycle_check"),
    )


class GiftInventory(Base):
    __tablename__ = "gift_inventory"

    gift_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    owner_user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True
    )
    sender_user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="SET NULL")
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False, unique=True)
    sku: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=text("'pending'")
    )
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    redeemed_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        CheckConstraint(
            "status IN ('pending','redeemed','expired','revoked')",
            name="gift_inv_status_check",
        ),
    )


class PaymentMethod(Base):
    __tablename__ = "payment_methods"

    payment_method_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True
    )
    type: Mapped[str] = mapped_column(String(16), nullable=False)
    is_default: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    card_brand: Mapped[Optional[str]] = mapped_column(String(16))
    card_last4: Mapped[Optional[str]] = mapped_column(String(4))
    card_exp_month: Mapped[Optional[int]] = mapped_column(Integer)
    card_exp_year: Mapped[Optional[int]] = mapped_column(Integer)
    card_holder_name: Mapped[Optional[str]] = mapped_column(String(128))
    paypal_email: Mapped[Optional[str]] = mapped_column(String(254))
    billing_address_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("billing_addresses.address_id", ondelete="SET NULL")
    )
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=text("'valid'")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
    removed_at: Mapped[Optional[datetime]] = mapped_column(DateTime)

    __table_args__ = (
        CheckConstraint("type IN ('card','paypal')", name="payment_method_type_check"),
        CheckConstraint(
            "card_brand IS NULL OR card_brand IN ('visa','mastercard','amex','discover','jcb','diners','unionpay')",
            name="payment_method_brand_check",
        ),
        CheckConstraint(
            "status IN ('valid','invalid','expired')", name="payment_method_status_check"
        ),
    )


class BillingAddress(Base):
    __tablename__ = "billing_addresses"

    address_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    line1: Mapped[str] = mapped_column(String(255), nullable=False)
    line2: Mapped[Optional[str]] = mapped_column(String(255))
    city: Mapped[str] = mapped_column(String(128), nullable=False)
    state: Mapped[Optional[str]] = mapped_column(String(128))
    postal_code: Mapped[str] = mapped_column(String(32), nullable=False)
    country: Mapped[str] = mapped_column(String(2), nullable=False)


class Invoice(Base):
    __tablename__ = "invoices"

    invoice_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    subscription_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("nitro_subscriptions.subscription_id", ondelete="SET NULL")
    )
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False
    )
    description: Mapped[str] = mapped_column(Text, nullable=False)
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), nullable=False, server_default=text("'USD'"))
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    payment_method_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("payment_methods.payment_method_id", ondelete="SET NULL")
    )
    period_start: Mapped[Optional[datetime]] = mapped_column(DateTime)
    period_end: Mapped[Optional[datetime]] = mapped_column(DateTime)
    external_payment_id: Mapped[Optional[str]] = mapped_column(String(128))
    refund_eligible: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    invoice_url: Mapped[Optional[str]] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        Index("idx_invoices_user", "user_id", "created_at"),
        CheckConstraint(
            "status IN ('paid','failed','refunded','pending','invalid')",
            name="invoices_status_check",
        ),
    )
