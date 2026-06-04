"""Poll endpoints — polls are embedded in a message."""

from __future__ import annotations

from datetime import datetime, timedelta

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api._serialize import serialize_message
from app.api.deps import DbSession
from app.config import settings
from app.models.channels import Channel
from app.models.messages import Message
from app.models.polls import Poll, PollAnswer, PollVote
from app.schemas.common import ErrorResponse
from app.schemas.messages import MessageResponse, PollCreate

router = APIRouter(tags=["Polls"])


def _get_channel_or_404(db: Session, channel_id: int) -> Channel:
    channel = db.get(Channel, channel_id)
    if channel is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Channel not found."
        )
    return channel


def _get_poll_or_404(db: Session, poll_id: int) -> Poll:
    poll = db.get(Poll, poll_id)
    if poll is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Poll not found."
        )
    return poll


@router.post(
    "/channels/{channel_id}/polls",
    response_model=MessageResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a poll",
    description=(
        "**Business Context:** Creates a poll, which Discord models as a message "
        "carrying a poll object. Posts a message in the channel and attaches the "
        "poll + its 1–10 answers.\n\n"
        "**Side Effects:** Inserts a `messages` row, a `polls` row, and one "
        "`poll_answers` row per option. `expires_at` = now + `duration_hours`."
    ),
    response_description="The created message with its embedded poll.",
    responses={
        201: {"description": "Poll created."},
        404: {"description": "Channel not found.", "model": ErrorResponse},
        422: {"description": "Invalid body.", "model": ErrorResponse},
    },
)
def create_poll(
    channel_id: int, payload: PollCreate, db: Session = DbSession
) -> MessageResponse:
    _get_channel_or_404(db, channel_id)
    msg = Message(
        channel_id=channel_id,
        user_id=settings.current_user_id,
        content=None,
        message_type="default",
    )
    db.add(msg)
    db.flush()
    poll = Poll(
        message_id=msg.message_id,
        question_text=payload.question,
        allow_multiselect=int(payload.allow_multiselect),
        expires_at=datetime.utcnow() + timedelta(hours=payload.duration_hours),
    )
    db.add(poll)
    db.flush()
    for i, ans in enumerate(payload.answers, start=1):
        db.add(
            PollAnswer(
                poll_id=poll.poll_id,
                ordinal=i,
                text=ans.text,
                emoji=ans.emoji,
            )
        )
    db.commit()
    db.refresh(msg)
    return serialize_message(db, msg, settings.current_user_id)


@router.put(
    "/channels/{channel_id}/polls/{poll_id}/answers/{answer_id}/@me",
    response_model=MessageResponse,
    summary="Vote on a poll answer",
    description=(
        "**Business Context:** Casts the current user's vote for an answer. On a "
        "single-select poll this replaces any previous vote; on a multiselect poll "
        "it adds to the selection.\n\n"
        "**Side Effects:** Inserts a `poll_votes` row (removes prior votes first if "
        "single-select). Rejects votes after `expires_at`."
    ),
    response_description="The poll's message with updated tallies.",
    responses={
        200: {"description": "Vote recorded."},
        403: {"description": "Poll has ended.", "model": ErrorResponse},
        404: {"description": "Poll or answer not found.", "model": ErrorResponse},
    },
)
def vote_poll(
    channel_id: int, poll_id: int, answer_id: int, db: Session = DbSession
) -> MessageResponse:
    poll = _get_poll_or_404(db, poll_id)
    if datetime.utcnow() >= poll.expires_at or poll.is_finalized:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="This poll has ended."
        )
    answer = db.get(PollAnswer, answer_id)
    if answer is None or answer.poll_id != poll_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Answer not found."
        )
    me = settings.current_user_id
    if not poll.allow_multiselect:
        for v in db.execute(
            select(PollVote).where(PollVote.poll_id == poll_id, PollVote.user_id == me)
        ).scalars():
            db.delete(v)
    existing = db.get(PollVote, (poll_id, answer_id, me))
    if existing is None:
        db.add(PollVote(poll_id=poll_id, answer_id=answer_id, user_id=me))
    db.commit()
    msg = db.get(Message, poll.message_id)
    assert msg is not None
    return serialize_message(db, msg, me)


@router.delete(
    "/channels/{channel_id}/polls/{poll_id}/answers/{answer_id}/@me",
    response_model=MessageResponse,
    summary="Remove a poll vote",
    description="Removes the current user's vote for the given answer.",
    response_description="The poll's message with updated tallies.",
    responses={
        200: {"description": "Vote removed."},
        404: {"description": "Poll or answer not found.", "model": ErrorResponse},
    },
)
def remove_vote(
    channel_id: int, poll_id: int, answer_id: int, db: Session = DbSession
) -> MessageResponse:
    poll = _get_poll_or_404(db, poll_id)
    me = settings.current_user_id
    existing = db.get(PollVote, (poll_id, answer_id, me))
    if existing is not None:
        db.delete(existing)
        db.commit()
    msg = db.get(Message, poll.message_id)
    assert msg is not None
    return serialize_message(db, msg, me)
