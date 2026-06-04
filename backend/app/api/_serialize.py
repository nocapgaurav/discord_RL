"""Batch hydration of messages into rich `MessageResponse` objects.

All related rows (authors, attachments, reactions, references, polls, threads)
are loaded with one query per relation across the whole message page, so a feed
of N messages costs a constant number of queries rather than O(N).
"""

from __future__ import annotations

from typing import Dict, List, Literal, Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.channels import Channel
from app.models.messages import Message, MessageAttachment, MessageReference
from app.models.polls import Poll, PollAnswer, PollVote
from app.models.rbac import Role, UserRole
from app.models.reactions import Reaction
from app.models.servers import Server, ServerMember
from app.models.threads import ThreadMetadata
from app.models.users import User
from app.schemas.messages import (
    AttachmentResponse,
    JoinNotice,
    MessageAuthor,
    MessageResponse,
    PollAnswerResponse,
    PollResponse,
    PollResultAnswer,
    PollResultSnapshot,
    ReactionGroup,
    ReferencedMessage,
    ThreadInfo,
    ThreadLastMessage,
    WaveSticker,
)
from app.services.system_messages import pick_join_copy, pick_wave_sticker


def _author(
    u: Optional[User],
    colors: Optional[Dict[int, str]] = None,
    nicknames: Optional[Dict[int, str]] = None,
) -> Optional[MessageAuthor]:
    if u is None:
        return None
    return MessageAuthor(
        user_id=u.user_id,
        username=u.username,
        display_name=u.display_name,
        avatar_url=u.avatar_url,
        color=(colors or {}).get(u.user_id),
        nickname=(nicknames or {}).get(u.user_id),
    )


