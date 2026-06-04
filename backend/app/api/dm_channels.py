"""DM channels router — 1:1 + group-DM open conversations for the current user.

Discord-shaped REST endpoints rooted under ``/users/@me/channels``.

Extracted from ``app.api.tail`` to keep that module under the 1000-line
refactor trigger. Re-exported via the same ``dm_channels_router``
identifier so ``app.api.router`` keeps wiring it the same way it always
has.
"""

from __future__ import annotations

import time
from datetime import datetime
from typing import Annotated, List, Optional

from fastapi import APIRouter, HTTPException, Response, status
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import DbSession
from app.config import settings
from app.models.channels import Channel, ChannelMember
from app.models.messages import Message
from app.models.servers import ServerMember
from app.models.social import Block, Friend
from app.models.users import User
from app.schemas.common import ErrorResponse, OrmModel
from app.services import read_state_service

dm_channels_router = APIRouter(tags=["DMChannels"])


class DMChannelResponse(OrmModel):
    """A DM or group-DM channel from the perspective of the current user.

    `recipient_ids` is everyone in the channel *except* the current user
    (matches Discord's `recipients` semantics; ids only — clients hydrate
    via `GET /api/users?ids=...`).
    """

    channel_id: int = Field(
        ...,
        ge=1,
        description="Primary key of the DM / group-DM channel row.",
        examples=[123456789],
    )
    type: str = Field(
        ...,
        min_length=1,
        max_length=32,
        description=(
            "Channel discriminator. `dm` for a 1:1 conversation, `group_dm` for a "
            "named multi-recipient conversation. Other `channels.type` values are "
            "filtered out of this endpoint."
        ),
        examples=["dm", "group_dm"],
    )
    name: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=100,
        description=(
            "Display name for a `group_dm`. Always `null` for 1:1 DMs — the "
            "client renders the other recipient's display name instead."
        ),
        examples=["Sprint room", None],
    )
    last_message_id: Optional[int] = Field(
        default=None,
        ge=1,
        description=(
            "Snowflake of the most recent message in the channel, used to sort "
            "the DM sidebar by recency. `null` if no message has been sent yet."
        ),
        examples=[987654321, None],
    )
    created_at: datetime = Field(
        ...,
        description="UTC timestamp the channel row was created.",
        examples=["2026-05-28T12:00:00Z"],
    )
    recipient_ids: List[Annotated[int, Field(ge=1)]] = Field(
        ...,
        description=(
            "Every member of the channel except the current user. One id for a "
            "`dm`, multiple for a `group_dm`. Clients hydrate display details "
            "via `GET /api/users?ids=...`."
        ),
        examples=[[10], [10, 11, 12]],
    )
    owner_id: Optional[int] = Field(
        default=None,
        description=(
            "Group-DM owner (Discord's `owner_id`) — the recipient who can rename "
            "the group, change its icon, remove members, and transfer ownership. "
            "`null` for 1:1 DMs. Set to the creator on group-DM creation. The "
            "member-list context menu shows owner-only rows (Remove From Group / "
            "Make Group Owner) when the current user matches this id."
        ),
        examples=[1, None],
    )
    icon: Optional[str] = Field(
        default=None,
        description=(
            "Optional group-DM icon asset (path or data URL). `null` for 1:1 DMs "
            "and for group DMs created without a custom icon — the client then "
            "renders a diagonal facepile of the participants."
        ),
        examples=["/icons/group-1.png", None],
    )
    recent_speaker_ids: List[int] = Field(
        default_factory=list,
        description=(
            "Up to 2 user ids of the most recent distinct non-self speakers in "
            "the channel, ordered most-recent first. Empty for 1:1 DMs and for "
            "group DMs with no messages yet. The client uses this to pick which "
            "two participants appear in the diagonal-facepile icon — so the most "
            "recently active members are shown rather than arbitrary recipients."
        ),
        examples=[[11, 10], []],
    )
    recipient_is_friend: bool = Field(
        default=False,
        description=(
            "True for a 1:1 `dm` whose other party is currently an accepted friend "
            "of the current user. Always `true` for `group_dm` since group DMs are "
            "explicitly created by the user and don't go through the "
            "message-request gate. The DM sidebar uses this to segment friends from "
            "non-friends per the Content & Social → Social Permissions settings."
        ),
        examples=[True],
    )
    recipient_shares_server: bool = Field(
        default=False,
        description=(
            "True for a 1:1 `dm` whose other party shares at least one server "
            "membership with the current user. Always `true` for `group_dm`. "
            "Combined with `recipient_is_friend` the client decides whether the "
            "channel renders in Messages, Message Requests, or is hidden entirely."
        ),
        examples=[True],
    )
    recipient_mutual_server_count: int = Field(
        default=0,
        ge=0,
        description=(
            "Number of servers the 1:1 `dm`'s other party shares with the current "
            "user. `0` for a stranger, `N` for a co-server member. Always `0` for "
            "`group_dm` (the facepile, not a mutual count, is shown there). The DM "
            "welcome intro renders this as the 'N Mutual Servers' line."
        ),
        examples=[1],
    )
    recipient_relationship: str = Field(
        default="none",
        description=(
            "Relationship of the current user toward the 1:1 `dm`'s other party, "
            "driving the welcome-intro action buttons:\n\n"
            "- `none` — strangers (Add Friend / Block / Report Spam)\n"
            "- `friend` — accepted friend (Remove Friend / Block)\n"
            "- `pending_outgoing` — the current user sent a still-pending request "
            "(Friend Request Sent / Block)\n"
            "- `pending_incoming` — the other party sent a still-pending request "
            "(Accept / Block / Report Spam)\n"
            "- `blocked` — the current user has blocked the other party "
            "(Unblock / Report Spam; messaging is disabled)\n\n"
            "Always `friend` for `group_dm`."
        ),
        examples=["none", "friend", "pending_outgoing", "blocked"],
    )
    is_likely_spam: bool = Field(
        default=False,
        description=(
            "Per-conversation spam classifier flag. When true the DM sidebar "
            "routes the channel into the 'Spam' tray, gated by the user's "
            "Content & Social → 'Direct Message spam' setting "
            "(Filter all / Filter from non-friends / Do not filter)."
        ),
        examples=[False],
    )
    unread: bool = Field(
        default=False,
        description=(
            "True when the channel has a message newer than the current user's "
            "read marker (``channel_reads.last_read_message_id``). Drives the white "
            "unread dot beside the DM in the sidebar."
        ),
        examples=[True, False],
    )
    mention_count: int = Field(
        default=0,
        ge=0,
        description=(
            "Unread @-mention count for the current user in this channel — "
            "rendered as the red numeric badge on the DM row and aggregated onto "
            "the home/DM rail icon."
        ),
        examples=[0, 3],
    )
    unread_count: int = Field(
        default=0,
        ge=0,
        description=(
            "Total unread messages newer than the read marker, INCLUDING the "
            "user's own (a DM marked unread is often entirely self-authored) — "
            "DMs badge the rail icon on ANY unread message, not just @-mentions, "
            "so the rail uses this count."
        ),
        examples=[0, 5],
    )


