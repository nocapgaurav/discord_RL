"""Pydantic schemas for messages, attachments, references, and polls."""

from __future__ import annotations

from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field

from app.schemas.common import OrmModel


class AttachmentInput(BaseModel):
    """A previously-uploaded file's metadata, attached when sending a message."""

    file_url: str = Field(..., description="Local media URL from the upload endpoint.", examples=["/api/media/abc.png"])
    file_name: Optional[str] = Field(default=None, max_length=255)
    file_size: Optional[int] = Field(default=None, ge=0)
    mime_type: Optional[str] = Field(default=None, max_length=128)
    width: Optional[int] = Field(default=None, ge=0)
    height: Optional[int] = Field(default=None, ge=0)
    is_spoiler: bool = Field(
        default=False,
        description="If true, the attachment renders blurred until clicked (spoiler).",
    )
    description: Optional[str] = Field(
        default=None,
        max_length=1024,
        description="Alt text describing the attachment for accessibility.",
        examples=["A screenshot of the settings page"],
    )


class MessageCreate(BaseModel):
    """Body for `POST /api/channels/{id}/messages`."""

    content: Optional[str] = Field(
        default=None,
        max_length=4000,
        description="Markdown message body. Up to 2000 chars free, 4000 with Nitro.",
        examples=["Hello **world**!"],
    )
    reply_to_message_id: Optional[int] = Field(
        default=None, ge=1, description="If set, posts as a reply to this message."
    )
    forward_message_id: Optional[int] = Field(
        default=None,
        ge=1,
        description="If set, forwards this message (snapshot copied) into the channel.",
    )
    forward_channel_id: Optional[int] = Field(
        default=None, ge=1, description="Source channel of the forwarded message."
    )
    attachments: Optional[List[AttachmentInput]] = Field(
        default=None,
        description="Metadata of already-uploaded files (from POST .../attachments) to attach.",
    )
    tts: bool = Field(default=False, description="Text-to-speech flag.")


class MessageUpdate(BaseModel):
    """Body for `PATCH /api/channels/{id}/messages/{mid}`."""

    content: Optional[str] = Field(default=None, max_length=4000)


class MessageAuthor(OrmModel):
    """Embedded message author (subset of the user row)."""

    user_id: int = Field(..., description="Author user id.", examples=[1])
    username: str = Field(..., description="Unique username.", examples=["aryan"])
    display_name: Optional[str] = Field(default=None, description="Display name, if set.")
    avatar_url: Optional[str] = Field(default=None, description="Avatar image URL.")
    color: Optional[str] = Field(
        default=None,
        description="Hex color (#RRGGBB) of the author's highest colored role in this guild, or null.",
        examples=["#f23f43"],
    )
    nickname: Optional[str] = Field(
        default=None,
        description=(
            "The author's per-server nickname in this guild, or null when unset / "
            "in a DM. Takes precedence over display_name when rendering the author."
        ),
        examples=["Big Boss", None],
    )


class AttachmentResponse(OrmModel):
    """A file/image attached to a message."""

    attachment_id: int
    file_url: str = Field(..., description="Local URL under /api/media.", examples=["/api/media/abc.png"])
    file_name: Optional[str] = None
    file_size: Optional[int] = None
    mime_type: Optional[str] = None
    width: Optional[int] = None
    height: Optional[int] = None
    is_spoiler: bool = Field(default=False, description="Whether the attachment is a spoiler.")
    is_mature: bool = Field(
        default=False,
        description=(
            "Classifier flag for sexually-explicit / mature imagery. The client "
            "applies the user's Content & Social → 'Mature Sexual Media' "
            "preference (Show / Blur / Block, per DMs-from-friends / DMs-from-"
            "others / server-channels) to decide how to render."
        ),
        examples=[False, True],
    )
    is_graphic: bool = Field(
        default=False,
        description=(
            "Classifier flag for graphic-violence / gore imagery. The client "
            "applies the user's Content & Social → 'Graphic Media' preference."
        ),
        examples=[False, True],
    )
    description: Optional[str] = Field(default=None, description="Alt text, if provided.")


class ReactionGroup(BaseModel):
    """Aggregated reaction: one row per distinct emoji with a count + `me` flag."""

    emoji: Optional[str] = Field(default=None, description="Unicode emoji char, or null for custom.")
    custom_emoji_id: Optional[int] = Field(default=None, description="Custom emoji id, if custom.")
    count: int = Field(..., description="Number of users who reacted with this emoji.", examples=[3])
    me: bool = Field(..., description="Whether the current user reacted with this emoji.")


