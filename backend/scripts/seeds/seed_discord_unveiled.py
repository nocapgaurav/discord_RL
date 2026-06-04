"""Discord-Unveiled dataset seed — maps real public-server exports onto the schema.

Source: a slice (server shards + ``servers.json`` index) of the public
**Discord-Unveiled** dataset (HF ``fvdfs41/Discord-Unveiled``), living at
``<repo>/discord-unveiled/``. Each shard is **JSONL** — one Discord-API message
object per line — grouped by ``channel_id``.

Quality rules baked in (v2):

- **English only.** Only servers whose ``preferred_locale`` starts with ``en``
  are imported, and each message additionally passes a stop-word language gate
  (Latin script alone is not enough — Spanish/Portuguese are Latin too).
- **Clean content.** Discord mention/markup tokens are resolved or stripped:
  ``<@id>`` / ``<@!id>`` → ``<@db-user-id>`` (so the client renders the real
  name) or dropped; ``<@&id>`` (role) dropped; ``<#id>`` → ``<#db-channel-id>``;
  ``<:name:id>`` custom-emoji → ``:name:`` text. Channel/thread names are
  stripped of all tokens too.
- **Everything renders.** Attachments point at a real committed local image
  pool; reactions are normalized to unicode emoji (custom-emoji images aren't in
  the dataset, so they'd render blank); guild stickers + custom emojis are
  seeded for the pickers.

Native (from the data): servers, users, channels, messages, replies, mentions,
attachments, pins. Synthesized (no export carries these): a full role ladder
(@everyone / Admin / Moderator / Member / VIP) with permission bits +
``role_permissions`` + ``user_roles``, ``server_settings`` / ``server_engagement``,
threads, a forum channel with tags + posts, guild stickers, custom emojis, and
DMs + a group DM for the current user.

Determinism: source ids (anonymized hex) map to sequential integer PKs in fixed
order, so re-running against a fresh DB reproduces the same state. Tunable via
``RL_UNVEILED_MAX_SERVERS`` / ``RL_UNVEILED_MAX_MESSAGES``.
"""

from __future__ import annotations

import json
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

import sqlalchemy as sa
from app.config import settings
from app.models import (
    CategoryPermissionOverwrite,
    Channel,
    ChannelMember,
    ChannelPermissionOverwrite,
    CustomEmoji,
    ForumPostTag,
    ForumTag,
    Message,
    MessageAttachment,
    MessageMention,
    MessageReference,
    Permission,
    PinnedMessage,
    Poll,
    PollAnswer,
    PollVote,
    Reaction,
    Role,
    RolePermission,
    Server,
    ServerCategory,
    ServerEngagement,
    ServerMember,
    ServerSettings,
    Sticker,
    ThreadMember,
    ThreadMetadata,
    User,
    UserRole,
)
from app.services import permission_service
from sqlalchemy.orm import Session

# ── Source location ─────────────────────────────────────────────────────────
_REPO_ROOT = Path(__file__).resolve().parents[3]
DATA_DIR = _REPO_ROOT / "discord-unveiled"
_PUBLIC = _REPO_ROOT / "frontend" / "public"

# ── Id bases — kept high so they never collide with the migration-seeded
# current user (id=1), the friends-demo users (10–30), or its DM channels
# (100–105). Each table has its own monotonically-increasing counter. ─────────
_BASES = {
    "user": 100_000,
    "server": 1_000,
    "category": 10_000,
    "channel": 100_000,
    "role": 100_000,
    "message": 1_000_000,
    "attachment": 100_000,
    "reaction": 100_000,
    "emoji": 100_000,
    "forum_tag": 100_000,
    "sticker": 100_000,
    "overwrite": 100_000,
    "poll": 100_000,
    "poll_answer": 100_000,
}

# ── Tunables ─────────────────────────────────────────────────────────────────
MAX_SERVERS = int(os.environ.get("RL_UNVEILED_MAX_SERVERS", "40"))
MAX_MESSAGES = int(os.environ.get("RL_UNVEILED_MAX_MESSAGES", "1000000"))
MAX_REACTION_USERS_PER_EMOJI = 5
MAX_EMOJIS_PER_MESSAGE = 3
MAX_MEMBERS_PER_SERVER = 60
MIN_CHANNELS_PER_SERVER = 2        # drop guilds with fewer real channels than this
MIN_TEXT_MESSAGES_PER_CHANNEL = 5  # drop channels with fewer real text messages
THREADS_PER_SERVER = 2
FORUM_TAGS_PER_FORUM = 3
FORUM_POSTS_PER_FORUM = 3
STICKERS_PER_SERVER = 5
EMOJIS_PER_SERVER = 6
JOINS_PER_SERVER = 6               # "X is here · Wave to say hi!" system messages
POLLS_PER_SERVER = 2               # polls (message + answers + votes) per server
PINS_PER_CHANNEL = 3               # pinned messages on a channel that has pins
PIN_CHANNEL_EVERY = 5              # only every Nth channel gets pins (~20%)
GIFS_PER_CHANNEL = 2               # gif (webm) attachments sprinkled per channel
IMAGES_PER_CHANNEL = 4             # image attachments on the newest messages per channel
DM_COUNT = 8
GROUP_DM_SIZE = 4
ADMIN_SERVER_COUNT = 10            # servers where the current user gets the Admin role
CURRENT_USER_ID = settings.current_user_id
# Real-person identity that replaces the synthetic "Navi" on the current user.
CURRENT_USER_NAME = "Ethan Brooks"
CURRENT_USER_HANDLE = "ethan.brooks"
_BATCH = 5_000
_EPOCH = datetime(2024, 1, 1, 0, 0, 0)

