"use client";

import React from "react";
import { ToggleSwitch } from "@/components/common/ToggleSwitch";
import { hasBit } from "@/lib/permissions";
import type { Permission } from "@/lib/discord";
import styles from "./PermissionCategory.module.css";

interface Props {
  title: string;
  permissions: Permission[];
  bits: bigint;
  onToggleBit: (pos: number, on: boolean) => void;
}

/** Derive a human label from the permission key (e.g. `manage_channels` →
 *  "Manage Channels"); the catalog has no display-label field. */
function permLabel(p: Permission): string {
  return p.key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function PermissionCategory({ title, permissions, bits, onToggleBit }: Props) {
  return (
    <section className={styles.category}>
      <h4 className={styles.title}>{title}</h4>
      <div className={styles.rows}>
        {permissions.map((p) => (
          <div key={p.id} className={styles.row}>
            <div className={styles.text}>
              <span className={styles.permName}>{permLabel(p)}</span>
              {p.description && <span className={styles.permDesc}>{p.description}</span>}
            </div>
            <ToggleSwitch
              checked={hasBit(bits, p.bit_position)}
              onChange={(on) => onToggleBit(p.bit_position, on)}
              label={permLabel(p)}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