class ReferencedMessage(BaseModel):
    """The reply target / forwarded snapshot shown above a message.

    `ref_type` is one of:
      - `reply`   — normal reply (shows the "Replying to X: <content>" header).
      - `forward` — forwarded snapshot.
      - `wave`   — sticker sent via Wave-to-say-hi on a `user_join` row.
                   Rendered as an L-shape connector to the join row, not a reply header.
    """

    ref_type: Literal["reply", "forward", "wave"] = Field(
        ...,
        description="`reply`, `forward`, or `wave`.",
        examples=["reply"],
    )
    message_id: Optional[int] = Field(default=None, description="Referenced message id (if still resolvable).")
    channel_id: Optional[int] = Field(default=None, description="Source channel id.")
    channel_name: Optional[str] = Field(
        default=None,
        description="Source channel name — used in the forwarded card's footer.",
        examples=["general"],
    )
    server_id: Optional[int] = Field(
        default=None,
        description="Source guild id — used to route to the source on footer click.",
        examples=[42],
    )
    server_name: Optional[str] = Field(
        default=None,
        description="Source guild name — shown in the forwarded card's footer when forwarding across guilds.",
        examples=["My Server"],
    )
    author: Optional[MessageAuthor] = Field(default=None, description="Referenced/snapshot author.")
    content: Optional[str] = Field(
        default=None,
        description="Referenced/snapshot content.",
        examples=["Hey, can you check this?"],
    )
    created_at: Optional[datetime] = Field(
        default=None,
        description="Timestamp of the referenced source message (UTC) — used by the forwarded card's footer.",
        examples=["2024-01-15T10:30:00Z"],
    )
    attachments: List[AttachmentResponse] = Field(
        default_factory=list,
        description=(
            "Attachments belonging to the referenced source message. Populated "
            "for `forward` refs so the forwarded card can render the original "
            "image / file / sticker inline (Discord embeds the source content "
            "verbatim, not just a text snapshot). Empty for `reply` / `wave`."
        ),
        examples=[[]],
    )


class PollAnswerResponse(BaseModel):
    """One poll option with its tally."""

    answer_id: int
    ordinal: int = Field(..., description="1-based display order.", examples=[1])
    text: str = Field(..., description="Answer label.", examples=["Yes"])
    emoji: Optional[str] = Field(default=None, description="Leading emoji, if any.")
    count: int = Field(..., description="Votes for this answer.", examples=[2])
    me_voted: bool = Field(..., description="Whether the current user picked this answer.")


class PollResponse(BaseModel):
    """A poll embedded in a message."""

    poll_id: int
    question_text: str = Field(..., description="The poll question.", examples=["Lunch?"])
    allow_multiselect: bool = Field(..., description="Whether multiple answers are allowed.")
    expires_at: datetime = Field(..., description="When voting closes (UTC).")
    is_finalized: bool = Field(..., description="Whether the poll has ended.")
    total_votes: int = Field(..., description="Total votes cast across all answers.")
    answers: List[PollAnswerResponse] = Field(..., description="Answers in display order.")


class ThreadLastMessage(BaseModel):
    """Preview of a thread's most recent message, for the inline starter card."""

    author: str = Field(..., description="Display name of the last message's author.", examples=["aryan"])
    content: str = Field(..., description="Last message body (may be empty for attachment-only).", examples=["hey"])


class ThreadInfo(BaseModel):
    """Lightweight thread summary attached to its starter message."""

    channel_id: int = Field(..., description="Thread channel id.")
    name: Optional[str] = Field(default=None, description="Thread name.")
    message_count: int = Field(..., description="Non-deleted messages in the thread.")
    last_message: Optional[ThreadLastMessage] = Field(
        default=None, description="Most recent thread message, or null when the thread is empty."
    )


class WaveSticker(BaseModel):
    """The Discord-style sticker preview shown on a join row's
    "Wave to say hi!" button. Clicking the button sends *this exact sticker*.
    Only populated for ``message_type == "user_join"`` rows."""

    id: str = Field(..., description="Sticker id from the baked catalog.", examples=["749051341325729913"])
    name: str = Field(..., description="Sticker display name.", examples=["Wave"])
    format: str = Field(..., description="Sticker format (lottie / png / apng / gif).", examples=["lottie"])
    asset: str = Field(..., description="Local asset path under /stickers.", examples=["/stickers/749051341325729913.json"])


