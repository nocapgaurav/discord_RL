"""Audit-log write helpers.

Records moderator/admin actions into the existing ``audit_logs`` table (model
in ``app/models/audit.py``). Wired today for **member-targeted moderator
actions** (role updates, kick, ban, unban, timeout, nickname) so the Server
Settings → Members → **Mod View** "Moderator Action Log" can show a per-member
history. Callers add the row inside their own transaction — this helper does
**not** commit, so the audit write shares the action's transaction (and rolls
back with it if the action fails).
"""

from __future__ import annotations

import json
from typing import Any, Optional

from sqlalchemy.orm import Session

from app.models.audit import AuditLog

# Member-scoped moderator action types surfaced in Mod View's Moderator Action
# Log. The standalone Audit Log settings page (all server action types) is a
# separate future feature — see docs/PERMISSIONS.md / the scope doc.
MEMBER_MODERATOR_ACTIONS: tuple[str, ...] = (
    "member_role_update",
    "member_kick",
    "member_ban_add",
    "member_ban_remove",
    "member_timeout",
    "member_timeout_remove",
    "member_nick_update",
)


def record_member_action(
    db: Session,
    *,
    guild_id: int,
    actor_id: int,
    target_user_id: int,
    action_type: str,
    changes: Optional[list[dict[str, Any]]] = None,
    reason: Optional[str] = None,
) -> None:
    """Append an ``AuditLog`` row for a member-targeted moderator action.

    ``changes`` follows Discord's audit-change shape — a list of
    ``{"key", "old_value"?, "new_value"?}`` dicts — serialized to JSON. The
    caller is responsible for committing.
    """
    if action_type not in MEMBER_MODERATOR_ACTIONS:
        raise ValueError(f"Unsupported member audit action: {action_type}")
    db.add(
        AuditLog(
            server_id=guild_id,
            actor_id=actor_id,
            target_type="member",
            target_id=target_user_id,
            action_type=action_type,
            changes=json.dumps(changes) if changes is not None else None,
            reason=reason,
        )
    )