class DMChannelCreate(BaseModel):
    """Find-or-create a DM channel — 1:1 (`recipient_id`) or group (`recipient_ids`)."""

    recipient_id: Optional[int] = Field(
        None,
        ge=1,
        description=(
            "Other user to open a 1:1 DM with. Self-DMs are rejected. "
            "Mutually exclusive with `recipient_ids`."
        ),
        examples=[10],
    )
    recipient_ids: Optional[List[Annotated[int, Field(ge=1)]]] = Field(
        None,
        description=(
            "Multiple users to open a group DM with (must contain 2+ ids; "
            "excludes the current user). Mutually exclusive with `recipient_id`."
        ),
        examples=[[10, 11, 12]],
    )
    name: Optional[str] = Field(
        None,
        max_length=100,
        description="Optional display name for the group DM.",
    )
    icon: Optional[str] = Field(
        None,
        description=(
            "Optional icon asset path or data-URL for the group DM. "
            "Stored on the channel's `topic` field as a JSON-stringified "
            "object for now (no dedicated column)."
        ),
    )

    @model_validator(mode="after")
    def _check_mutual_exclusivity(self) -> "DMChannelCreate":
        """Enforce exactly-one-of {recipient_id, recipient_ids} and reject
        name/icon on the 1:1 path.
        """
        has_single = self.recipient_id is not None
        has_group = self.recipient_ids is not None
        if has_single and has_group:
            raise ValueError(
                "`recipient_id` and `recipient_ids` are mutually exclusive; "
                "provide exactly one."
            )
        if not has_single and not has_group:
            raise ValueError(
                "Must provide either `recipient_id` (1:1 DM) or "
                "`recipient_ids` (group DM)."
            )
        if has_single and (self.name is not None or self.icon is not None):
            raise ValueError(
                "`name` and `icon` are only valid for group DMs; omit them "
                "when using `recipient_id`."
            )
        return self


