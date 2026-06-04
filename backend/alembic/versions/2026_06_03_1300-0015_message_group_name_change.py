"""Add ``group_name_change`` to the messages.message_type CHECK constraint.

Group DMs emit a ``group_name_change`` system message when their name is
edited (Discord's CHANNEL_NAME_CHANGE). The existing ``messages_type_check``
constraint must allow the new discriminator value.

Revision ID: 0015_message_group_name_change
Revises: 0015_browse_channels
"""

from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0015_message_group_name_change"
down_revision: Union[str, None] = "0015_browse_channels"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TYPES_OLD = (
    "default",
    "reply",
    "thread_starter",
    "forward",
    "call",
    "system",
    "user_join",
    "channel_pinned",
    "poll_result",
)
_TYPES_NEW = _TYPES_OLD + ("group_name_change",)


def _check_sql(types: Sequence[str]) -> str:
    return "message_type IN (" + ",".join(repr(t) for t in types) + ")"


def upgrade() -> None:
    with op.batch_alter_table("messages") as batch_op:
        batch_op.drop_constraint("messages_type_check", type_="check")
        batch_op.create_check_constraint("messages_type_check", _check_sql(_TYPES_NEW))


def downgrade() -> None:
    with op.batch_alter_table("messages") as batch_op:
        batch_op.drop_constraint("messages_type_check", type_="check")
        batch_op.create_check_constraint("messages_type_check", _check_sql(_TYPES_OLD))
