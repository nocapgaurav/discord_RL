"""Discord-shaped message endpoints under ``/api``."""

from __future__ import annotations

import re
import uuid
from datetime import datetime
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, File, HTTPException, Query, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api._serialize import serialize_message, serialize_messages
from app.api.deps import DbSession
from app.config import settings
from app.media import MEDIA_DIR, media_url
from app.models.channels import Channel
from app.models.messages import (
    Message,
    MessageAttachment,
    MessageMention,
    MessageReference,
    PinnedMessage,
)
from app.models.rbac import Role
from app.schemas.common import ErrorResponse
from app.schemas.messages import (
    AttachmentUploadResponse,
    MessageCreate,
    MessageResponse,
    MessageUpdate,
)
from app.services import permission_service, read_state_service
from app.services.system_messages import finalize_expired_polls

# Discord mention tokens carried inside message content.
_USER_MENTION_RE = re.compile(r"<@(\d+)>")
_ROLE_MENTION_RE = re.compile(r"<@&(\d+)>")
_EVERYONE_MENTION_RE = re.compile(r"@(everyone|here)\b")


def _write_mentions(
    db: Session, channel: Channel, msg: Message, content: "str | None"
) -> None:
    """Parse `<@id>` / `<@&id>` / `@everyone` / `@here` from content, gate the
    pings by permission (guild channels only), and write the surviving
    `message_mentions` rows + set `msg.mentions_everyone`. DM/group channels
    (no `server_id`) skip permission gating. Disallowed pings are silently
    dropped (the token stays in content as plain text — it renders but doesn't
    notify), matching Discord."""
    if not content:
        return
    guild_id = channel.server_id
    can_mention_everyone = guild_id is None or permission_service.has_channel_permission(
        db, guild_id, channel.channel_id, settings.current_user_id, "mention_everyone"
    )

    seen: set[tuple[str, "int | None"]] = set()

    def _add(kind: str, ref_id: "int | None") -> None:
        key = (kind, ref_id)
        if key in seen:
            return
        seen.add(key)
        db.add(MessageMention(message_id=msg.message_id, kind=kind, ref_id=ref_id))

    for uid in _USER_MENTION_RE.findall(content):
        _add("user", int(uid))

    for rid in _ROLE_MENTION_RE.findall(content):
        role_id = int(rid)
        if guild_id is not None:
            role = db.get(Role, role_id)
            if role is None or role.server_id != guild_id:
                continue  # unknown / cross-guild role → strip
            if not role.mentionable and not can_mention_everyone:
                continue  # role not pingable by this user → strip
        _add("role", role_id)

    if guild_id is not None and can_mention_everyone:
        for kind in _EVERYONE_MENTION_RE.findall(content):
            _add(kind, None)  # 'everyone' | 'here'
            msg.mentions_everyone = 1


router = APIRouter(tags=["Messages"])


def _get_channel_or_404(db: Session, channel_id: int) -> Channel:
    channel = db.get(Channel, channel_id)
    if channel is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Channel not found."
        )
    return channel


def _get_message_or_404(db: Session, channel_id: int, message_id: int) -> Message:
    msg = db.get(Message, message_id)
    if msg is None or msg.channel_id != channel_id or msg.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Message not found."
        )
    return msg