class GroupDMUpdate(BaseModel):
    """Patch a group DM's name and/or icon (the 'Edit Group' modal).

    Mirrors the icon contract of `DMChannelCreate` rather than the generic
    `ChannelUpdate` — group-DM icons are stored as data-URLs on `channel.topic`
    and routinely exceed the 4096-char cap the generic channel patch enforces.
    Fields use exclude-unset semantics: an omitted field is left unchanged,
    while an explicit `null` icon removes the custom icon (falls back to the
    member facepile).
    """

    name: Optional[str] = Field(
        None,
        max_length=100,
        description="New display name for the group DM.",
        examples=["Weekend Squad"],
    )
    icon: Optional[str] = Field(
        None,
        description=(
            "New icon asset path or data-URL, stored verbatim on `channel.topic`. "
            "Send `null` to remove the custom icon. Omit to leave the icon as-is."
        ),
    )


def _add_channel_member(db: Session, channel_id: int, user_id: int) -> None:
    """Insert a `channel_members` row, guaranteeing the dbchangelog AFTER
    INSERT trigger picks a distinct `strftime('%s%f', 'now')` tick for its
    `change_id`. The trigger generator only uses `channel_id` (not the full
    composite PK) for the id portion of `change_id`, so multiple members of
    the same channel flushed in the same millisecond collide on the
    `dbchangelog.change_id` UNIQUE index. Sleeping ≥1ms between flushes
    forces the trigger's clock read to advance. """
    db.add(ChannelMember(channel_id=channel_id, user_id=user_id))
    db.flush()
    time.sleep(0.002)


def _serialize_dm(
    channel: Channel,
    recipient_ids: List[int],
    recent_speaker_ids: Optional[List[int]] = None,
    *,
    recipient_is_friend: bool = False,
    recipient_shares_server: bool = False,
    recipient_mutual_server_count: int = 0,
    recipient_relationship: str = "none",
    unread: bool = False,
    mention_count: int = 0,
    unread_count: int = 0,
) -> DMChannelResponse:
    # Group-DM icon is stashed on `channel.topic` by the create endpoint; for
    # 1:1 DMs and group DMs without a custom icon it's `None`.
    icon = channel.topic if channel.type == "group_dm" else None
    return DMChannelResponse(
        channel_id=channel.channel_id,
        type=channel.type,
        name=channel.name,
        last_message_id=channel.last_message_id,
        created_at=channel.created_at,
        recipient_ids=recipient_ids,
        owner_id=channel.owner_id if channel.type == "group_dm" else None,
        icon=icon,
        recent_speaker_ids=list(recent_speaker_ids or []),
        recipient_is_friend=recipient_is_friend,
        recipient_shares_server=recipient_shares_server,
        recipient_mutual_server_count=recipient_mutual_server_count,
        recipient_relationship=recipient_relationship,
        is_likely_spam=bool(channel.is_likely_spam),
        unread=unread,
        mention_count=mention_count,
        unread_count=unread_count,
    )