PLACEHOLDER_IMAGE = "/images/clyde.png"
FILE_PLACEHOLDER = "/images/clyde.png"  # download href for generic file-card attachments
DEFAULT_REACTION_FALLBACK = "👍"
_VIDEO_EXTS = (".mp4", ".webm", ".mov", ".mkv", ".m4v", ".ogv")
_IMAGE_EXTS = (".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".svg")
_FILE_EXTS = (
    ".pdf", ".zip", ".rar", ".7z", ".tar", ".gz", ".doc", ".docx", ".ppt",
    ".pptx", ".xls", ".xlsx", ".txt", ".json", ".xml", ".csv", ".py", ".js",
    ".mp3", ".ogg", ".wav", ".flac", ".m4a",
)

# ── Language gating ───────────────────────────────────────────────────────────
# Primary defense is the server-level ``preferred_locale`` filter. This stop-word
# check is the per-message backstop for multilingual chatter inside en servers.
_ENGLISH_STOP = {
    "the", "be", "to", "of", "and", "in", "that", "have", "it", "for", "not",
    "on", "with", "as", "you", "do", "at", "this", "but", "his", "by", "from",
    "they", "we", "say", "her", "she", "or", "an", "will", "my", "one", "all",
    "would", "there", "what", "so", "up", "out", "if", "about", "who", "get",
    "which", "go", "me", "when", "make", "can", "like", "no", "just", "him",
    "know", "take", "into", "your", "good", "some", "could", "them", "see",
    "than", "then", "now", "look", "only", "come", "over", "think", "also",
    "back", "after", "use", "how", "our", "work", "well", "way", "even", "new",
    "want", "because", "any", "these", "give", "most", "is", "are", "was",
    "were", "im", "dont", "thats", "lol", "yeah", "yes", "ok", "okay", "thanks",
    "thank", "please", "hey", "hello", "nice", "bro", "guys", "got", "really",
    "should", "need", "much", "more", "here", "people", "going", "right",
}
_NONENG_STOP = {
    # es / pt
    "que", "de", "la", "el", "los", "las", "un", "una", "por", "para", "con",
    "como", "pero", "mas", "muy", "esta", "este", "eso", "nao", "sim", "voce",
    "obrigado", "gracias", "hola", "vamos", "buenas", "tambem", "tambien",
    "porque", "cuando", "donde", "estoy", "tengo", "hace", "todo", "bien",
    "puta", "mierda", "verga", "pene", "ban",  # crude es tokens seen in data
    # fr / de
    "je", "le", "les", "une", "pour", "avec", "bonjour", "merci", "oui", "est",
    "und", "ich", "nicht", "das", "ist", "mit", "auch", "aber", "ein", "eine",
}
_WORD = re.compile(r"[a-zA-Z']{2,}")

# Token cleanup
_RE_USER = re.compile(r"<@!?([A-Za-z0-9]+)>")
_RE_ROLE = re.compile(r"<@&([A-Za-z0-9]+)>")
_RE_CHANNEL = re.compile(r"<#([A-Za-z0-9]+)>")
_RE_EMOJI = re.compile(r"<(a?):([A-Za-z0-9_]+):([0-9]+)>")
_RE_ANY_TOKEN = re.compile(r"<[@#][^>]*>|<a?:[^>]*>|<t:[^>]*>")
# Discord timestamp tokens: <t:UNIX> or <t:UNIX:STYLE>, STYLE ∈ t T d D f F R.
_RE_TIMESTAMP = re.compile(r"<t:(\d{1,15})(?::([tTdDfFR]))?>")
_DENY_PATTERNS = re.compile(
    r"\b(nigg|fagg|kike|chink|spic|retard|kys)\w*", re.IGNORECASE
)
_URL_ONLY = re.compile(r"^\s*(https?://\S+\s*)+$", re.IGNORECASE)

# A small unicode-emoji set used to normalize reactions (so they always render).
_UNICODE_REACTIONS = ["👍", "🔥", "❤️", "😂", "🎉", "😮", "👀", "💀", "✅", "🙏"]


def _image_pool() -> list[str]:
    """Varied real photos for message image attachments. Pulled by the assets
    pipeline into public/images/seed/ (see scripts/assets.json). The sticker PNGs
    are deliberately NOT used here — they're all frames of one mascot, so reusing
    them made every chat image look identical. Falls back to stickers only if the
    seed photos are missing."""
    seed = _PUBLIC / "images" / "seed"
    if seed.is_dir():
        photos = [f"/images/seed/{p.name}" for p in sorted(seed.glob("*.jpg"))]
        if photos:
            return photos
    stick = _PUBLIC / "stickers"
    if stick.is_dir():
        return [f"/stickers/{p.name}" for p in sorted(stick.glob("*.png"))] or [PLACEHOLDER_IMAGE]
    return [PLACEHOLDER_IMAGE]


def _sticker_pool() -> list[str]:
    stick = _PUBLIC / "stickers"
    if stick.is_dir():
        return [f"/stickers/{p.name}" for p in sorted(stick.glob("*.png"))]
    return []


def _video_pool() -> list[str]:
    """Real committed .webm clips used for video attachments. Served from
    ``/gifs/`` so the client renders them as muted autoplay GIF-loops (its video
    player already special-cases this path) rather than dead video chrome."""
    gifs = _PUBLIC / "gifs"
    if gifs.is_dir():
        return [f"/gifs/{p.name}" for p in sorted(gifs.glob("*.webm"))]
    return []


def _emoji_pool() -> list[str]:
    """Unicode-emoji SVGs (shipped) used as custom-emoji picker images."""
    svg = _PUBLIC / "emoji" / "svg"
    if svg.is_dir():
        return [f"/emoji/svg/{p.name}" for p in sorted(svg.glob("*.svg"))[:400]]
    return [PLACEHOLDER_IMAGE]


# Common Discord shortcode → unicode aliases (the repo's emoji-data.json keys by
# descriptive slug, e.g. ``red_exclamation_mark``, so the everyday Discord names
# below don't match it and must be mapped explicitly).
_EMOJI_ALIASES = {
    "fire": "🔥", "heart": "❤️", "hearts": "💕", "joy": "😂", "sob": "😭",
    "skull": "💀", "pray": "🙏", "eyes": "👀", "tada": "🎉", "100": "💯",
    "exclamation": "❗", "question": "❓", "warning": "⚠️", "x": "❌",
    "white_check_mark": "✅", "heavy_check_mark": "✔️", "check": "✅",
    "star": "⭐", "star2": "🌟", "sparkles": "✨", "rocket": "🚀",
    "thumbsup": "👍", "+1": "👍", "thumbsdown": "👎", "-1": "👎",
    "ok_hand": "👌", "clap": "👏", "muscle": "💪", "wave": "👋",
    "point_right": "👉", "point_left": "👈", "point_up": "👆", "point_down": "👇",
    "smile": "😄", "smiley": "😃", "grin": "😁", "laughing": "😆", "wink": "😉",
    "blush": "😊", "heart_eyes": "😍", "kissing_heart": "😘", "thinking": "🤔",
    "neutral_face": "😐", "sweat_smile": "😅", "rofl": "🤣", "slight_smile": "🙂",
    "upside_down": "🙃", "relieved": "😌", "smirk": "😏", "unamused": "😒",
    "disappointed": "😞", "pensive": "😔", "confused": "😕", "cry": "😢",
    "weary": "😩", "tired_face": "😫", "rage": "😡", "angry": "😠",
    "sunglasses": "😎", "hugging": "🤗", "sleeping": "😴", "scream": "😱",
    "fearful": "😨", "flushed": "😳", "partying_face": "🥳", "party": "🥳",
    "broken_heart": "💔", "sparkling_heart": "💖", "two_hearts": "💕",
    "gift": "🎁", "balloon": "🎈", "crown": "👑", "trophy": "🏆", "medal": "🏅",
    "soccer": "⚽", "basketball": "🏀", "video_game": "🎮", "musical_note": "🎵",
    "headphones": "🎧", "microphone": "🎤", "bell": "🔔", "lock": "🔒",
    "key": "🔑", "bulb": "💡", "hammer": "🔨", "wrench": "🔧", "gear": "⚙️",
    "calendar": "📅", "pushpin": "📌", "link": "🔗", "mag": "🔍", "boom": "💥",
    "dollar": "💵", "money_with_wings": "💸", "zzz": "💤", "dash": "💨",
    "sweat_drops": "💦", "ok": "🆗", "new": "🆕", "up": "⬆️", "cool": "🆒",
}


def _shortcode_map() -> dict[str, str]:
    """shortcode/slug → unicode char, merging emoji-data.json slugs + aliases."""
    out: dict[str, str] = {}
    data = _PUBLIC / "emoji" / "emoji-data.json"
    if data.is_file():
        try:
            for cat in json.loads(data.read_text(encoding="utf-8")):
                for e in cat.get("emojis", []):
                    slug, char = e.get("slug"), e.get("char")
                    if slug and char:
                        out[slug.lower()] = char
        except (json.JSONDecodeError, OSError):
            pass
    out.update(_EMOJI_ALIASES)  # aliases win over slugs
    return out


IMAGE_POOL = _image_pool()
STICKER_POOL = _sticker_pool()
VIDEO_POOL = _video_pool()

# Server logos: a themed emoji-on-color SVG per server, matched to its NAME
# (generated into public/images/server-icons/<slug>.svg). Emoji logos always
# read as on-theme — random keyword photos did not, so they're not used.
_SERVER_ICON_DIR = _PUBLIC / "images" / "server-icons"
SERVER_ICON_SLUGS: set[str] = (
    {p.stem for p in _SERVER_ICON_DIR.glob("*.svg")} if _SERVER_ICON_DIR.is_dir() else set()
)
# (name substring, logo slug) — first match wins; slug must have a generated svg.
_ICON_NAME_RULES: list[tuple[str, str]] = [
    ("hoshinoya", "hoshinoya"), ("oxylab", "oxylabs"), ("sunrise", "village"),
    ("terraturgy", "terraturgy"), ("simpleswap", "crypto"), ("inspire", "inspire"),
    ("warwickshire", "warwickshire"), ("atlantica", "atlantica"), ("tiktok", "tiktok"),
    ("project", "project"), ("knight", "knight"), ("portugal", "portugal"),
    ("exército", "portugal"), ("exercito", "portugal"), ("roams", "roams"),
    ("prison", "prison"), ("ability wars", "tower"), ("tower defense", "tower"),
    ("random roll", "dice"), ("gym", "gym"), ("כושר", "gym"),
    ("hypixel", "hypixel"), ("skyblock", "hypixel"), ("minecraft", "hypixel"),
    ("robuilder", "robuilder"), ("roblox", "robuilder"),
]


def _server_icon(name: str) -> Optional[str]:
    """Pick the themed emoji-logo whose subject matches the server name."""
    low = name.lower()
    for needle, slug in _ICON_NAME_RULES:
        if needle in low and slug in SERVER_ICON_SLUGS:
            return f"/images/server-icons/{slug}.svg"
    if "community" in SERVER_ICON_SLUGS:
        return "/images/server-icons/community.svg"
    return IMAGE_POOL[0] if IMAGE_POOL else None
EMOJI_POOL = _emoji_pool()
SHORTCODE_MAP = _shortcode_map()
_RE_SHORTCODE = re.compile(r":([a-z][a-z0-9_+\-]{1,30}):")


# ── Helpers ───────────────────────────────────────────────────────────────────
def _parse_ts(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is not None:
        dt = dt.astimezone(tz=None).replace(tzinfo=None)
    return dt


def _has_keepable_attachment(attachments: list[dict[str, Any]]) -> bool:
    """True if the message carries a video or generic file (kept verbatim).
    Image-only attachments don't count — source images are dropped and replaced
    by the capped per-channel image pass, so an image-only message with no text
    would otherwise render as an empty bubble."""
    for att in attachments:
        ctype = (att.get("content_type") or "").lower()
        low = str(att.get("filename") or "").lower()
        is_video = ctype.startswith("video/") or low.endswith(_VIDEO_EXTS)
        is_image = ctype.startswith("image/") or low.endswith(_IMAGE_EXTS)
        is_file = ctype.startswith(("application/", "text/", "audio/")) or low.endswith(_FILE_EXTS)
        if is_video or (is_file and not is_image):
            return True
    return False


def _safe_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _is_english(content: str) -> bool:
    """Stop-word language gate. Short/emoji-only content passes; otherwise the
    message must look more English than non-English."""
    words = [w.lower() for w in _WORD.findall(content)]
    if len(words) < 2:
        return True
    eng = sum(1 for w in words if w in _ENGLISH_STOP)
    non = sum(1 for w in words if w in _NONENG_STOP)
    if non > eng:
        return False
    if eng == 0 and non >= 1:
        return False
    # 5+ real words with zero English function words → very likely not English.
    if eng == 0 and len(words) >= 5:
        return False
    return True


def _keep_message(msg: dict[str, Any]) -> bool:
    if msg.get("type") not in (0, 19):
        return False
    if msg.get("is_bot") or (msg.get("author") or {}).get("bot") or msg.get("webhook_id"):
        return False
    content = (msg.get("content") or "").strip()
    attachments = msg.get("attachments") or []
    if not content and not attachments:
        return False
    if content:
        if _DENY_PATTERNS.search(content):
            return False
        if _URL_ONLY.match(content):
            return False
        # Language gate on the token-stripped text (mentions aren't language).
        bare = _RE_ANY_TOKEN.sub(" ", content).strip()
        if not attachments and len(bare) < 2:
            return False
        if not _is_english(bare):
            return False
    return True


def _is_english_server(meta: dict[str, Any]) -> bool:
    locale = meta.get("preferred_locale")
    return isinstance(locale, str) and locale.lower().startswith("en")


class _IdAllocator:
    def __init__(self) -> None:
        self._next = dict(_BASES)
        self.user: dict[str, int] = {}
        self.message: dict[str, int] = {}

    def take(self, table: str) -> int:
        v = self._next[table]
        self._next[table] = v + 1
        return v

    def user_id(self, src_id: str, *, display: Optional[str] = None,
                rows: Optional[list[dict[str, Any]]] = None) -> int:
        existing = self.user.get(src_id)
        if existing is not None:
            return existing
        uid = self.take("user")
        self.user[src_id] = uid
        if rows is not None:
            name = (display or "user").strip() or "user"
            rows.append(
                {
                    "user_id": uid,
                    "username": f"user{uid}",
                    "display_name": name[:32],
                    "email": f"user{uid}@unveiled.invalid",
                    "password_hash": "",
                    "avatar_url": None,
                    "status": ("online", "idle", "dnd", "offline")[uid % 4],
                    "account_created_at": _EPOCH,
                    "created_at": _EPOCH,
                    "updated_at": _EPOCH,
                }
            )
        return uid


def _fmt_timestamp(unix: int, style: str) -> str:
    """Render a Discord ``<t:unix:style>`` token to a readable date string
    (the client doesn't resolve these, so they'd otherwise show raw)."""
    try:
        dt = datetime.fromtimestamp(unix, tz=timezone.utc)
    except (OverflowError, OSError, ValueError):
        return ""
    hour12 = dt.hour % 12 or 12
    ampm = "AM" if dt.hour < 12 else "PM"
    t_short = f"{hour12}:{dt.minute:02d} {ampm}"
    t_long = f"{hour12}:{dt.minute:02d}:{dt.second:02d} {ampm}"
    d_long = f"{dt.strftime('%B')} {dt.day}, {dt.year}"
    d_short = f"{dt.month}/{dt.day}/{dt.year}"
    return {
        "t": t_short,
        "T": t_long,
        "d": d_short,
        "D": d_long,
        "f": f"{d_long} {t_short}",
        "F": f"{dt.strftime('%A')}, {d_long} {t_short}",
        "R": d_long,
    }.get(style, f"{d_long} {t_short}")


_RE_CMD_PREFIX = re.compile(r"^[?!./>+\-=~`$%^&*]")


def _good_title(text: str) -> Optional[str]:
    """Return a presentable thread/forum-post title, or ``None`` if the text is
    unsuitable (a bot command like ``?unban 123``, a bare id/number, a URL, or
    too short). Callers fall back to a generic name when this returns ``None``."""
    t = _RE_ANY_TOKEN.sub("", text)
    t = re.sub(r"\s+", " ", t).strip()
    if not t or _RE_CMD_PREFIX.match(t):
        return None
    if not re.match(r"[A-Za-z]", t):              # must start with a letter
        return None
    if t.lower().startswith(("http://", "https://", "www.")):
        return None
    letters = sum(c.isalpha() for c in t)
    if len(t) < 6 or letters < 5:                 # too short / mostly non-letters
        return None
    return t[:80]


def _clean_name(name: str) -> str:
    """Strip Discord tokens from a channel/thread name and tidy whitespace."""
    out = _RE_EMOJI.sub("", name)
    out = _RE_ANY_TOKEN.sub("", out)
    out = re.sub(r"\s+", " ", out).strip(" -|·•\t\n")
    return out or "channel"


def _clean_content(text: str, ids: _IdAllocator, channel_names: dict[str, str]) -> str:
    """Resolve/strip Discord markup so nothing renders raw.

    ``<@id>`` is kept as ``<@db-user-id>`` because the client's MessageContent
    renderer DOES turn that into a mention chip. ``<#id>`` is NOT parsed by the
    client, so it is baked to plain ``#channel-name`` text instead."""
    def _user(m: re.Match[str]) -> str:
        db = ids.user.get(m.group(1))
        return f"<@{db}>" if db else "@someone"

    def _chan(m: re.Match[str]) -> str:
        return f"#{channel_names.get(m.group(1), 'channel')}"

    out = _RE_USER.sub(_user, text)
    # Role mentions reference dead source role-ids that don't map to our
    # synthesized roles — strip them rather than render noisy "@role" text.
    out = _RE_ROLE.sub("", out)
    out = _RE_CHANNEL.sub(_chan, out)
    # Custom-emoji tokens <:name:id>: render to unicode if the name is a known
    # emoji, else drop entirely (the dataset ships no custom-emoji images, so a
    # raw ":bar:" would just be noise).
    out = _RE_EMOJI.sub(lambda m: SHORTCODE_MAP.get(m.group(2).lower(), ""), out)
    # Bare typed shortcodes :name: → unicode when known; leave unknown as text.
    out = _RE_SHORTCODE.sub(lambda m: SHORTCODE_MAP.get(m.group(1).lower(), m.group(0)), out)
    out = _RE_TIMESTAMP.sub(lambda m: _fmt_timestamp(int(m.group(1)), m.group(2) or "f"), out)
    out = re.sub(r"[ \t]{2,}", " ", out)
    return out.strip()


def _bulk(db: Session, model: type[Any], rows: list[dict[str, Any]]) -> None:
    if not rows:
        return
    all_keys: set[str] = set()
    for r in rows:
        all_keys.update(r.keys())
    norm = [{k: r.get(k) for k in all_keys} for r in rows]
    for i in range(0, len(norm), _BATCH):
        db.execute(sa.insert(model), norm[i : i + _BATCH])
    db.flush()


def _drop_changelog_triggers(db: Session) -> None:
    names = db.execute(
        sa.text("SELECT name FROM sqlite_master WHERE type='trigger'")
    ).scalars().all()
    for name in names:
        if name.endswith(("_ai", "_au", "_ad")):
            db.execute(sa.text(f'DROP TRIGGER IF EXISTS "{name}"'))
    db.flush()


def _permission_index(db: Session) -> dict[str, int]:
    """key → permissions.id, for populating role_permissions rows."""
    return {p.key: p.id for p in db.query(Permission).all()}


# ── Row accumulators ──────────────────────────────────────────────────────────
class _Sink:
    def __init__(self) -> None:
        self.users: list[dict[str, Any]] = []
        self.servers: list[dict[str, Any]] = []
        self.roles: list[dict[str, Any]] = []
        self.role_permissions: list[dict[str, Any]] = []
        self.user_roles: list[dict[str, Any]] = []
        self.members: list[dict[str, Any]] = []
        self.categories: list[dict[str, Any]] = []
        self.channels: list[dict[str, Any]] = []
        self.emojis: list[dict[str, Any]] = []
        self.stickers: list[dict[str, Any]] = []
        self.forum_tags: list[dict[str, Any]] = []
        self.forum_post_tags: list[dict[str, Any]] = []
        self.thread_meta: list[dict[str, Any]] = []
        self.thread_members: list[dict[str, Any]] = []
        self.channel_members: list[dict[str, Any]] = []
        self.channel_overwrites: list[dict[str, Any]] = []
        self.category_overwrites: list[dict[str, Any]] = []
        self.server_settings: list[dict[str, Any]] = []
        self.server_engagement: list[dict[str, Any]] = []
        self.messages: list[dict[str, Any]] = []
        self.attachments: list[dict[str, Any]] = []
        self.mentions: list[dict[str, Any]] = []
        self.references: list[dict[str, Any]] = []
        self.reactions: list[dict[str, Any]] = []
        self.pinned: list[dict[str, Any]] = []
        self.polls: list[dict[str, Any]] = []
        self.poll_answers: list[dict[str, Any]] = []
        self.poll_votes: list[dict[str, Any]] = []


def _shard_base_id(path: Path) -> str:
    """Server id from a shard filename, joining split parts.

    A server is either a single ``<id>.json`` or, when it exceeded git's 100 MB
    limit, several ``<id>.partNNN.json`` line-chunks. Both map to ``<id>``."""
    return path.stem.split(".part")[0]


def _discover_shards() -> dict[str, list[Path]]:
    """Map server-id → its shard file(s) (a single file, or ordered part-files)."""
    groups: dict[str, list[Path]] = {}
    for p in DATA_DIR.glob("*.json"):
        if p.name == "servers.json":
            continue
        groups.setdefault(_shard_base_id(p), []).append(p)
    for paths in groups.values():
        paths.sort(key=lambda p: p.name)  # part000, part001, …
    return groups


def _iter_shard(paths: list[Path]) -> list[dict[str, Any]]:
    """Read one server's JSONL (concatenating split parts in order)."""
    out: list[dict[str, Any]] = []
    for path in paths:
        with path.open("r", encoding="utf-8", errors="replace") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    out.append(json.loads(line))
                except json.JSONDecodeError:
                    continue
    return out


def _load_index() -> dict[str, dict[str, Any]]:
    idx_path = DATA_DIR / "servers.json"
    if not idx_path.exists():
        return {}
    try:
        rows = json.loads(idx_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {}
    return {str(r.get("id")): r for r in rows if r.get("id")}


# ── Role ladder synthesis ─────────────────────────────────────────────────────
def _role_specs(db: Session) -> list[dict[str, Any]]:
    """Definitions for the synthesized role ladder (computed once, reused per
    server). permission bits come from the catalog so they stay authoritative."""
    return [
        {"key": "everyone", "name": "@everyone", "color": 0, "position": 0,
         "hoist": 0, "is_default": 1, "mentionable": 0,
         "bits": permission_service.default_everyone_bits(db)},
        {"key": "admin", "name": "Admin", "color": 0xE74C3C, "position": 5,
         "hoist": 1, "is_default": 0, "mentionable": 1,
         "bits": permission_service.all_permissions(db)},
        {"key": "mod", "name": "Moderator", "color": 0x3498DB, "position": 4,
         "hoist": 1, "is_default": 0, "mentionable": 1,
         "bits": permission_service.mask_of(db, [
             "view_channels", "send_messages", "read_message_history",
             "manage_messages", "manage_nicknames", "kick_members",
             "ban_members", "timeout_members", "mute_members", "move_members",
             "deafen_members", "manage_threads", "pin_messages",
             "view_audit_log", "create_invite",
         ])},
        {"key": "member", "name": "Member", "color": 0x2ECC71, "position": 2,
         "hoist": 1, "is_default": 0, "mentionable": 1,
         "bits": permission_service.mask_of(db, [
             "view_channels", "send_messages", "read_message_history",
             "add_reactions", "embed_links", "attach_files", "connect", "speak",
             "use_voice_activity", "create_invite", "change_nickname",
             "send_messages_in_threads", "create_public_threads",
             "use_external_emoji", "create_polls",
         ])},
        {"key": "vip", "name": "VIP", "color": 0xF1C40F, "position": 3,
         "hoist": 0, "is_default": 0, "mentionable": 1,
         "bits": permission_service.mask_of(db, [
             "view_channels", "send_messages", "read_message_history",
             "add_reactions", "use_external_emoji", "use_external_stickers",
             "embed_links", "attach_files", "change_nickname",
         ])},
    ]


def _build_roles(
    ids: _IdAllocator, sink: _Sink, server_id: int,
    specs: list[dict[str, Any]], perm_index: dict[str, int],
    decode: Any, db: Session,
) -> dict[str, int]:
    """Create the role ladder + role_permissions for one server. Returns
    {role_key: role_id}."""
    out: dict[str, int] = {}
    for spec in specs:
        rid = ids.take("role")
        out[spec["key"]] = rid
        sink.roles.append({
            "role_id": rid, "server_id": server_id, "name": spec["name"],
            "color": spec["color"], "position": spec["position"],
            "is_default": spec["is_default"], "hoist": spec["hoist"],
            "mentionable": spec["mentionable"],
            "permissions_bits": str(spec["bits"]), "created_at": _EPOCH,
        })
        for key in decode(db, spec["bits"]):
            pid = perm_index.get(key)
            if pid is not None:
                sink.role_permissions.append(
                    {"role_id": rid, "permission_id": pid, "granted": 1}
                )
    return out


# ── Main seeder ───────────────────────────────────────────────────────────────
def seed_discord_unveiled(db: Session) -> None:
    if not DATA_DIR.exists():
        print(f"  ⚠ Discord-Unveiled data not found at {DATA_DIR}; skipping import.")
        return

    print("  → Seeding from Discord-Unveiled (real English public servers)…")
    _drop_changelog_triggers(db)

    ids = _IdAllocator()
    sink = _Sink()
    index = _load_index()
    role_specs = _role_specs(db)
    perm_index = _permission_index(db)
    decode = permission_service.decode_bits

    # English servers only, then by size (smallest first → more variety).
    shards = _discover_shards()  # server-id → [file(s)] (single or split parts)
    candidates = [sid for sid in shards if _is_english_server(index.get(sid, {}))]
    candidates.sort(key=lambda sid: sum(p.stat().st_size for p in shards[sid]))
    candidates = candidates[:MAX_SERVERS]

    total_messages = 0
    author_samples: dict[int, list[str]] = {}

    for sid in candidates:
        if total_messages >= MAX_MESSAGES:
            break
        meta = index.get(sid, {})
        kept = [m for m in _iter_shard(shards[sid]) if _keep_message(m)]
        if not kept:
            continue
        # Drop sparse servers — a guild with <2 channels looks empty/broken.
        if len({str(m.get("channel_id")) for m in kept}) < MIN_CHANNELS_PER_SERVER:
            continue
        budget = MAX_MESSAGES - total_messages
        if len(kept) > budget:
            kept = kept[:budget]
        total_messages += _build_server(
            db, ids, sink, sid, meta, kept, author_samples,
            role_specs, perm_index, decode,
        )

    _enroll_current_user(sink)
    _build_dms(ids, sink, author_samples)
    _flush_all(db, sink)
    _reidentify_current_user(db)

    print(f"    ✓ current user (id={CURRENT_USER_ID}) is now '{CURRENT_USER_NAME}', "
          f"Admin in {ADMIN_SERVER_COUNT} servers.")
    print(
        f"    ✓ {len(sink.servers)} servers, {len(sink.channels)} channels, "
        f"{len(sink.users)} users, {len(sink.messages)} messages, "
        f"{len(sink.roles)} roles, {len(sink.reactions)} reactions, "
        f"{len(sink.attachments)} attachments, {len(sink.stickers)} stickers, "
        f"{len(sink.thread_meta)} threads."
    )


def _build_server(
    db: Session, ids: _IdAllocator, sink: _Sink, src_server_id: str,
    meta: dict[str, Any], messages: list[dict[str, Any]],
    author_samples: dict[int, list[str]], role_specs: list[dict[str, Any]],
    perm_index: dict[str, int], decode: Any,
) -> int:
    # Group by source channel and keep only channels with real conversation
    # (≥ MIN_TEXT_MESSAGES_PER_CHANNEL text messages). Done up front so a server
    # left with too few substantive channels is skipped entirely (no orphan
    # server/role rows). Near-empty image-only channels are dropped here.
    by_channel: dict[str, list[dict[str, Any]]] = {}
    for m in messages:
        by_channel.setdefault(str(m.get("channel_id")), []).append(m)

    def _text_count(msgs: list[dict[str, Any]]) -> int:
        return sum(1 for m in msgs if (m.get("content") or "").strip())

    by_channel = {
        ch: msgs for ch, msgs in by_channel.items()
        if _text_count(msgs) >= MIN_TEXT_MESSAGES_PER_CHANNEL
    }
    if len(by_channel) < MIN_CHANNELS_PER_SERVER:
        return 0

    server_id = ids.take("server")
    name = (meta.get("name") or f"Server {server_id}")[:100]
    features = meta.get("features") or []
    is_community = 1 if "COMMUNITY" in features else 0

    first_author = messages[0].get("author") or {}
    owner_id = ids.user_id(
        str(first_author.get("id") or f"owner-{server_id}"),
        display=first_author.get("username"), rows=sink.users,
    )

    # Server logo: a themed photo matched to the server name (dataset icon URLs
    # are dead Discord-CDN links). Replaces the old shiba-sticker icon.
    icon = _server_icon(name)
    sink.servers.append({
        "server_id": server_id, "name": name, "owner_id": owner_id,
        "icon_url": icon, "banner_url": None,
        "description": (meta.get("description") or None),
        "is_community": is_community,
        "is_discoverable": 1 if meta.get("is_published") else 0,
        "preferred_locale": "en-US",
        "boost_count": _safe_int(meta.get("premium_subscription_count")),
        "boost_level": 0,
        "features": json.dumps(features) if features else None,
        "created_at": _EPOCH, "updated_at": _EPOCH,
    })

    role_ids = _build_roles(ids, sink, server_id, role_specs, perm_index, decode, db)

    sink.server_settings.append({
        "server_id": server_id, "inactivity_kick_days": 30,
        "audit_log_retention_days": 45, "primary_category_id": None,
        "preferences": None,
    })
    sink.server_engagement.append({
        "server_id": server_id,
        "invite_splash_text": f"Welcome to {name}!", "preferences": None,
    })

    category_id = ids.take("category")
    sink.categories.append({
        "category_id": category_id, "server_id": server_id,
        "name": "Text Channels", "position": 0,
    })

    channel_db: dict[str, int] = {}
    channel_names: dict[str, str] = {}  # source-id → display name, for <#id> baking
    pos = 0
    for src_ch, msgs in by_channel.items():
        cid = ids.take("channel")
        channel_db[src_ch] = cid
        cname = _clean_name(msgs[0].get("channel_name") or f"channel-{cid}")[:100]
        channel_names[src_ch] = cname
        sink.channels.append({
            "channel_id": cid, "server_id": server_id, "category_id": category_id,
            "name": cname, "type": "text", "position": pos, "created_at": _EPOCH,
        })
        pos += 1

    # Member roster: top authors by message count.
    author_counts: dict[str, int] = {}
    author_names: dict[str, str] = {}
    for m in messages:
        a = m.get("author") or {}
        sid = str(a.get("id"))
        author_counts[sid] = author_counts.get(sid, 0) + 1
        author_names.setdefault(sid, a.get("username") or "user")
    top_authors = sorted(author_counts, key=lambda s: (-author_counts[s], s))[:MAX_MEMBERS_PER_SERVER]
    member_ids: list[int] = []
    member_set: set[int] = set()
    for sid in top_authors:
        uid = ids.user_id(sid, display=author_names.get(sid), rows=sink.users)
        member_ids.append(uid)
        member_set.add(uid)
        sink.members.append({
            "server_id": server_id, "user_id": uid, "nickname": None,
            "joined_at": _EPOCH, "join_method": "discovery",
        })

    _assign_roles(sink, server_id, owner_id, member_ids, role_ids)
    _build_stickers_emojis(ids, sink, server_id, member_ids)
    _add_permission_overwrites(db, ids, sink, role_ids, channel_db, category_id)

    # Pre-allocate message ids so type-19 replies resolve regardless of order.
    for msgs in by_channel.values():
        for m in msgs:
            sid_ = str(m.get("id"))
            if sid_ not in ids.message:
                ids.message[sid_] = ids.take("message")

    imported = 0
    emitted: set[int] = set()
    last_msg_in_channel: dict[int, int] = {}
    msg_start = len(sink.messages)  # slice boundary for the per-channel post-pass
    for src_ch, msgs in by_channel.items():
        cid = channel_db[src_ch]
        for m in msgs:
            imported += _emit_message(
                ids, sink, server_id, cid, m, member_ids, author_samples,
                emitted, channel_names, member_set,
            )
            mid = ids.message.get(str(m.get("id")))
            if mid and mid in emitted:
                last_msg_in_channel[cid] = mid

    for ch in sink.channels:
        if ch["server_id"] == server_id and ch["channel_id"] in last_msg_in_channel:
            ch["last_message_id"] = last_msg_in_channel[ch["channel_id"]]

    _synthesize_threads(ids, sink, server_id, by_channel, channel_db, channel_names, owner_id)
    _synthesize_forum(ids, sink, server_id, category_id, messages, owner_id,
                      member_ids, channel_names)
    # Guarantee visible pins + gifs in every channel (the raw data is too sparse).
    _add_pins_and_gifs(ids, sink, sink.messages[msg_start:])
    # Join ("X is here · Wave to say hi!") system messages + polls (the dataset
    # has neither). Placed newest so they show at the bottom on channel open.
    _add_joins_and_polls(ids, sink, server_id, sink.messages[msg_start:], member_ids)
    return imported


_POLL_QUESTIONS: list[tuple[str, list[str]]] = [
    ("What should we focus on next?", ["New content", "Balance pass", "Events", "Bug fixes"]),
    ("Best time for the next community event?", ["Weekday evening", "Saturday", "Sunday"]),
    ("Favourite thing about this server?", ["The community", "Giveaways", "Tournaments", "Memes"]),
    ("How's everyone finding the latest update?", ["Love it", "It's okay", "Needs work"]),
]


def _add_joins_and_polls(
    ids: _IdAllocator, sink: _Sink, server_id: int,
    new_msgs: list[dict[str, Any]], member_ids: list[int],
) -> None:
    """Seed user-join system rows + a couple of polls into the server's busiest
    channel, timestamped just after its newest message so they're visible on
    open. The dataset carries neither, but the UI renders both."""
    if not member_ids:
        return
    by_ch: dict[int, list[dict[str, Any]]] = {}
    for md in new_msgs:
        by_ch.setdefault(md["channel_id"], []).append(md)
    if not by_ch:
        return
    cid, msgs = max(by_ch.items(), key=lambda kv: len(kv[1]))
    base = max(m["created_at"] for m in msgs)
    t = base
    # Join messages — message_type 'user_join' renders the green-arrow welcome.
    for i in range(min(JOINS_PER_SERVER, len(member_ids))):
        t = t + timedelta(minutes=3)
        sink.messages.append({
            "message_id": ids.take("message"), "channel_id": cid,
            "user_id": member_ids[i], "content": None, "message_type": "user_join",
            "reply_to_message_id": None, "flags": 0, "is_pinned": 0,
            "pinned_at": None, "tts": 0, "mentions_everyone": 0,
            "created_at": t, "edited_at": None,
        })

    # Polls — a message + Poll + answers + one vote per (a slice of) members.
    for p in range(POLLS_PER_SERVER):
        question, opts = _POLL_QUESTIONS[(server_id + p) % len(_POLL_QUESTIONS)]
        t = t + timedelta(minutes=5)
        mid = ids.take("message")
        sink.messages.append({
            "message_id": mid, "channel_id": cid, "user_id": member_ids[p % len(member_ids)],
            "content": None, "message_type": "default", "reply_to_message_id": None,
            "flags": 0, "is_pinned": 0, "pinned_at": None, "tts": 0,
            "mentions_everyone": 0, "created_at": t, "edited_at": None,
        })
        poll_id = ids.take("poll")
        sink.polls.append({
            "poll_id": poll_id, "message_id": mid, "question_text": question[:300],
            "allow_multiselect": 0, "layout_type": 1,
            "expires_at": t + timedelta(days=7), "is_finalized": 0,
        })
        answer_ids: list[int] = []
        for ordinal, opt in enumerate(opts, start=1):
            aid = ids.take("poll_answer")
            answer_ids.append(aid)
            sink.poll_answers.append({
                "answer_id": aid, "poll_id": poll_id, "ordinal": ordinal,
                "text": opt[:55], "emoji": None, "custom_emoji_id": None,
            })
        # Distribute one vote per voter across the answers (single-select poll).
        for vi, uid in enumerate(member_ids[: min(24, len(member_ids))]):
            sink.poll_votes.append({
                "poll_id": poll_id, "answer_id": answer_ids[vi % len(answer_ids)],
                "user_id": uid, "voted_at": t + timedelta(minutes=1),
            })


def _add_pins_and_gifs(
    ids: _IdAllocator, sink: _Sink, new_msgs: list[dict[str, Any]],
) -> None:
    """Per-channel post-pass: pin a few messages (~20% of channels), attach gif
    clips, and put images on the newest messages of every channel so media is
    visible the moment a channel opens (the raw data is too sparse). Operates on
    this server's freshly-appended message dicts (post thread/forum synthesis)."""
    by_ch: dict[int, list[dict[str, Any]]] = {}
    for md in new_msgs:
        by_ch.setdefault(md["channel_id"], []).append(md)
    # last_pin_at lookup for the touched channels only.
    touched = set(by_ch)
    chan_dict = {ch["channel_id"]: ch for ch in sink.channels if ch["channel_id"] in touched}

    for cid, msgs in by_ch.items():
        n = len(msgs)
        if n == 0:
            continue
        # Pins: only ~20% of channels carry curated pins (most channels have
        # none, like real Discord). Deterministic selector on the channel id.
        if cid % PIN_CHANNEL_EVERY == 0:
            pin_positions = sorted({n - 1, n // 2, 1 if n > 1 else 0})[:PINS_PER_CHANNEL]
            last_pin = None
            for i in pin_positions:
                md = msgs[i]
                if md.get("is_pinned"):
                    continue
                md["is_pinned"] = 1
                md["pinned_at"] = md["created_at"]
                sink.pinned.append({
                    "channel_id": cid, "message_id": md["message_id"],
                    "pinned_by": md["user_id"], "pinned_at": md["created_at"],
                })
                last_pin = md["created_at"]
            if last_pin and cid in chan_dict:
                chan_dict[cid]["last_pin_at"] = last_pin

        # Gifs: attach a webm clip to a couple of messages.
        if VIDEO_POOL:
            gif_positions = sorted({n // 3, (2 * n) // 3})[:GIFS_PER_CHANNEL]
            for j in gif_positions:
                md = msgs[j]
                url = VIDEO_POOL[md["message_id"] % len(VIDEO_POOL)]
                sink.attachments.append({
                    "attachment_id": ids.take("attachment"),
                    "message_id": md["message_id"], "file_url": url,
                    "file_name": url.rsplit("/", 1)[-1], "file_size": None,
                    "mime_type": "video/webm", "width": None, "height": None,
                    "is_spoiler": 0,
                })

        # Images: a few per channel, SPREAD across messages (not stacked on
        # consecutive ones → no walls) and each a DISTINCT photo (no repeat within
        # the channel). A couple land on recent messages for immediate visibility.
        if IMAGE_POOL:
            ordered = sorted(msgs, key=lambda d: d["created_at"])
            want = min(IMAGES_PER_CHANNEL, n)
            if want:
                # evenly-spaced positions, biased so the last one is the newest msg
                step = max(1, n // want)
                positions = sorted({min(n - 1, i * step) for i in range(want)} | {n - 1})
                positions = positions[:IMAGES_PER_CHANNEL]
                ext = "jpg" if IMAGE_POOL[0].endswith(".jpg") else "png"
                mime = "image/jpeg" if ext == "jpg" else "image/png"
                for k, pos in enumerate(positions):
                    md = ordered[pos]
                    # distinct per channel: offset by channel id so channels differ
                    url = IMAGE_POOL[(cid * 7 + k) % len(IMAGE_POOL)]
                    sink.attachments.append({
                        "attachment_id": ids.take("attachment"),
                        "message_id": md["message_id"], "file_url": url,
                        "file_name": url.rsplit("/", 1)[-1], "file_size": 95000,
                        "mime_type": mime, "width": 500, "height": 375,
                        "is_spoiler": 0,
                    })


def _add_permission_overwrites(
    db: Session, ids: _IdAllocator, sink: _Sink, role_ids: dict[str, int],
    channel_db: dict[str, int], category_id: int,
) -> None:
    """Synthesize realistic channel + category permission overrides:
      • a STAFF-ONLY text channel — @everyone denied view, Mod/Admin allowed
        (renders as a private/lock channel);
      • a READ-ONLY channel — @everyone denied send_messages;
      • a CATEGORY overwrite — @everyone denied mention_everyone (inherited).
    Bit masks come from the permission catalog so they stay authoritative."""
    text_cids = list(channel_db.values())
    if len(text_cids) < 2:
        return
    view = permission_service.bit_mask(db, "view_channels")
    send = permission_service.bit_mask(db, "send_messages")
    mention = permission_service.bit_mask(db, "mention_everyone")
    everyone, mod, admin = role_ids["everyone"], role_ids["mod"], role_ids["admin"]

    staff_cid, readonly_cid = text_cids[-1], text_cids[0]

    def ov(channel_id: int, role_id: int, allow: int, deny: int) -> None:
        sink.channel_overwrites.append({
            "id": ids.take("overwrite"), "channel_id": channel_id,
            "role_id": role_id, "user_id": None,
            "allow_bits": str(allow), "deny_bits": str(deny),
        })

    # Staff-only channel: @everyone can't see it; Mod + Admin can.
    ov(staff_cid, everyone, 0, view)
    ov(staff_cid, mod, view, 0)
    ov(staff_cid, admin, view, 0)
    # Read-only channel: @everyone can view but not post.
    ov(readonly_cid, everyone, 0, send)
    # Category-level: @everyone can't ping @everyone here (children inherit).
    sink.category_overwrites.append({
        "id": ids.take("overwrite"), "category_id": category_id,
        "role_id": everyone, "user_id": None,
        "allow_bits": "0", "deny_bits": str(mention),
    })


def _assign_roles(
    sink: _Sink, server_id: int, owner_id: int, member_ids: list[int],
    role_ids: dict[str, int],
) -> None:
    """Owner→Admin, next few→Moderator, a swathe→Member, a couple→VIP.
    @everyone is implicit in Discord and not stored in user_roles."""
    def add(uid: int, key: str) -> None:
        sink.user_roles.append({
            "user_id": uid, "role_id": role_ids[key], "server_id": server_id,
            "assigned_at": _EPOCH,
        })

    add(owner_id, "admin")
    for uid in member_ids[1:4]:
        add(uid, "mod")
    for uid in member_ids[4:30]:
        add(uid, "member")
    for uid in member_ids[1:3]:
        add(uid, "vip")


def _build_stickers_emojis(
    ids: _IdAllocator, sink: _Sink, server_id: int, member_ids: list[int],
) -> None:
    uploader = member_ids[0] if member_ids else None
    for i in range(min(STICKERS_PER_SERVER, len(STICKER_POOL))):
        asset = STICKER_POOL[(server_id + i) % len(STICKER_POOL)]
        sink.stickers.append({
            "sticker_id": ids.take("sticker"), "server_id": server_id,
            "name": f"sticker{i + 1}", "description": "Server sticker",
            "tags": "fun", "format_type": "png", "type": "guild",
            "asset_url": asset, "available": 1, "uploader_id": uploader,
            "sort_value": i, "created_at": _EPOCH,
        })
    for i in range(EMOJIS_PER_SERVER):
        img = EMOJI_POOL[(server_id * 7 + i) % len(EMOJI_POOL)]
        sink.emojis.append({
            "emoji_id": ids.take("emoji"), "server_id": server_id,
            "name": f"emoji{i + 1}", "image_url": img, "is_animated": 0,
            "uploader_id": uploader, "available": 1, "created_at": _EPOCH,
        })


def _emit_message(
    ids: _IdAllocator, sink: _Sink, server_id: int, channel_id: int,
    m: dict[str, Any], member_ids: list[int],
    author_samples: dict[int, list[str]], emitted: set[int],
    channel_names: dict[str, str], member_set: set[int],
) -> int:
    author = m.get("author") or {}
    src_msg_id = str(m.get("id"))
    mid = ids.message[src_msg_id]
    if mid in emitted:
        return 0

    # Register mention users AND enroll them as members of this server, so the
    # client's member-list lookup resolves <@id> to the real name (a proper
    # mention pill) instead of the generic "@user" fallback.
    for men in (m.get("mentions") or []):
        muid = ids.user_id(str(men.get("id")), display=men.get("username"), rows=sink.users)
        if muid not in member_set:
            member_set.add(muid)
            sink.members.append({
                "server_id": server_id, "user_id": muid, "nickname": None,
                "joined_at": _EPOCH, "join_method": "discovery",
            })

    raw = (m.get("content") or "").strip()
    content = _clean_content(raw, ids, channel_names) if raw else ""
    attachments = m.get("attachments") or []
    # Skip messages that would render empty: no text AND no video/file (source
    # images are dropped, so an image-only post has nothing left to show).
    if not content and not _has_keepable_attachment(attachments):
        return 0

    emitted.add(mid)
    uid = ids.user_id(str(author.get("id")), display=author.get("username"),
                      rows=sink.users)
    created = _parse_ts(m.get("timestamp")) or _EPOCH
    edited = _parse_ts(m.get("edited_timestamp"))
    is_reply = m.get("type") == 19

    ref = m.get("message_reference") or {}
    ref_mid = ids.message.get(str(ref["message_id"])) if ref.get("message_id") else None
    reply_to = ref_mid if (is_reply and ref_mid and ref_mid != mid) else None

    sink.messages.append({
        "message_id": mid, "channel_id": channel_id, "user_id": uid,
        "content": content or None,
        "message_type": "reply" if reply_to else "default",
        "reply_to_message_id": reply_to, "flags": 0,
        # Pins are assigned by _add_pins_and_gifs (only ~20% of channels), not
        # from the source flag — keeps pin coverage realistic + controlled.
        "is_pinned": 0, "pinned_at": None,
        "tts": 1 if m.get("tts") else 0,
        "mentions_everyone": 1 if m.get("mention_everyone") else 0,
        "created_at": created, "edited_at": edited,
    })

    if reply_to:
        sink.references.append({
            "message_id": mid, "ref_type": "reply", "ref_channel_id": channel_id,
            "ref_server_id": server_id, "ref_message_id": reply_to,
        })
    if content and len(author_samples.get(uid, [])) < 6:
        author_samples.setdefault(uid, []).append(content)

    if m.get("mention_everyone"):
        sink.mentions.append({"message_id": mid, "kind": "everyone", "ref_id": 0})
    seen_mention: set[int] = set()
    for men in (m.get("mentions") or []):
        ref_uid = ids.user.get(str(men.get("id")))
        if ref_uid and ref_uid not in seen_mention:
            seen_mention.add(ref_uid)
            sink.mentions.append({"message_id": mid, "kind": "user", "ref_id": ref_uid})

    for att in attachments:
        ctype = (att.get("content_type") or "").lower()
        fname = str(att.get("filename") or "")
        low = fname.lower()
        is_video = ctype.startswith("video/") or low.endswith(_VIDEO_EXTS)
        is_image = ctype.startswith("image/") or low.endswith(_IMAGE_EXTS)
        is_file = (
            ctype.startswith(("application/", "text/", "audio/"))
            or low.endswith(_FILE_EXTS)
        )
        # Keep videos and generic files from the source. SKIP source images —
        # they're added back by _add_pins_and_gifs, capped/spread/de-duped per
        # channel from the diverse photo pool (so no walls of the same picture).
        if is_video and VIDEO_POOL:
            url = VIDEO_POOL[mid % len(VIDEO_POOL)]
            mime, display = "video/webm", url.rsplit("/", 1)[-1]
            width, height = att.get("width"), att.get("height")
        elif is_file and not is_image:
            url = FILE_PLACEHOLDER
            mime = (ctype[:128] or "application/octet-stream")
            display = fname or "file"
            width = height = None
        else:
            continue  # source image → handled by the per-channel image pass
        sink.attachments.append({
            "attachment_id": ids.take("attachment"), "message_id": mid,
            "file_url": url, "file_name": display,
            "file_size": att.get("size"), "mime_type": mime,
            "width": width, "height": height,
            "is_spoiler": 1 if fname.startswith("SPOILER_") else 0,
        })

    # Reactions → normalized unicode (custom-emoji images aren't in the dataset).
    if member_ids:
        for idx, r in enumerate((m.get("reactions") or [])[:MAX_EMOJIS_PER_MESSAGE]):
            emoji = r.get("emoji") or {}
            name = emoji.get("name") or ""
            if emoji.get("id") or not name or len(name) > 8:
                glyph = _UNICODE_REACTIONS[(mid + idx) % len(_UNICODE_REACTIONS)]
            else:
                glyph = name  # already a unicode emoji
            count = min(_safe_int(r.get("count"), 1) or 1, MAX_REACTION_USERS_PER_EMOJI)
            for i in range(count):
                ruid = member_ids[(mid + idx * 7 + i) % len(member_ids)]
                sink.reactions.append({
                    "reaction_id": ids.take("reaction"), "message_id": mid,
                    "user_id": ruid, "unicode_emoji": glyph,
                    "custom_emoji_id": None, "is_burst": 0, "created_at": created,
                })
    return 1


def _synthesize_threads(
    ids: _IdAllocator, sink: _Sink, server_id: int,
    by_channel: dict[str, list[dict[str, Any]]], channel_db: dict[str, int],
    channel_names: dict[str, str], owner_id: int,
) -> None:
    busiest = sorted(by_channel, key=lambda c: (-len(by_channel[c]), c))
    made = 0
    for src_ch in busiest:
        if made >= THREADS_PER_SERVER:
            break
        msgs = by_channel[src_ch]
        if len(msgs) < 12:
            continue
        parent_cid = channel_db[src_ch]
        window = msgs[-(5 + made * 6):-(made * 6) or None][:5]
        window_mids = [ids.message.get(str(x.get("id"))) for x in window]
        window_mids = [x for x in window_mids if x]
        if len(window_mids) < 3:
            continue
        tid = ids.take("channel")
        starter = window_mids[0]
        # Title from the first window message that makes a sensible one, else a
        # clean channel-derived fallback (never a bot command / bare id).
        thread_name = next(
            (t for t in (_good_title(x.get("content") or "") for x in window) if t),
            f"{channel_names.get(src_ch, 'general')} discussion"[:90],
        )
        created = next(
            (msg["created_at"] for msg in sink.messages if msg["message_id"] == starter),
            _EPOCH,
        )
        sink.channels.append({
            "channel_id": tid, "server_id": server_id,
            "parent_channel_id": parent_cid, "name": thread_name,
            "type": "public_thread", "position": 0,
            "last_message_id": window_mids[-1], "created_at": created,
        })
        sink.thread_meta.append({
            "channel_id": tid, "owner_id": owner_id, "starter_message_id": starter,
            "archived": 0, "auto_archive_duration": 4320, "locked": 0,
            "invitable": 1, "message_count": len(window_mids),
            "total_messages_sent": len(window_mids), "member_count": 1,
        })
        target = set(window_mids)
        owners: set[int] = set()
        for msg in sink.messages:
            if msg["message_id"] in target:
                msg["channel_id"] = tid
                owners.add(msg["user_id"])
        for ouid in list(owners)[:8]:
            sink.thread_members.append(
                {"channel_id": tid, "user_id": ouid, "joined_at": created}
            )
        made += 1


def _synthesize_forum(
    ids: _IdAllocator, sink: _Sink, server_id: int, category_id: int,
    messages: list[dict[str, Any]], owner_id: int, member_ids: list[int],
    channel_names: dict[str, str],
) -> None:
    if len(messages) < 30 or not member_ids:
        return
    forum_cid = ids.take("channel")
    sink.channels.append({
        "channel_id": forum_cid, "server_id": server_id,
        "category_id": category_id, "name": "forum", "type": "forum",
        "position": 900, "topic": "Community discussion threads",
        "created_at": _EPOCH,
    })
    tag_ids: list[int] = []
    for i, tname in enumerate(("Discussion", "Help", "Showcase")[:FORUM_TAGS_PER_FORUM]):
        tid = ids.take("forum_tag")
        tag_ids.append(tid)
        sink.forum_tags.append({
            "tag_id": tid, "channel_id": forum_cid, "name": tname,
            "moderated": 0, "position": i,
        })

    pool = [
        (str((m.get("author") or {}).get("id")),
         _clean_content((m.get("content") or "").strip(), ids, channel_names))
        for m in messages if (m.get("content") or "").strip()
    ]
    pool = [(a, t) for a, t in pool if t]
    if len(pool) < FORUM_POSTS_PER_FORUM * 3:
        return
    cursor = 0
    for p in range(FORUM_POSTS_PER_FORUM):
        post_cid = ids.take("channel")
        # Advance the cursor to a pool entry that makes a sensible post title
        # (skip bot commands / bare ids / junk); fall back to a topic name.
        while cursor < len(pool) and _good_title(pool[cursor][1]) is None:
            cursor += 1
        if cursor >= len(pool):
            break
        post_name = _good_title(pool[cursor][1]) or ("Discussion", "Questions", "Showcase")[p % 3]
        starter_uid = ids.user.get(pool[cursor][0]) or member_ids[0]
        sink.channels.append({
            "channel_id": post_cid, "server_id": server_id,
            "parent_channel_id": forum_cid, "name": post_name,
            "type": "public_thread", "position": p, "created_at": _EPOCH,
        })
        post_mids: list[int] = []
        for k in range(3):
            src_uid, text = pool[cursor % len(pool)]
            cursor += 1
            uid = ids.user.get(src_uid) or member_ids[k % len(member_ids)]
            mid = ids.take("message")
            post_mids.append(mid)
            sink.messages.append({
                "message_id": mid, "channel_id": post_cid, "user_id": uid,
                "content": text[:2000], "message_type": "default",
                "reply_to_message_id": None, "flags": 0, "is_pinned": 0,
                "pinned_at": None, "tts": 0, "mentions_everyone": 0,
                "created_at": _EPOCH, "edited_at": None,
            })
        sink.thread_meta.append({
            "channel_id": post_cid, "owner_id": starter_uid,
            "starter_message_id": post_mids[0], "archived": 0,
            "auto_archive_duration": 4320, "locked": 0, "invitable": 1,
            "message_count": len(post_mids), "total_messages_sent": len(post_mids),
            "member_count": 1,
        })
        sink.forum_post_tags.append(
            {"channel_id": post_cid, "tag_id": tag_ids[p % len(tag_ids)]}
        )
        sink.thread_members.append(
            {"channel_id": post_cid, "user_id": starter_uid, "joined_at": _EPOCH}
        )


def _reidentify_current_user(db: Session) -> None:
    """Replace the migration-seeded 'Navi' identity on the current user (id=1)
    with a real-person name + avatar. The row itself can't be deleted — the whole
    app treats user_id=1 as the signed-in user — so we re-identify it in place."""
    avatar = IMAGE_POOL[0] if IMAGE_POOL else (STICKER_POOL[0] if STICKER_POOL else None)
    db.execute(
        sa.update(User)
        .where(User.user_id == CURRENT_USER_ID)
        .values(
            username=CURRENT_USER_HANDLE,
            display_name=CURRENT_USER_NAME,
            email=f"{CURRENT_USER_HANDLE}@unveiled.invalid",
            avatar_url=avatar,
        )
    )
    db.flush()


def _enroll_current_user(sink: _Sink) -> None:
    # The current user joins every imported server; in the first
    # ADMIN_SERVER_COUNT of them they also get the Admin role (administrator
    # permission) so Server Settings + Channel Settings are accessible.
    admin_by_server = {
        r["server_id"]: r["role_id"] for r in sink.roles if r["name"] == "Admin"
    }
    for i, srv in enumerate(sink.servers):
        sid = srv["server_id"]
        sink.members.append({
            "server_id": sid, "user_id": CURRENT_USER_ID,
            "nickname": None, "joined_at": _EPOCH, "join_method": "discovery",
        })
        if i < ADMIN_SERVER_COUNT and sid in admin_by_server:
            sink.user_roles.append({
                "user_id": CURRENT_USER_ID, "role_id": admin_by_server[sid],
                "server_id": sid, "assigned_at": _EPOCH,
            })


def _build_dms(
    ids: _IdAllocator, sink: _Sink, author_samples: dict[int, list[str]],
) -> None:
    candidates = sorted(
        uid for uid, lines in author_samples.items()
        if len(lines) >= 3 and uid != CURRENT_USER_ID
    )
    if not candidates:
        return
    dm_users = candidates[:DM_COUNT]
    msg_id = ids._next["message"]

    def _dm_message(channel_id: int, uid: int, text: str, ts: datetime) -> None:
        nonlocal msg_id
        sink.messages.append({
            "message_id": msg_id, "channel_id": channel_id, "user_id": uid,
            "content": text[:2000], "message_type": "default",
            "reply_to_message_id": None, "flags": 0, "is_pinned": 0,
            "pinned_at": None, "tts": 0, "mentions_everyone": 0,
            "created_at": ts, "edited_at": None,
        })
        msg_id += 1

    base_ts = datetime(2024, 6, 1, 12, 0, 0)
    for other in dm_users:
        cid = ids.take("channel")
        sink.channels.append({
            "channel_id": cid, "server_id": None, "name": None, "type": "dm",
            "position": 0, "created_at": base_ts,
        })
        sink.channel_members.append({"channel_id": cid, "user_id": CURRENT_USER_ID, "joined_at": base_ts})
        sink.channel_members.append({"channel_id": cid, "user_id": other, "joined_at": base_ts})
        for i, text in enumerate(author_samples[other][:5]):
            _dm_message(cid, CURRENT_USER_ID if i % 2 == 0 else other, text, base_ts)

    if len(candidates) >= GROUP_DM_SIZE:
        gid = ids.take("channel")
        members = candidates[:GROUP_DM_SIZE]
        sink.channels.append({
            "channel_id": gid, "server_id": None, "name": "Squad",
            "type": "group_dm", "position": 0, "created_at": base_ts,
        })
        sink.channel_members.append({"channel_id": gid, "user_id": CURRENT_USER_ID, "joined_at": base_ts})
        for other in members:
            sink.channel_members.append({"channel_id": gid, "user_id": other, "joined_at": base_ts})
        for other in members:
            for text in author_samples[other][:2]:
                _dm_message(gid, other, text, base_ts)

    ids._next["message"] = msg_id


def _flush_all(db: Session, sink: _Sink) -> None:
    _bulk(db, User, sink.users)
    _bulk(db, Server, sink.servers)
    _bulk(db, Role, sink.roles)
    _bulk(db, RolePermission, sink.role_permissions)
    _bulk(db, ServerCategory, sink.categories)
    _bulk(db, CustomEmoji, sink.emojis)
    _bulk(db, Channel, sink.channels)
    _bulk(db, ChannelPermissionOverwrite, sink.channel_overwrites)
    _bulk(db, CategoryPermissionOverwrite, sink.category_overwrites)
    _bulk(db, ServerMember, sink.members)
    _bulk(db, UserRole, sink.user_roles)
    _bulk(db, ServerSettings, sink.server_settings)
    _bulk(db, ServerEngagement, sink.server_engagement)
    _bulk(db, Sticker, sink.stickers)
    _bulk(db, ForumTag, sink.forum_tags)
    _bulk(db, Message, sink.messages)
    _bulk(db, MessageReference, sink.references)
    _bulk(db, MessageAttachment, sink.attachments)
    _bulk(db, MessageMention, sink.mentions)
    _bulk(db, Reaction, sink.reactions)
    _bulk(db, PinnedMessage, sink.pinned)
    _bulk(db, Poll, sink.polls)
    _bulk(db, PollAnswer, sink.poll_answers)
    _bulk(db, PollVote, sink.poll_votes)
    _bulk(db, ThreadMetadata, sink.thread_meta)
    _bulk(db, ThreadMember, sink.thread_members)
    _bulk(db, ForumPostTag, sink.forum_post_tags)
    _bulk(db, ChannelMember, sink.channel_members)