@router.get(
    "/channels/{channel_id}/messages",
    response_model=List[MessageResponse],
    summary="List messages in a channel",
    description=(
        "**Business Context:** The channel feed. Returns messages newest-first, "
        "each fully hydrated with author, attachments, grouped reactions, the "
        "reply/forward reference, an embedded poll, and a thread summary.\n\n"
        "**Pagination:** cursor via `before` / `after` message id, or `around` a "
        "target id (returns a window centered on it — used by jump-to-message); "
        "`limit` 1–100."
    ),
    response_description="Array of hydrated message objects (newest first).",
    responses={
        200: {"description": "OK."},
        404: {"description": "Channel not found.", "model": ErrorResponse},
    },
)
def list_messages(
    channel_id: int,
    db: Session = DbSession,
    limit: int = Query(default=50, ge=1, le=100),
    before: Optional[int] = Query(default=None, ge=1),
    after: Optional[int] = Query(default=None, ge=1),
    around: Optional[int] = Query(
        default=None,
        ge=1,
        description=(
            "Return a window of messages centered on this message id "
            "(~half older, half newer). Backs jump-to-message; takes "
            "precedence over `before`/`after` when set."
        ),
    ),
) -> List[MessageResponse]:
    _get_channel_or_404(db, channel_id)
    # Lazy poll-close: any poll whose expires_at has passed gets finalized in
    # place and a poll_result system message is inserted into this same channel.
    # Discord-on-web auto-closes on expiry; we mirror it without a scheduler
    # because the only consumer is the same user about to read the feed.
    if finalize_expired_polls(db, channel_id):
        db.commit()
    base = select(Message).where(
        Message.channel_id == channel_id, Message.deleted_at.is_(None)
    )
    if around is not None:
        # Center the page on `around`: the target + newer messages (id >= around)
        # ascending, plus older messages (id < around) descending, merged newest-
        # first to honor the feed's existing contract.
        half_after = limit // 2
        half_before = limit - half_after
        newer = (
            db.execute(
                base.where(Message.message_id >= around)
                .order_by(Message.message_id.asc())
                .limit(half_after)
            )
            .scalars()
            .all()
        )
        older = (
            db.execute(
                base.where(Message.message_id < around)
                .order_by(Message.message_id.desc())
                .limit(half_before)
            )
            .scalars()
            .all()
        )
        rows = sorted([*newer, *older], key=lambda m: m.message_id, reverse=True)
    else:
        stmt = base
        if before is not None:
            stmt = stmt.where(Message.message_id < before)
        if after is not None:
            stmt = stmt.where(Message.message_id > after)
        stmt = stmt.order_by(Message.message_id.desc()).limit(limit)
        rows = list(db.execute(stmt).scalars().all())
    return serialize_messages(db, list(rows), settings.current_user_id)


@router.post(
    "/channels/{channel_id}/attachments",
    response_model=AttachmentUploadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload an attachment",
    description=(
        "**Business Context:** Step 1 of sending a file/image. Stores the uploaded "
        "file under the local media dir and returns its metadata; pass the returned "
        "`attachment_id` in `attachment_ids` when creating the message.\n\n"
        "**Side Effects:** Writes the file to disk (served at `/api/media/...`) and "
        "inserts a detached `message_attachments` row (linked when the message posts)."
    ),
    response_description="The stored attachment's metadata.",
    responses={
        201: {"description": "Uploaded."},
        404: {"description": "Channel not found.", "model": ErrorResponse},
    },
)
def upload_attachment(
    channel_id: int, file: UploadFile = File(...), db: Session = DbSession
) -> AttachmentUploadResponse:
    _get_channel_or_404(db, channel_id)
    ext = Path(file.filename or "").suffix.lower()
    stored_name = f"{uuid.uuid4().hex}{ext}"
    dest = MEDIA_DIR / stored_name
    data = file.file.read()
    dest.write_bytes(data)
    return AttachmentUploadResponse(
        file_url=media_url(stored_name),
        file_name=file.filename,
        file_size=len(data),
        mime_type=file.content_type,
    )