@dm_channels_router.get(
    "/users/@me/channels",
    response_model=List[DMChannelResponse],
    summary="List the current user's open DM and group-DM channels",
    description=(
        "Returns every DM / group-DM the current user is a member of, "
        "filtered to memberships where `closed_at IS NULL`. Ordered by "
        "`channels.last_message_id DESC NULLS LAST` so the most recently "
        "active conversation sits at the top of the sidebar."
    ),
    response_description="Array of DM-channel rows, newest-activity first.",
    responses={200: {"description": "OK."}},
)
def list_my_dm_channels(db: Session = DbSession) -> List[DMChannelResponse]:
    me = settings.current_user_id
    rows = db.execute(
        select(Channel)
        .join(ChannelMember, ChannelMember.channel_id == Channel.channel_id)
        .where(
            ChannelMember.user_id == me,
            ChannelMember.closed_at.is_(None),
            Channel.type.in_(("dm", "group_dm")),
            Channel.deleted_at.is_(None),
        )
        .order_by(
            Channel.last_message_id.is_(None),
            Channel.last_message_id.desc(),
        )
    ).scalars().all()

    # Batch-compute relationship metadata so 1:1 DMs can be classified into
    # Friends vs Co-server vs Strangers on the client. Group DMs bypass the
    # gate (the user opened them explicitly), so both flags are forced true.
    my_friend_ids: set[int] = set()
    pending_out_ids: set[int] = set()  # I sent the request, still pending
    pending_in_ids: set[int] = set()   # other party sent it, still pending
    for r in db.execute(
        select(Friend).where((Friend.user_id1 == me) | (Friend.user_id2 == me))
    ).scalars().all():
        other_uid = r.user_id1 if r.user_id1 != me else r.user_id2
        if r.status == "accepted":
            my_friend_ids.add(other_uid)
        elif r.status == "pending":
            (pending_out_ids if r.action_user_id == me else pending_in_ids).add(
                other_uid
            )
    # Users the current user has blocked — block takes precedence over any
    # friend/pending state when classifying the 1:1 relationship.
    blocked_ids: set[int] = set(
        db.execute(
            select(Block.blocked_id).where(Block.blocker_id == me)
        ).scalars().all()
    )
    my_server_ids = set(
        db.execute(
            select(ServerMember.server_id).where(ServerMember.user_id == me)
        ).scalars().all()
    )
    # Count shared servers per other user in one grouped pass — `shares_server`
    # is then just `count > 0`, and the welcome intro shows the count itself.
    mutual_server_count: dict[int, int] = {}
    if my_server_ids:
        mutual_server_count = {
            int(uid): int(count)
            for uid, count in db.execute(
                select(ServerMember.user_id, func.count())
                .where(
                    ServerMember.server_id.in_(my_server_ids)
                    & (ServerMember.user_id != me)
                )
                .group_by(ServerMember.user_id)
            ).all()
        }

    # Batched unread + mention_count for every DM in one join (no N+1). DMs badge
    # the rail icon on their full unread depth — including the user's own messages
    # (a DM marked unread is often entirely self-authored), so include_own=True.
    channel_ids = [ch.channel_id for ch in rows]
    unread_by_channel = read_state_service.unread_map(
        db, me, channel_ids, include_own=True
    )

    # Batch every DM's recipients in one query (was an N+1 over the channel list).
    recips_by_channel: dict[int, List[int]] = {cid: [] for cid in channel_ids}
    if channel_ids:
        for cid, uid in db.execute(
            select(ChannelMember.channel_id, ChannelMember.user_id).where(
                ChannelMember.channel_id.in_(channel_ids),
                ChannelMember.user_id != me,
            )
        ).all():
            recips_by_channel[cid].append(uid)

    # Batch the "last 2 distinct speakers" for all group DMs in one query, then
    # take the top-2-per-channel in Python (was an N+1 over group DMs).
    group_dm_ids = [ch.channel_id for ch in rows if ch.type == "group_dm"]
    recent_by_channel: dict[int, List[int]] = {cid: [] for cid in group_dm_ids}
    if group_dm_ids:
        last_msg_col = func.max(Message.message_id).label("last_msg")
        speaker_rows = db.execute(
            select(Message.channel_id, Message.user_id, last_msg_col)
            .where(
                Message.channel_id.in_(group_dm_ids),
                Message.user_id != me,
                Message.deleted_at.is_(None),
            )
            .group_by(Message.channel_id, Message.user_id)
            # Order by channel then recency so each channel's speakers are
            # contiguous + descending — the first 2 per channel are its newest.
            .order_by(Message.channel_id, last_msg_col.desc())
        ).all()
        for cid, uid, _ in speaker_rows:
            bucket = recent_by_channel[cid]
            if len(bucket) < 2:
                bucket.append(int(uid))

    out: List[DMChannelResponse] = []
    for ch in rows:
        recips = recips_by_channel.get(ch.channel_id, [])
        recent_ids: List[int] = []
        if ch.type == "group_dm":
            recent_ids = recent_by_channel.get(ch.channel_id, [])
            is_friend = True
            shares_server = True
            mutual_count = 0
            relationship = "friend"
        elif recips:
            other = recips[0]
            is_friend     = other in my_friend_ids
            mutual_count  = mutual_server_count.get(other, 0)
            shares_server = mutual_count > 0
            if other in blocked_ids:
                relationship = "blocked"
            elif is_friend:
                relationship = "friend"
            elif other in pending_out_ids:
                relationship = "pending_outgoing"
            elif other in pending_in_ids:
                relationship = "pending_incoming"
            else:
                relationship = "none"
        else:
            is_friend     = False
            shares_server = False
            mutual_count  = 0
            relationship  = "none"
        badge = unread_by_channel.get(ch.channel_id)
        out.append(_serialize_dm(
            ch,
            recips,
            recent_ids,
            recipient_is_friend=is_friend,
            recipient_shares_server=shares_server,
            recipient_mutual_server_count=mutual_count,
            recipient_relationship=relationship,
            unread=badge.unread if badge else False,
            mention_count=badge.mention_count if badge else 0,
            unread_count=badge.unread_count if badge else 0,
        ))
    return out


