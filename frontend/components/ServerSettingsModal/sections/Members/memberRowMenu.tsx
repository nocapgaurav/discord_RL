import React from "react";
import type { MenuItem } from "@/components/ServerChannelSidebar/ContextMenu";
import { roleColorHex } from "@/lib/roleColor";
import type { GuildMember, Role } from "@/lib/discord";
import styles from "./memberRowMenu.module.css";

/** Timeout durations offered in the "Timeout" submenu (label → milliseconds). */
const TIMEOUT_DURATIONS: { label: string; ms: number }[] = [
  { label: "60 Secs", ms: 60_000 },
  { label: "5 Mins", ms: 5 * 60_000 },
  { label: "10 Mins", ms: 10 * 60_000 },
  { label: "1 Hour", ms: 60 * 60_000 },
  { label: "1 Day", ms: 24 * 60 * 60_000 },
  { label: "1 Week", ms: 7 * 24 * 60 * 60_000 },
];

/** Effective-permission flags the menu needs (resolved by the caller). */
export interface MemberMenuPerms {
  manageNicknames: boolean;
  changeNickname: boolean;
  manageRoles: boolean;
  timeoutMembers: boolean;
  kickMembers: boolean;
  banMembers: boolean;
  isOwner: boolean;
}

/** Action callbacks the menu items invoke. */
export interface MemberMenuActions {
  onProfile: () => void;
  onMessage: () => void;
  onChangeNickname: () => void;
  onIgnore: () => void;
  onBlock: () => void;
  onToggleRole: (roleId: number, assigned: boolean) => void;
  onTimeout: (durationMs: number) => void;
  onRemoveTimeout: () => void;
  onKick: () => void;
  onBan: () => void;
  onTransferOwner: () => void;
  onOpenModView: () => void;
}

export interface MemberMenuArgs {
  member: GuildMember;
  memberName: string;
  /** The row belongs to the current user. */
  isSelf: boolean;
  /** Mirrors the backend `can_manage_target`: true if the current user may
   *  manage this member — the owner may manage anyone (incl. themselves);
   *  everyone else only non-owner members they outrank. Role/nickname edits use
   *  this directly; self-destructive actions add a `!isSelf` guard. */
  canManageTarget: boolean;
  /** The member is currently timed out (timeout expiry is in the future). */
  timedOut: boolean;
  perms: MemberMenuPerms;
  /** Assignable (non-`@everyone`) roles for the Roles submenu. */
  roles: Role[];
  actions: MemberMenuActions;
}

/**
 * Builds the member 3-dot context menu, matching Discord's member-table menu.
 * Every item is permission-gated, so a viewer only sees actions they may take
 * (e.g. Ban requires `ban_members`; Transfer Ownership requires being the
 * owner). Groups are separated like the reference, and separators only appear
 * between groups that actually have visible items — no orphan dividers.
 */
export function buildMemberMenuItems(args: MemberMenuArgs): MenuItem[] {
  const { member, memberName, isSelf, canManageTarget, timedOut, perms, roles, actions } = args;

  // ── Group 1: profile / message ───────────────────────────────────────────
  const group1: MenuItem[] = [{ label: "Profile", onClick: actions.onProfile }];
  if (!isSelf) group1.push({ label: "Message", onClick: actions.onMessage });

  // ── Group 2: nickname / relationship ──────────────────────────────────────
  const group2: MenuItem[] = [];
  const canChangeNickname = isSelf
    ? perms.changeNickname
    : perms.manageNicknames && canManageTarget;
  if (canChangeNickname) {
    group2.push({ label: "Change Nickname", onClick: actions.onChangeNickname });
  }
  if (!isSelf) {
    group2.push({ label: "Ignore", onClick: actions.onIgnore });
    group2.push({ label: "Block", danger: true, onClick: actions.onBlock });
  }

  // ── Group 3: moderation ────────────────────────────────────────────────────
  const group3: MenuItem[] = [];
  if (perms.manageRoles && canManageTarget && roles.length > 0) {
    const assignedIds = new Set(member.role_ids ?? []);
    group3.push({
      label: "Roles",
      submenu: roles.map((r) => {
        const assigned = assignedIds.has(r.role_id);
        return {
          label: r.name,
          leadingNode: (
            <span
              className={styles.roleDot}
              style={{ backgroundColor: roleColorHex(r.color) ?? "var(--role-default-color)" }}
            />
          ),
          // Every role shows a checkbox (empty → not assigned, blue-checked →
          // assigned), matching Discord's Roles submenu. Clicking the row toggles.
          trailingNode: (
            <span className={`${styles.roleCheckbox} ${assigned ? styles.roleCheckboxChecked : ""}`} />
          ),
          onClick: () => actions.onToggleRole(r.role_id, assigned),
        };
      }),
    });
  }
  const canModerate =
    perms.manageNicknames ||
    perms.manageRoles ||
    perms.timeoutMembers ||
    perms.kickMembers ||
    perms.banMembers;
  if (canModerate) {
    group3.push({ label: "Open in Mod View", onClick: actions.onOpenModView });
  }
  if (perms.timeoutMembers && !isSelf && canManageTarget) {
    const durationItems: MenuItem[] = TIMEOUT_DURATIONS.map((d) => ({
      label: d.label,
      onClick: () => actions.onTimeout(d.ms),
    }));
    if (timedOut) {
      durationItems.push({
        label: "Remove Timeout",
        danger: true,
        separator: true,
        onClick: actions.onRemoveTimeout,
      });
    }
    group3.push({ label: `Timeout ${memberName}`, danger: true, submenu: durationItems });
  }
  if (perms.kickMembers && !isSelf && canManageTarget) {
    group3.push({ label: `Kick ${memberName}`, danger: true, onClick: actions.onKick });
  }
  if (perms.banMembers && !isSelf && canManageTarget) {
    group3.push({ label: `Ban ${memberName}`, danger: true, onClick: actions.onBan });
  }

  // ── Group 4: transfer ownership (owner only, never on self) ────────────────
  const group4: MenuItem[] = [];
  if (perms.isOwner && !isSelf) {
    group4.push({ label: "Transfer Ownership", danger: true, onClick: actions.onTransferOwner });
  }

  // Flatten, inserting a separator before each non-empty group after the first.
  const groups = [group1, group2, group3, group4].filter((g) => g.length > 0);
  return groups.flatMap((g, gi) =>
    gi === 0 ? g : [{ ...g[0], separator: true }, ...g.slice(1)],
  );
}
