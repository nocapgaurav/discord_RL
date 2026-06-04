"""ORM models for the backend.

Importing this package registers every model with the declarative ``Base.metadata``
so Alembic autogeneration / ``Base.metadata.create_all`` see the full catalog.
"""

from .apps import Application, Integration, Webhook
from .audit import AuditLog
from .automod import AutomodAction, AutomodExemption, AutomodRule
from .billing import (
    AccountCredit,
    BillingAddress,
    GiftInventory,
    Invoice,
    NitroSubscription,
    NitroTier,
    PaymentMethod,
)
from .boosts import ServerBoost, ServerBoostLevel
from .channels import (
    CategoryPermissionOverwrite,
    Channel,
    ChannelMember,
    ChannelPermissionOverwrite,
    VoiceChannel,
)
from .dbchangelog import DbChangelog
from .embeds import MessageEmbed
from .events import EventRsvp, ScheduledEvent
from .expressions import CustomEmoji, SoundboardSound, Sticker, StickerPack
from .forum import ForumPostTag, ForumTag
from .guild_notification_settings import GuildNotificationSetting
from .invites import Invite, ServerDiscovery, ServerTemplate, VanityUrl
from .messages import (
    Message,
    MessageAttachment,
    MessageMention,
    MessageReference,
    PinnedMessage,
)
from .mock_env import DummyRlEnvMockTable
from .moderation import Ban, IpBan, Report, Timeout
from .notification_settings import ChannelNotificationSetting, UserCategoryFollow
from .notifications import Notification
from .onboarding import (
    Onboarding,
    OnboardingDefaultChannel,
    OnboardingOption,
    OnboardingOptionChannel,
    OnboardingOptionRole,
    OnboardingPrompt,
    ServerGuide,
    WelcomeChannel,
    WelcomeScreen,
)
from .polls import Poll, PollAnswer, PollVote
from .rbac import Permission, Role, RolePermission, UserRole
from .reactions import Reaction
from .reads import ChannelRead, MentionDismissal
from .servers import (
    MemberSignal,
    Server,
    ServerCategory,
    ServerEngagement,
    ServerMember,
    ServerSettings,
)
from .social import Block, Friend, IgnoredUser, UserNote
from .stage import StageInstance
from .threads import ThreadMember, ThreadMetadata
from .user_settings import UserSettings
from .users import (
    CustomStatus,
    User,
    UserAvatarDecoration,
    UserBadge,
    UserConnection,
    UserDevice,
    UserProfile,
)
from .voice import VoiceParticipant, VoiceState

__all__ = [
    "AccountCredit",
    "Application",
    "AuditLog",
    "AutomodAction",
    "AutomodExemption",
    "AutomodRule",
    "Ban",
    "BillingAddress",
    "Block",
    "CategoryPermissionOverwrite",
    "Channel",
    "ChannelMember",
    "ChannelNotificationSetting",
    "UserCategoryFollow",
    "GuildNotificationSetting",
    "ChannelPermissionOverwrite",
    "ChannelRead",
    "MentionDismissal",
    "CustomEmoji",
    "CustomStatus",
    "DbChangelog",
    "DummyRlEnvMockTable",
    "EventRsvp",
    "ForumPostTag",
    "ForumTag",
    "Friend",
    "GiftInventory",
    "IgnoredUser",
    "Integration",
    "Invite",
    "Invoice",
    "IpBan",
    "MemberSignal",
    "Message",
    "MessageAttachment",
    "MessageEmbed",
    "MessageMention",
    "MessageReference",
    "NitroSubscription",
    "NitroTier",
    "Notification",
    "Onboarding",
    "OnboardingDefaultChannel",
    "OnboardingOption",
    "OnboardingOptionChannel",
    "OnboardingOptionRole",
    "OnboardingPrompt",
    "PaymentMethod",
    "Permission",
    "PinnedMessage",
    "Poll",
    "PollAnswer",
    "PollVote",
    "Reaction",
    "Report",
    "Role",
    "RolePermission",
    "ScheduledEvent",
    "Server",
    "ServerBoost",
    "ServerBoostLevel",
    "ServerCategory",
    "ServerDiscovery",
    "ServerEngagement",
    "ServerGuide",
    "ServerMember",
    "ServerSettings",
    "ServerTemplate",
    "SoundboardSound",
    "StageInstance",
    "Sticker",
    "StickerPack",
    "ThreadMember",
    "ThreadMetadata",
    "Timeout",
    "User",
    "UserAvatarDecoration",
    "UserBadge",
    "UserConnection",
    "UserDevice",
    "UserNote",
    "UserProfile",
    "UserRole",
    "UserSettings",
    "VanityUrl",
    "VoiceChannel",
    "VoiceParticipant",
    "VoiceState",
    "WelcomeChannel",
    "WelcomeScreen",
    "Webhook",
]