@dm_channels_router.post(
    "/users/@me/channels",
    response_model=DMChannelResponse,
    summary="Find or create a 1:1 DM channel with a recipient",
    description=(
        "Discord-shaped find-or-create. If a 1:1 DM already exists between "
        "the current user and `recipient_id`, returns it (and re-opens it "
        "for the current user if it was previously closed). Otherwise "
        "creates the `dm` channel + both `channel_members` rows."
    ),
    responses={
        200: {"description": "Existing DM returned (possibly re-opened)."},
        201: {"description": "New DM channel created.", "model": DMChannelResponse},
        400: {"description": "Cannot DM yourself.", "model": ErrorResponse},
        404: {"description": "Recipient not found.", "model": ErrorResponse},
    },
)
def create_or_get_dm_channel(
    payload: DMChannelCreate,
    response: Response,
    db: Session = DbSession,
) -> DMChannelResponse:
    me = settings.current_user_id

    # Branch on payload shape — 1:1 (`recipient_id`) or group (`recipient_ids`).
    if payload.recipient_ids is not None and len(payload.recipient_ids) >= 1:
        # Group DM path. Strip out the current user if it slipped in, dedupe.
        clean_ids = list(dict.fromkeys(
            i for i in payload.recipient_ids if i != me
        ))
        if len(clean_ids) == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Group DM needs at least one other recipient.",
            )
        # If exactly one, fall through to the 1:1 find-or-create path so the
        # caller gets a single canonical DM channel instead of duplicate.
        if len(clean_ids) == 1:
            payload = DMChannelCreate(
                recipient_id=clean_ids[0],
                recipient_ids=None,
                name=None,
                icon=None,
            )
        else:
            # Validate every recipient exists.
            for rid in clean_ids:
                target = db.get(User, rid)
                if target is None or target.deleted_at is not None:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail=f"Recipient {rid} not found.",
                    )
            new_channel = Channel(
                type="group_dm",
                name=payload.name,
                topic=payload.icon,
                position=0,
                # The creator owns the group DM (Discord's `owner_id`).
                owner_id=me,
            )
            db.add(new_channel)
            db.flush()
            _add_channel_member(db, new_channel.channel_id, me)
            for rid in clean_ids:
                _add_channel_member(db, new_channel.channel_id, rid)
            db.commit()
            db.refresh(new_channel)
            response.status_code = status.HTTP_201_CREATED
            return _serialize_dm(
                new_channel,
                clean_ids,
                recipient_is_friend=True,
                recipient_shares_server=True,
                recipient_relationship="friend",
            )

    if payload.recipient_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Must provide `recipient_id` or `recipient_ids`.",
        )
    if payload.recipient_id == me:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot open a DM with yourself.",
        )
    target = db.get(User, payload.recipient_id)
    if target is None or target.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Recipient not found."
        )

    # Find an existing 1:1 DM where BOTH (me, target) are members.
    mine = select(ChannelMember.channel_id).where(ChannelMember.user_id == me)
    theirs = select(ChannelMember.channel_id).where(
        ChannelMember.user_id == payload.recipient_id
    )
    existing = db.execute(
        select(Channel)
        .where(
            Channel.type == "dm",
            Channel.deleted_at.is_(None),
            Channel.channel_id.in_(mine),
            Channel.channel_id.in_(theirs),
        )
    ).scalars().first()

    if existing is not None:
        # Re-open if previously closed.
        my_membership = db.get(ChannelMember, (existing.channel_id, me))
        if my_membership is not None and my_membership.closed_at is not None:
            my_membership.closed_at = None
            db.commit()
            db.refresh(my_membership)
        return _serialize_dm(existing, [payload.recipient_id])

    # Create a new dm channel + both membership rows via the helper, which
    # forces a >1ms tick between flushes so the dbchangelog AFTER INSERT
    # trigger's strftime('%s%f', 'now')-based change_id stays unique.
    new_channel = Channel(type="dm", name=None, position=0)
    db.add(new_channel)
    db.flush()
    _add_channel_member(db, new_channel.channel_id, me)
    _add_channel_member(db, new_channel.channel_id, payload.recipient_id)
    db.commit()
    db.refresh(new_channel)
    response.status_code = status.HTTP_201_CREATED
    return _serialize_dm(new_channel, [payload.recipient_id])