@router.post(
    "/channels/{channel_id}/messages",
    response_model=MessageResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Send a message",
    description=(
        "**Business Context:** Posts a message. Supports plain content, a reply "
        "(`reply_to_message_id`), a forward (`forward_message_id` + "
        "`forward_channel_id`, which copies an author/content snapshot), and "
        "attachments (`attachment_ids` from prior uploads).\n\n"
        "**Validation:** content ≤ 4000 chars; a message must have content, "
        "attachments, or be a reply/forward."
    ),
    response_description="The newly-created, hydrated message.",
    responses={
        201: {"description": "Message created."},
        400: {"description": "Empty message.", "model": ErrorResponse},
        404: {"description": "Channel or referenced message not found.", "model": ErrorResponse},
    },
)
def send_message(
    channel_id: int, payload: MessageCreate, db: Session = DbSession
) -> MessageResponse:
    channel = _get_channel_or_404(db, channel_id)
    # Guild channels enforce send_messages (folds in view_channels + timeout);
    # DM / group channels (server_id None) are not permission-gated here.
    if channel.server_id is not None and not permission_service.has_channel_permission(
        db, channel.server_id, channel_id, settings.current_user_id, "send_messages"
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing permission: send_messages.",
        )
    is_forward = payload.forward_message_id is not None
    has_attachments = bool(payload.attachments)
    if not payload.content and not payload.reply_to_message_id and not is_forward and not has_attachments:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Message must have content, attachments, or be a reply/forward.",
        )

    message_type = "default"
    if is_forward:
        message_type = "forward"
    elif payload.reply_to_message_id:
        message_type = "reply"

    msg = Message(
        channel_id=channel_id,
        user_id=settings.current_user_id,
        content=payload.content,
        reply_to_message_id=payload.reply_to_message_id,
        message_type=message_type,
        tts=int(payload.tts),
    )
    db.add(msg)
    db.flush()  # populate msg.message_id

    if is_forward:
        src = db.get(Message, payload.forward_message_id)
        if src is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Forwarded message not found.",
            )
        # `ref_server_id` must point at the SOURCE guild (where the original
        # lives) so the forwarded card's footer link can navigate back to it.
        # Earlier this used the destination channel's server_id, which sent
        # cross-guild forwards to the wrong route.
        src_channel_id = payload.forward_channel_id or src.channel_id
        src_channel = (
            db.get(Channel, src_channel_id) if src_channel_id is not None else None
        )
        db.add(
            MessageReference(
                message_id=msg.message_id,
                ref_type="forward",
                ref_channel_id=src_channel_id,
                ref_server_id=src_channel.server_id if src_channel else None,
                ref_message_id=src.message_id,
                snapshot_author_id=src.user_id,
                snapshot_content=src.content,
                snapshot_created_at=src.created_at,
            )
        )

    if payload.attachments:
        for a in payload.attachments:
            db.add(
                MessageAttachment(
                    message_id=msg.message_id,
                    file_url=a.file_url,
                    file_name=a.file_name,
                    file_size=a.file_size,
                    mime_type=a.mime_type,
                    width=a.width,
                    height=a.height,
                    is_spoiler=1 if a.is_spoiler else 0,
                    description=a.description,
                )
            )

    _write_mentions(db, channel, msg, payload.content)

    # Maintain the channel's denormalised pointer to its newest message — drives
    # unread computation, DM-sidebar recency ordering, and the Quick Switcher.
    channel.last_message_id = msg.message_id

    # The sender has implicitly read their own message — ack the channel so the
    # author's own sends never show up as unread / mentioned to them.
    read_state_service.ack(db, settings.current_user_id, channel_id, msg.message_id)

    db.commit()
    db.refresh(msg)
    return serialize_message(db, msg, settings.current_user_id)


@router.get(
    "/channels/{channel_id}/pins",
    response_model=List[MessageResponse],
    summary="List pinned messages",
    description="Returns the channel's pinned messages, most-recently-pinned first.",
    response_description="Array of hydrated pinned messages.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Channel not found.", "model": ErrorResponse},
    },
)
def list_pins(channel_id: int, db: Session = DbSession) -> List[MessageResponse]:
    _get_channel_or_404(db, channel_id)
    pin_rows = db.execute(
        select(PinnedMessage)
        .where(PinnedMessage.channel_id == channel_id)
        .order_by(PinnedMessage.pinned_at.desc())
    ).scalars().all()
    msg_ids = [p.message_id for p in pin_rows]
    if not msg_ids:
        return []
    msgs = db.execute(
        select(Message).where(
            Message.message_id.in_(msg_ids), Message.deleted_at.is_(None)
        )
    ).scalars().all()
    by_id = {m.message_id: m for m in msgs}
    ordered = [by_id[i] for i in msg_ids if i in by_id]
    return serialize_messages(db, ordered, settings.current_user_id)