class JoinNotice(BaseModel):
    """The rotating "X just joined" copy + Wave-sticker preview for a
    ``user_join`` system message. ``text`` already substitutes the author's
    display name (``{name}`` resolved server-side), so the client can render it
    as-is."""

    text: str = Field(..., description="The fully-resolved join line, e.g. 'Hydra just slid into the server.'", examples=["Hydra just slid into the server."])
    wave_sticker: WaveSticker = Field(..., description="Sticker to preview and send on click.")


class PollResultAnswer(BaseModel):
    """A poll answer snapshot inside ``MessageResponse.poll_result``."""

    answer_id: int = Field(..., ge=1, description="Answer id.", examples=[1])
    ordinal: int = Field(..., ge=1, description="1-based display order.", examples=[1])
    text: str = Field(..., min_length=1, max_length=55, description="Answer text.", examples=["good"])
    emoji: Optional[str] = Field(default=None, max_length=64, description="Leading emoji, if any.", examples=["🔥"])
    count: int = Field(..., ge=0, description="Votes cast for this answer.", examples=[3])


class PollResultSnapshot(BaseModel):
    """Snapshot of the closed poll, attached to a ``poll_result`` system
    message. Carries everything the frontend needs to render the
    "<author>'s poll <Q> has closed." card without re-fetching the original
    poll row."""

    poll_id: int = Field(..., description="Original poll id (for the View Poll deep-link).")
    poll_message_id: int = Field(..., description="The original poll's message id.")
    question_text: str = Field(..., description="The poll question.", examples=["Lunch?"])
    total_votes: int = Field(..., description="Total votes cast.", examples=[3])
    winning_answer: Optional[PollResultAnswer] = Field(
        default=None,
        description="The winning answer, or null if the poll closed with zero votes.",
    )
    winning_pct: int = Field(
        default=0,
        ge=0,
        le=100,
        description="Winning answer's vote share, rounded to nearest integer percent.",
        examples=[100],
    )


class MessageResponse(OrmModel):
    """A fully-hydrated message for the channel feed."""

    message_id: int
    channel_id: int
    user_id: int
    content: Optional[str] = None
    message_type: str
    reply_to_message_id: Optional[int] = None
    is_pinned: int
    flags: int
    mentions_everyone: int
    created_at: datetime
    edited_at: Optional[datetime] = None
    deleted_at: Optional[datetime] = None
    # Hydrated relations (populated by the serializer, not raw ORM columns).
    author: Optional[MessageAuthor] = None
    attachments: List[AttachmentResponse] = Field(default_factory=list)
    reactions: List[ReactionGroup] = Field(default_factory=list)
    referenced_message: Optional[ReferencedMessage] = None
    poll: Optional[PollResponse] = None
    thread: Optional[ThreadInfo] = None
    # Populated only for system messages of the matching type.
    join_notice: Optional[JoinNotice] = Field(
        default=None,
        description="Resolved copy + sticker preview for `user_join` rows.",
    )
    poll_result: Optional[PollResultSnapshot] = Field(
        default=None,
        description="Closed-poll snapshot for `poll_result` rows.",
    )


class PollAnswerCreate(BaseModel):
    """One answer when creating a poll."""

    text: str = Field(..., min_length=1, max_length=55, description="Answer label.", examples=["Yes"])
    emoji: Optional[str] = Field(default=None, max_length=64, description="Optional leading emoji.")


class PollCreate(BaseModel):
    """Body for `POST /api/channels/{id}/polls`."""

    question: str = Field(..., min_length=1, max_length=300, description="Poll question.", examples=["Lunch?"])
    answers: List[PollAnswerCreate] = Field(
        ..., min_length=1, max_length=10, description="1–10 answer options."
    )
    duration_hours: int = Field(
        default=24, ge=1, le=768, description="Hours until the poll closes (max 32 days).", examples=[24]
    )
    allow_multiselect: bool = Field(default=False, description="Allow multiple selections.")


class AttachmentUploadResponse(BaseModel):
    """Returned after uploading a file, before it is attached to a message."""

    file_url: str = Field(..., description="Local media URL to pass back in the message body.")
    file_name: Optional[str] = None
    file_size: Optional[int] = None
    mime_type: Optional[str] = None
    width: Optional[int] = None
    height: Optional[int] = None