@dm_channels_router.delete(
    "/users/@me/channels/{channel_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Close a DM channel for the current user",
    description=(
        "Sets `channel_members.closed_at` to now for the current user — the "
        "DM disappears from `GET /users/@me/channels` but the underlying "
        "channel + message history remain intact. The other participant's "
        "view is unaffected. Re-opens automatically the next time "
        "`POST /users/@me/channels` is called with the same recipient."
    ),
    responses={
        204: {"description": "Closed."},
        404: {
            "description": "Not a member of that channel.",
            "model": ErrorResponse,
        },
    },
)
def close_my_dm_channel(channel_id: int, db: Session = DbSession) -> None:
    me = settings.current_user_id
    membership = db.get(ChannelMember, (channel_id, me))
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Not a member of that channel.",
        )
    if membership.closed_at is None:
        membership.closed_at = datetime.utcnow()
        db.commit()


@dm_channels_router.patch(
    "/users/@me/channels/{channel_id}",
    response_model=DMChannelResponse,
    summary="Edit a group DM's name and/or icon",
    description=(
        "Updates the `name` and/or `icon` of a group DM (the 'Edit Group' "
        "modal). The icon is stored on `channel.topic` (data-URLs allowed, "
        "unlike the generic `PATCH /channels/{id}` whose `topic` is capped). "
        "Uses exclude-unset semantics — omit a field to leave it unchanged, "
        "send an explicit `null` icon to remove the custom icon."
    ),
    responses={
        200: {"description": "Updated group DM."},
        403: {
            "description": "Actor's membership is closed (left the group DM).",
            "model": ErrorResponse,
        },
        404: {
            "description": "Channel not found or not a group DM.",
            "model": ErrorResponse,
        },
    },
)
def update_group_dm(
    channel_id: int, payload: GroupDMUpdate, db: Session = DbSession
) -> DMChannelResponse:
    me = settings.current_user_id
    channel = db.get(Channel, channel_id)
    if channel is None or channel.type != "group_dm" or channel.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Group DM not found."
        )
    actor_membership = db.get(ChannelMember, (channel_id, me))
    if actor_membership is None or actor_membership.closed_at is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not an active member of this group DM.",
        )
    fields = payload.model_dump(exclude_unset=True)
    name_changed = False
    if "name" in fields:
        new_name = fields["name"]
        name_changed = new_name is not None and new_name != channel.name
        channel.name = new_name
    if "icon" in fields:
        channel.topic = fields["icon"]
    # Discord posts a system row when the group name changes (CHANNEL_NAME_CHANGE).
    # The new name is stored in `content`; the frontend renders
    # "<actor> changed the group name: <content>." with an Edit Group link.
    if name_changed:
        db.add(
            Message(
                channel_id=channel_id,
                user_id=me,
                content=channel.name,
                message_type="group_name_change",
            )
        )
    db.commit()
    db.refresh(channel)
    recips = [
        uid
        for (uid,) in db.execute(
            select(ChannelMember.user_id).where(
                ChannelMember.channel_id == channel_id,
                ChannelMember.user_id != me,
                # Exclude members who have left so a rename/icon edit doesn't
                # reintroduce stale recipients into the response (same fix as
                # the transfer-owner path).
                ChannelMember.closed_at.is_(None),
            )
        ).all()
    ]
    last_msg_col = func.max(Message.message_id).label("last_msg")
    recent_ids: List[int] = [
        int(r[0])
        for r in db.execute(
            select(Message.user_id, last_msg_col)
            .where(
                Message.channel_id == channel_id,
                Message.user_id != me,
                Message.deleted_at.is_(None),
            )
            .group_by(Message.user_id)
            .order_by(last_msg_col.desc())
            .limit(2)
        ).all()
    ]
    return _serialize_dm(
        channel,
        recips,
        recent_ids,
        recipient_is_friend=True,
        recipient_shares_server=True,
        recipient_relationship="friend",
    )