@router.get(
    "/channels/{channel_id}/messages/{message_id}",
    response_model=MessageResponse,
    summary="Get a message",
    description="Fetches one hydrated message by id.",
    response_description="The message object.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Message not found.", "model": ErrorResponse},
    },
)
def get_message(channel_id: int, message_id: int, db: Session = DbSession) -> MessageResponse:
    msg = _get_message_or_404(db, channel_id, message_id)
    return serialize_message(db, msg, settings.current_user_id)


@router.patch(
    "/channels/{channel_id}/messages/{message_id}",
    response_model=MessageResponse,
    summary="Edit a message",
    description="Updates the content of a message authored by `@me`.",
    response_description="The updated message.",
    responses={
        200: {"description": "OK."},
        403: {"description": "Only the author may edit.", "model": ErrorResponse},
        404: {"description": "Message not found.", "model": ErrorResponse},
    },
)
def edit_message(
    channel_id: int,
    message_id: int,
    payload: MessageUpdate,
    db: Session = DbSession,
) -> MessageResponse:
    msg = _get_message_or_404(db, channel_id, message_id)
    if msg.user_id != settings.current_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the message author can edit this message.",
        )
    if payload.content is not None:
        msg.content = payload.content
        msg.edited_at = datetime.utcnow()
    db.commit()
    db.refresh(msg)
    return serialize_message(db, msg, settings.current_user_id)


@router.delete(
    "/channels/{channel_id}/messages/{message_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Delete a message",
    description="Soft-deletes a message (sets ``deleted_at``).",
    response_description="No content.",
    responses={
        204: {"description": "Message deleted."},
        404: {"description": "Message not found.", "model": ErrorResponse},
    },
)
def delete_message(channel_id: int, message_id: int, db: Session = DbSession) -> None:
    msg = _get_message_or_404(db, channel_id, message_id)
    # Authors can delete their own; deleting others' needs manage_messages
    # (guild channels only — DMs are not gated).
    if msg.user_id != settings.current_user_id:
        channel = db.get(Channel, channel_id)
        if (
            channel is not None
            and channel.server_id is not None
            and not permission_service.has_channel_permission(
                db, channel.server_id, channel_id, settings.current_user_id, "manage_messages"
            )
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Missing permission: manage_messages.",
            )
    msg.deleted_at = datetime.utcnow()
    db.commit()


@router.put(
    "/channels/{channel_id}/pins/{message_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Pin a message",
    description="Marks a message as pinned in its channel.",
    response_description="No content.",
    responses={204: {"description": "Pinned."}, 404: {"description": "Not found.", "model": ErrorResponse}},
)
def pin_message(channel_id: int, message_id: int, db: Session = DbSession) -> None:
    msg = _get_message_or_404(db, channel_id, message_id)
    _pin_channel = db.get(Channel, channel_id)
    if (
        _pin_channel is not None
        and _pin_channel.server_id is not None
        and not permission_service.has_channel_permission(
            db, _pin_channel.server_id, channel_id, settings.current_user_id, "pin_messages"
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing permission: pin_messages.",
        )
    msg.is_pinned = 1
    msg.pinned_at = datetime.utcnow()
    db.merge(
        PinnedMessage(
            channel_id=channel_id,
            message_id=message_id,
            pinned_by=settings.current_user_id,
            pinned_at=datetime.utcnow(),
        )
    )
    db.commit()


@router.delete(
    "/channels/{channel_id}/pins/{message_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Unpin a message",
    description="Removes a pin from a message.",
    response_description="No content.",
    responses={204: {"description": "Unpinned."}, 404: {"description": "Not found.", "model": ErrorResponse}},
)
def unpin_message(channel_id: int, message_id: int, db: Session = DbSession) -> None:
    msg = _get_message_or_404(db, channel_id, message_id)
    _pin_channel = db.get(Channel, channel_id)
    if (
        _pin_channel is not None
        and _pin_channel.server_id is not None
        and not permission_service.has_channel_permission(
            db, _pin_channel.server_id, channel_id, settings.current_user_id, "pin_messages"
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing permission: pin_messages.",
        )
    msg.is_pinned = 0
    msg.pinned_at = None
    pin = db.get(PinnedMessage, (channel_id, message_id))
    if pin is not None:
        db.delete(pin)
    db.commit()
