"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import { roleColorHex } from "@/lib/roleColor";
import type { GuildMember } from "@/lib/discord";
import type { ProfilePopoutUser } from "@/components/MessageItem";
import Avatar from "@/components/common/Avatar";
import styles from "./RoleMembersPopout.module.css";

interface Props {
  /** Guild whose members to filter — null/0 means no fetch (e.g. a DM). */
  serverId: number;
  /** The clicked role's id; members are filtered to those carrying it. */
  roleId: number;
  /** Role display name + colour for the header tint. */
  roleName: string;
  /** Integer role colour (`0` = none). */
  roleColor: number;
  /** Click-target rect; the card positions itself relative to this. */
  anchorRect: DOMRect;
  /** Open a member's profile popout (parent owns the UserPopoutCard). */
  onMemberClick: (rect: DOMRect, user: ProfilePopoutUser) => void;
  onClose: () => void;
}

const CARD_WIDTH = 240;
const MARGIN = 8;
const ESTIMATED_HEIGHT = 320;

/** Member display name, mirroring the member-list precedence. */
function memberName(m: GuildMember): string {
  return m.nickname ?? m.display_name ?? m.username ?? "user";
}

/**
 * Popout listing every member carrying a given role — opened by clicking a
 * `@role` mention pill in a message. Header shows "<RoleName> — N"; each row is
 * an avatar + name (name tinted by the role colour, matching Discord), and
 * clicking a row opens that member's profile popout. Members are derived from
 * the guild member list filtered by `role_ids` — no new endpoint.
 */
export default function RoleMembersPopout({
  serverId,
  roleId,
  roleName,
  roleColor,
  anchorRect,
  onMemberClick,
  onClose,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const { data: members } = useSWR<GuildMember[]>(
    serverId ? GUILD_ENDPOINTS.members(serverId) : null,
    fetcher,
  );

  const inRole = useMemo(
    () =>
      (members ?? [])
        .filter((m) => (m.role_ids ?? []).includes(roleId))
        .sort((a, b) =>
          memberName(a).toLowerCase().localeCompare(memberName(b).toLowerCase()),
        ),
    [members, roleId],
  );

  const [pos, setPos] = useState<React.CSSProperties | null>(null);
  // Re-run when the member list resolves (height changes) so the bottom-clamp
  // uses the real rendered height, not an estimate. Measured in a layout
  // effect to avoid a one-frame flash at the wrong spot.
  useLayoutEffect(() => {
    // Prefer the right of the mention; flip to the left when it would overflow
    // the right edge. Then clamp into the viewport on both axes so it never
    // runs off-page — using the popout's actual height so a short popout stays
    // glued to the mention even near the viewport bottom.
    const fitsRight =
      anchorRect.right + MARGIN + CARD_WIDTH <= window.innerWidth - MARGIN;
    const rawLeft = fitsRight
      ? anchorRect.right + MARGIN
      : anchorRect.left - CARD_WIDTH - MARGIN;
    const left = Math.min(
      Math.max(MARGIN, rawLeft),
      Math.max(MARGIN, window.innerWidth - CARD_WIDTH - MARGIN),
    );
    const height = ref.current?.offsetHeight ?? ESTIMATED_HEIGHT;
    const top = Math.max(
      MARGIN,
      Math.min(anchorRect.top, window.innerHeight - height - MARGIN),
    );
    setPos({ position: "fixed", left, top, width: CARD_WIDTH, zIndex: 1000 });
  }, [anchorRect, inRole.length]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      // Stay open while interacting with the member profile card this popout
      // spawned — only close on a click truly outside both surfaces.
      if (ref.current?.contains(target)) return;
      if ((target as HTMLElement).closest?.("[data-user-popout]")) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const headerHex = roleColorHex(roleColor);
  const headerStyle = headerHex
    ? ({ color: headerHex } as React.CSSProperties)
    : undefined;

  // Render off-screen-but-measurable until positioned, so the layout effect can
  // read the real height before the first visible paint.
  const style: React.CSSProperties = pos ?? {
    position: "fixed",
    left: 0,
    top: 0,
    width: CARD_WIDTH,
    zIndex: 1000,
    visibility: "hidden",
  };

  return createPortal(
    <div ref={ref} data-role-popout className={styles.popout} style={style} role="dialog" aria-label={`${roleName} members`}>
      <div className={styles.header}>
        {roleName} — {inRole.length}
      </div>
      <div className={styles.list}>
        {inRole.map((m) => (
          <button
            key={m.user_id}
            type="button"
            className={styles.row}
            style={headerStyle}
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              onMemberClick(rect, {
                user_id: m.user_id,
                username: m.username ?? memberName(m),
                display_name: m.display_name,
                avatar_url: m.avatar_url ?? m.user_avatar_url,
                status: m.status ?? undefined,
              });
            }}
          >
            <Avatar
              src={m.avatar_url ?? m.user_avatar_url ?? null}
              alt={memberName(m)}
              seed={m.user_id}
              size={24}
            />
            <span className={styles.name}>{memberName(m)}</span>
          </button>
        ))}
        {inRole.length === 0 && (
          <div className={styles.empty}>No members have this role.</div>
        )}
      </div>
    </div>,
    document.body,
  );
}