@dm_channels_router.put(
    "/channels/{channel_id}/recipients/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Add a recipient to a group DM",
    description=(
        "Discord-shaped `PUT /channels/{channel_id}/recipients/{user_id}` — adds "
        "`user_id` to the group DM identified by `channel_id`. Used by the "
        "'Add Friends to Group DM' modal.\n\n"
        "**Side effects:** inserts a `channel_members` row (no-op if the user is "
        "already a member; re-opens the membership if it was previously closed). "
        "**Errors:** `404` if the channel does not exist or is not a `group_dm`, "
        "`404` if the target user does not exist."
    ),
    responses={
        204: {"description": "Recipient added (or already present)."},
        404: {
            "description": "Channel or user not found, or channel is not a group DM.",
            "model": ErrorResponse,
        },
    },
)
def add_group_dm_recipient(
    channel_id: int, user_id: int, db: Session = DbSession
) -> None:
    channel = db.get(Channel, channel_id)
    if channel is None or channel.type != "group_dm" or channel.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Group DM not found.",
        )
    if db.get(User, user_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="User not found."
        )
    existing = db.get(ChannelMember, (channel_id, user_id))
    if existing is None:
        _add_channel_member(db, channel_id, user_id)
        db.commit()
    elif existing.closed_at is not None:
        existing.closed_at = None
        db.commit()


def _require_group_dm(db: Session, channel_id: int) -> Channel:
    """Resolve a live group-DM channel or 404."""
    channel = db.get(Channel, channel_id)
    if channel is None or channel.type != "group_dm" or channel.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Group DM not found."
        )
    return channel