def serialize_messages(
    db: Session, msgs: List[Message], me: int
) -> List[MessageResponse]:
    """Hydrate a list of Message rows into rich response objects."""

    if not msgs:
        return []

    ids = [m.message_id for m in msgs]

    # ── Attachments ──────────────────────────────────────────────────────
    attachments: Dict[int, List[AttachmentResponse]] = {}
    for a in db.execute(
        select(MessageAttachment).where(MessageAttachment.message_id.in_(ids))
    ).scalars():
        attachments.setdefault(a.message_id, []).append(AttachmentResponse.model_validate(a))

    # ── Reactions (grouped by emoji, with `me`) ──────────────────────────
    reactions: Dict[int, Dict[tuple, ReactionGroup]] = {}
    for r in db.execute(
        select(Reaction).where(Reaction.message_id.in_(ids))
    ).scalars():
        key = (r.unicode_emoji, r.custom_emoji_id)
        groups = reactions.setdefault(r.message_id, {})
        grp = groups.get(key)
        if grp is None:
            groups[key] = ReactionGroup(
                emoji=r.unicode_emoji,
                custom_emoji_id=r.custom_emoji_id,
                count=1,
                me=(r.user_id == me),
            )
        else:
            grp.count += 1
            if r.user_id == me:
                grp.me = True

    # ── Forward references ───────────────────────────────────────────────
    forwards: Dict[int, MessageReference] = {
        ref.message_id: ref
        for ref in db.execute(
            select(MessageReference).where(
                MessageReference.message_id.in_(ids),
                MessageReference.ref_type == "forward",
            )
        ).scalars()
    }

    # Attachments belonging to the source messages each forward points at —
    # Discord's forwarded card renders the original's images / files / stickers
    # verbatim, not just a text snapshot. We batch-load them here so the
    # ReferencedMessage we hand back to the client carries the full embed.
    forward_src_ids = [
        f.ref_message_id for f in forwards.values() if f.ref_message_id is not None
    ]
    forward_src_attachments: Dict[int, List[AttachmentResponse]] = {}
    if forward_src_ids:
        for a in db.execute(
            select(MessageAttachment).where(
                MessageAttachment.message_id.in_(forward_src_ids)
            )
        ).scalars():
            forward_src_attachments.setdefault(a.message_id, []).append(
                AttachmentResponse.model_validate(a)
            )

    # Source channel + guild names for each forward's footer link. The
    # forwarded card shows the channel name when same-guild, the guild name
    # when cross-guild — the frontend decides which to display, so we hand
    # back both. Batched lookups keep the page-level query count constant.
    forward_channel_ids = {
        f.ref_channel_id for f in forwards.values() if f.ref_channel_id is not None
    }
    forward_server_ids = {
        f.ref_server_id for f in forwards.values() if f.ref_server_id is not None
    }
    channel_names: Dict[int, str] = {}
    if forward_channel_ids:
        for fwd_ch in db.execute(
            select(Channel).where(Channel.channel_id.in_(forward_channel_ids))
        ).scalars():
            if fwd_ch.name is not None:
                channel_names[fwd_ch.channel_id] = fwd_ch.name
    server_names: Dict[int, str] = {}
    if forward_server_ids:
        for fwd_srv in db.execute(
            select(Server).where(Server.server_id.in_(forward_server_ids))
        ).scalars():
            server_names[fwd_srv.server_id] = fwd_srv.name

    # ── Reply targets (referenced message content + author) ──────────────
    reply_target_ids = [m.reply_to_message_id for m in msgs if m.reply_to_message_id]
    reply_targets: Dict[int, Message] = {}
    if reply_target_ids:
        reply_targets = {
            t.message_id: t
            for t in db.execute(
                select(Message).where(Message.message_id.in_(reply_target_ids))
            ).scalars()
        }

    # ── Polls (+ answers + vote tallies) ─────────────────────────────────
    polls: Dict[int, PollResponse] = {}
    poll_rows = list(
        db.execute(select(Poll).where(Poll.message_id.in_(ids))).scalars()
    )
    if poll_rows:
        poll_ids = [p.poll_id for p in poll_rows]
        answers_by_poll: Dict[int, List[PollAnswer]] = {}
        for ans in db.execute(
            select(PollAnswer).where(PollAnswer.poll_id.in_(poll_ids)).order_by(PollAnswer.ordinal)
        ).scalars():
            answers_by_poll.setdefault(ans.poll_id, []).append(ans)
        # vote tallies per answer + which answers `me` picked
        vote_count: Dict[int, int] = {}
        me_answers: set[int] = set()
        for v in db.execute(
            select(PollVote).where(PollVote.poll_id.in_(poll_ids))
        ).scalars():
            vote_count[v.answer_id] = vote_count.get(v.answer_id, 0) + 1
            if v.user_id == me:
                me_answers.add(v.answer_id)
        for p in poll_rows:
            ans_list = answers_by_poll.get(p.poll_id, [])
            polls[p.message_id] = PollResponse(
                poll_id=p.poll_id,
                question_text=p.question_text,
                allow_multiselect=bool(p.allow_multiselect),
                expires_at=p.expires_at,
                is_finalized=bool(p.is_finalized),
                total_votes=sum(vote_count.get(a.answer_id, 0) for a in ans_list),
                answers=[
                    PollAnswerResponse(
                        answer_id=a.answer_id,
                        ordinal=a.ordinal,
                        text=a.text,
                        emoji=a.emoji,
                        count=vote_count.get(a.answer_id, 0),
                        me_voted=a.answer_id in me_answers,
                    )
                    for a in ans_list
                ],
            )

    # ── Poll result snapshots (for poll_result system messages) ─────────
    # poll_result rows carry reply_to_message_id = original poll's message_id;
    # we look up the closed Poll + its answers + vote tallies to embed a
    # snapshot the client renders as "X's poll <Q> has closed." with the
    # winning answer card. Constant-query for the whole page.
    poll_result_snapshots: Dict[int, PollResultSnapshot] = {}
    pr_ref_ids = [
        m.reply_to_message_id
        for m in msgs
        if m.message_type == "poll_result" and m.reply_to_message_id is not None
    ]
    if pr_ref_ids:
        pr_polls = list(
            db.execute(
                select(Poll).where(Poll.message_id.in_(pr_ref_ids))
            ).scalars()
        )
        if pr_polls:
            pr_poll_ids = [p.poll_id for p in pr_polls]
            pr_answers: Dict[int, List[PollAnswer]] = {}
            for ans in db.execute(
                select(PollAnswer)
                .where(PollAnswer.poll_id.in_(pr_poll_ids))
                .order_by(PollAnswer.ordinal)
            ).scalars():
                pr_answers.setdefault(ans.poll_id, []).append(ans)
            pr_counts: Dict[int, Dict[int, int]] = {}
            for v in db.execute(
                select(PollVote).where(PollVote.poll_id.in_(pr_poll_ids))
            ).scalars():
                bucket = pr_counts.setdefault(v.poll_id, {})
                bucket[v.answer_id] = bucket.get(v.answer_id, 0) + 1
            for p in pr_polls:
                p_answers = pr_answers.get(p.poll_id, [])
                p_counts = pr_counts.get(p.poll_id, {})
                p_total = sum(p_counts.values())
                # On a tie, lowest ordinal wins — matches finalize_expired_polls.
                best: Optional[PollAnswer] = None
                best_n = -1
                for pr_ans in p_answers:
                    n = p_counts.get(pr_ans.answer_id, 0)
                    if n > best_n:
                        best, best_n = pr_ans, n
                winning = (
                    PollResultAnswer(
                        answer_id=best.answer_id,
                        ordinal=best.ordinal,
                        text=best.text,
                        emoji=best.emoji,
                        count=best_n,
                    )
                    if best is not None and p_total > 0
                    else None
                )
                pct = round(best_n / p_total * 100) if p_total > 0 else 0
                poll_result_snapshots[p.message_id] = PollResultSnapshot(
                    poll_id=p.poll_id,
                    poll_message_id=p.message_id,
                    question_text=p.question_text,
                    total_votes=p_total,
                    winning_answer=winning,
                    winning_pct=pct,
                )

    # ── Threads started from these messages ──────────────────────────────
    threads: Dict[int, ThreadInfo] = {}
    thread_rows = list(
        db.execute(
            select(ThreadMetadata).where(ThreadMetadata.starter_message_id.in_(ids))
        ).scalars()
    )
    if thread_rows:
        thread_channel_ids = [t.channel_id for t in thread_rows]
        # Exclude soft-deleted thread channels so a deleted thread's chip no
        # longer renders under its starter message in the parent channel.
        thread_channels = {
            c.channel_id: c
            for c in db.execute(
                select(Channel).where(
                    Channel.channel_id.in_(thread_channel_ids),
                    Channel.deleted_at.is_(None),
                )
            ).scalars()
        }
        # Count + latest message per thread channel via aggregates (served by the
        # idx_msg_channel_active covering index — avoids scanning deep threads).
        counts: Dict[int, int] = {
            cid: cnt
            for cid, cnt in db.execute(
                select(Message.channel_id, func.count())
                .where(
                    Message.channel_id.in_(thread_channel_ids),
                    Message.deleted_at.is_(None),
                )
                .group_by(Message.channel_id)
            ).all()
        }
        latest_ids = [
            mid
            for (mid,) in db.execute(
                select(func.max(Message.message_id))
                .where(
                    Message.channel_id.in_(thread_channel_ids),
                    Message.deleted_at.is_(None),
                )
                .group_by(Message.channel_id)
            ).all()
            if mid is not None
        ]
        latest: Dict[int, Message] = {}
        if latest_ids:
            for msg in db.execute(
                select(Message).where(Message.message_id.in_(latest_ids))
            ).scalars():
                latest[msg.channel_id] = msg
        latest_author_ids = {m.user_id for m in latest.values()}
        thread_authors = (
            {
                u.user_id: u
                for u in db.execute(
                    select(User).where(User.user_id.in_(latest_author_ids))
                ).scalars()
            }
            if latest_author_ids
            else {}
        )
        for t in thread_rows:
            if t.starter_message_id is None:
                continue
            ch = thread_channels.get(t.channel_id)
            if ch is None:
                # Thread channel was soft-deleted — drop its starter-message chip.
                continue
            lm = latest.get(t.channel_id)
            last_message = None
            if lm is not None:
                au = thread_authors.get(lm.user_id)
                last_message = ThreadLastMessage(
                    author=(au.display_name or au.username) if au else "Unknown",
                    content=lm.content or "",
                )
            threads[t.starter_message_id] = ThreadInfo(
                channel_id=t.channel_id,
                name=ch.name if ch else None,
                message_count=counts.get(t.channel_id, 0),
                last_message=last_message,
            )

    # ── Authors (message authors + reply/forward snapshot authors) ───────
    author_ids = {m.user_id for m in msgs}
    author_ids |= {t.user_id for t in reply_targets.values()}
    author_ids |= {ref.snapshot_author_id for ref in forwards.values() if ref.snapshot_author_id}
    authors = {
        u.user_id: u
        for u in db.execute(select(User).where(User.user_id.in_(author_ids))).scalars()
    }

    # ── Role colors (highest-positioned colored role per author in this guild) ──
    colors: Dict[int, str] = {}
    ch0 = db.get(Channel, msgs[0].channel_id) if msgs else None
    guild_id = ch0.server_id if ch0 else None
    if guild_id is not None and author_ids:
        rows = db.execute(
            select(UserRole.user_id, Role.color)
            .join(Role, Role.role_id == UserRole.role_id)
            .where(
                UserRole.server_id == guild_id,
                UserRole.user_id.in_(author_ids),
                Role.color != 0,
            )
            .order_by(Role.position.desc())
        ).all()
        for uid, color_int in rows:
            if uid not in colors:  # first row per user = highest-positioned role
                colors[uid] = f"#{color_int & 0xFFFFFF:06x}"

    # ── Per-server nicknames (so message authors show the guild nick, not just
    #    the global display name) — one batched query, no N+1. ──
    nicknames: Dict[int, str] = {}
    if guild_id is not None and author_ids:
        nick_rows = db.execute(
            select(ServerMember.user_id, ServerMember.nickname).where(
                ServerMember.server_id == guild_id,
                ServerMember.user_id.in_(author_ids),
                ServerMember.nickname.is_not(None),
            )
        ).all()
        for uid, nick in nick_rows:
            if nick:
                nicknames[uid] = nick

    # ── Assemble ─────────────────────────────────────────────────────────
    out: List[MessageResponse] = []
    for m in msgs:
        ref: Optional[ReferencedMessage] = None
        # poll_result reuses reply_to_message_id to point at the original poll
        # message — but the UI renders the closed-poll card instead of a reply
        # header, so we skip the reference here.
        if (
            m.message_type != "poll_result"
            and m.reply_to_message_id
            and m.reply_to_message_id in reply_targets
        ):
            target = reply_targets[m.reply_to_message_id]
            # A sticker sent via Wave-to-say-hi on a `user_join` row carries
            # `reply_to_message_id` = the join row's id, so the frontend can
            # render a Discord-style reply mini-header (┌-connector + green
            # arrow + "<name> is here." line) above the sticker. We resolve
            # the join copy here (deterministic on user_id/server_id/joined_at)
            # and pass it as `content` so the frontend doesn't need access to
            # the picker. ref_type="wave" signals the mini-header layout.
            ref_type: Literal["reply", "forward", "wave"]
            if target.message_type == "user_join":
                ref_type = "wave"
                target_au = authors.get(target.user_id)
                target_name = (
                    (target_au.display_name or target_au.username)
                    if target_au is not None
                    else "Someone"
                )
                if guild_id is not None:
                    tmpl = pick_join_copy(target.user_id, guild_id, target.created_at)
                    ref_content: Optional[str] = tmpl["text"].format(name=target_name)
                else:
                    ref_content = f"{target_name} joined the server."
            else:
                ref_type = "reply"
                ref_content = target.content
            ref = ReferencedMessage(
                ref_type=ref_type,
                message_id=target.message_id,
                channel_id=target.channel_id,
                author=_author(authors.get(target.user_id), colors, nicknames),
                content=ref_content,
            )
        elif m.message_id in forwards:
            fwd = forwards[m.message_id]
            ref = ReferencedMessage(
                ref_type="forward",
                message_id=fwd.ref_message_id,
                channel_id=fwd.ref_channel_id,
                channel_name=(
                    channel_names.get(fwd.ref_channel_id)
                    if fwd.ref_channel_id is not None
                    else None
                ),
                server_id=fwd.ref_server_id,
                server_name=(
                    server_names.get(fwd.ref_server_id)
                    if fwd.ref_server_id is not None
                    else None
                ),
                author=_author(authors.get(fwd.snapshot_author_id), colors, nicknames) if fwd.snapshot_author_id else None,
                content=fwd.snapshot_content,
                created_at=fwd.snapshot_created_at,
                attachments=(
                    forward_src_attachments.get(fwd.ref_message_id, [])
                    if fwd.ref_message_id is not None
                    else []
                ),
            )

        # System-message extras: resolved copy + sticker preview for user_join,
        # closed-poll snapshot for poll_result. Both are scoped to the matching
        # message_type so the field is null on every other row.
        join_notice: Optional[JoinNotice] = None
        if m.message_type == "user_join" and guild_id is not None:
            au = authors.get(m.user_id)
            display_name = (au.display_name or au.username) if au is not None else "Someone"
            tmpl = pick_join_copy(m.user_id, guild_id, m.created_at)
            sticker = pick_wave_sticker(m.user_id, guild_id)
            join_notice = JoinNotice(
                text=tmpl["text"].format(name=display_name),
                wave_sticker=WaveSticker(**sticker),
            )

        poll_result_snap: Optional[PollResultSnapshot] = None
        if m.message_type == "poll_result" and m.reply_to_message_id is not None:
            poll_result_snap = poll_result_snapshots.get(m.reply_to_message_id)

        out.append(
            MessageResponse(
                message_id=m.message_id,
                channel_id=m.channel_id,
                user_id=m.user_id,
                content=m.content,
                message_type=m.message_type,
                reply_to_message_id=m.reply_to_message_id,
                is_pinned=m.is_pinned,
                flags=m.flags,
                mentions_everyone=m.mentions_everyone,
                created_at=m.created_at,
                edited_at=m.edited_at,
                deleted_at=m.deleted_at,
                author=_author(authors.get(m.user_id), colors, nicknames),
                attachments=attachments.get(m.message_id, []),
                reactions=list(reactions.get(m.message_id, {}).values()),
                referenced_message=ref,
                poll=polls.get(m.message_id),
                thread=threads.get(m.message_id),
                join_notice=join_notice,
                poll_result=poll_result_snap,
            )
        )
    return out


def serialize_message(db: Session, msg: Message, me: int) -> MessageResponse:
    """Hydrate a single message."""

    return serialize_messages(db, [msg], me)[0]