@dm_channels_router.delete(
    "/channels/{channel_id}/recipients/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Remove a recipient from a group DM",
    description=(
        "Discord-shaped `DELETE /channels/{channel_id}/recipients/{user_id}` — "
        "removes `user_id` from the group DM ('Remove From Group'). Only the "
        "group **owner** may remove other members.\n\n"
        "**Side effects:** deletes the target's `channel_members` row. "
        "**Errors:** `404` if the channel is not a live group DM or the target is "
        "not a member; `403` if the current user is not the owner; `400` if the "
        "owner tries to remove themselves (transfer ownership or leave instead)."
    ),
    responses={
        204: {"description": "Recipient removed."},
        400: {"description": "Owner cannot remove themselves.", "model": ErrorResponse},
        403: {"description": "Only the group owner may remove members.", "model": ErrorResponse},
        404: {"description": "Channel or membership not found.", "model": ErrorResponse},
    },
)
def remove_group_dm_recipient(
    channel_id: int, user_id: int, db: Session = DbSession
) -> None:
    me = settings.current_user_id
    channel = _require_group_dm(db, channel_id)
    actor_membership = db.get(ChannelMember, (channel_id, me))
    if actor_membership is None or actor_membership.closed_at is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not an active member of this group DM.",
        )
    if channel.owner_id != me:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the group owner may remove members.",
        )
    if user_id == me:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Owner cannot remove themselves; transfer ownership or leave the group.",
        )
    membership = db.get(ChannelMember, (channel_id, user_id))
    if membership is None or membership.closed_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Member not found in group."
        )
    db.delete(membership)
    db.commit()


class GroupDMOwnerUpdate(OrmModel):
    """Body for `PATCH /channels/{channel_id}/owner` — transfer group-DM ownership."""

    owner_id: int = Field(
        ...,
        ge=1,
        description=(
            "User id of the member to make the new group owner ('Make Group "
            "Owner'). Must be an existing member of the group."
        ),
        examples=[11],
    )


@dm_channels_router.patch(
    "/channels/{channel_id}/owner",
    response_model=DMChannelResponse,
    summary="Transfer group-DM ownership",
    description=(
        "Transfers ownership of the group DM to another member ('Make Group "
        "Owner'). Only the current owner may transfer.\n\n"
        "**Side effects:** updates `channels.owner_id`. **Errors:** `404` if the "
        "channel is not a live group DM; `403` if the current user is not the "
        "owner; `404` if the target is not a member of the group."
    ),
    response_description="The updated group-DM channel with the new `owner_id`.",
    responses={
        200: {"description": "Ownership transferred."},
        403: {"description": "Only the current owner may transfer ownership.", "model": ErrorResponse},
        404: {"description": "Channel or target member not found.", "model": ErrorResponse},
    },
)
def transfer_group_dm_owner(
    channel_id: int, payload: GroupDMOwnerUpdate, db: Session = DbSession
) -> DMChannelResponse:
    me = settings.current_user_id
    channel = _require_group_dm(db, channel_id)
    if channel.owner_id != me:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the current owner may transfer ownership.",
        )
    actor_membership = db.get(ChannelMember, (channel_id, me))
    if actor_membership is None or actor_membership.closed_at is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not an active member of this group DM.",
        )
    target_membership = db.get(ChannelMember, (channel_id, payload.owner_id))
    if target_membership is None or target_membership.closed_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target user is not a member of this group.",
        )
    channel.owner_id = payload.owner_id
    db.commit()
    db.refresh(channel)
    # Recompute the recipient list (everyone except the current user) for the
    # response, mirroring the create/update serialization. Exclude members who
    # have left (`closed_at` set) so the transfer response doesn't leak stale
    # recipients the client would render as still present.
    recipient_ids = [
        m.user_id
        for m in db.execute(
            select(ChannelMember).where(
                ChannelMember.channel_id == channel_id,
                ChannelMember.user_id != me,
                ChannelMember.closed_at.is_(None),
            )
        ).scalars()
    ]
    return _serialize_dm(
        channel,
        recipient_ids,
        recipient_is_friend=True,
        recipient_shares_server=True,
        recipient_relationship="friend",
    )
