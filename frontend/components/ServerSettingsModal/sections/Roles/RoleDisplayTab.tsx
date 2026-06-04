"use client";

import React from "react";
import { ToggleSwitch } from "@/components/common/ToggleSwitch";
import BannerColorPicker from "@/components/common/BannerColorPicker";
import Tooltip from "@/components/common/Tooltip";
import { DISCORD_FOLDER_COLORS } from "@/lib/colorUtils";
import { roleColorHex, hexToInt } from "@/lib/roleColor";
import RoleStyleSection from "./RoleStyleSection";
import RoleIconSection from "./RoleIconSection";
import type { RoleDraft } from "./types";
import styles from "./RoleDisplayTab.module.css";

interface Props {
  draft: RoleDraft;
  isDefault: boolean;
  onChange: (patch: Partial<RoleDraft>) => void;
}

/** Discord's "default" role colour swatch (shown when `color === 0`). */
const DEFAULT_PICKER_HEX = "#99aab5";

export default function RoleDisplayTab({ draft, isDefault, onChange }: Props) {
  const currentHex = roleColorHex(draft.color);
  const presetRows = [DISCORD_FOLDER_COLORS.slice(0, 10), DISCORD_FOLDER_COLORS.slice(10, 20)];

  return (
    <div className={styles.tab}>
      <div className={styles.field}>
        <label className={styles.label} htmlFor="role-name-input">
          Role name
        </label>
        <input
          id="role-name-input"
          type="text"
          className={styles.input}
          value={draft.name}
          maxLength={100}
          disabled={isDefault}
          onChange={(e) => onChange({ name: e.target.value })}
        />
      </div>

      {!isDefault && <RoleStyleSection />}

      <div className={styles.field}>
        <span className={styles.label}>Role color</span>
        <p className={styles.help}>
          Members use the color of the highest role they have on the roles list.
        </p>
        <div className={styles.colorRow}>
          <button
            type="button"
            className={`${styles.defaultSwatch} ${draft.color === 0 ? styles.swatchSelected : ""}`}
            aria-label="Default color"
            aria-pressed={draft.color === 0}
            onClick={() => onChange({ color: 0 })}
          />
          <BannerColorPicker
            color={currentHex ?? DEFAULT_PICKER_HEX}
            onChange={(hex) => onChange({ color: hexToInt(hex) })}
          />
          <div className={styles.presets}>
            {presetRows.map((row, ri) => (
              <div key={ri} className={styles.presetRow}>
                {row.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`${styles.preset} ${
                      currentHex?.toLowerCase() === c.toLowerCase() ? styles.swatchSelected : ""
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={c}
                    onClick={() => onChange({ color: hexToInt(c) })}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      {!isDefault && <RoleIconSection />}

      <div className={styles.toggleRow}>
        <div className={styles.toggleText}>
          <span className={styles.toggleTitle}>
            Display role members separately from online members
          </span>
          <span className={styles.toggleHelp}>
            Members with this role appear in their own group in the member list.
          </span>
        </div>
        <ToggleSwitch
          checked={draft.hoist}
          onChange={(v) => onChange({ hoist: v })}
          label="Display role members separately"
        />
      </div>

      <div className={styles.toggleRow}>
        <div className={styles.toggleText}>
          <span className={styles.toggleTitle}>Allow anyone to @mention this role</span>
          <span className={styles.toggleHelp}>
            Note: Members with “Mention @everyone, @here, and All Roles” can always mention this role.
          </span>
        </div>
        <ToggleSwitch
          checked={draft.mentionable}
          onChange={(v) => onChange({ mentionable: v })}
          label="Allow anyone to mention this role"
        />
      </div>

      <div className={styles.toggleRow}>
        <div className={styles.toggleText}>
          <span className={styles.toggleTitle}>View server as role</span>
          <span className={styles.toggleHelp}>
            Temporarily preview the server as if you only had this role.
          </span>
        </div>
        <Tooltip label="Coming soon">
          <span className={styles.viewAsWrap}>
            <button type="button" className={styles.viewAsBtn} disabled>
              View As Role
            </button>
          </span>
        </Tooltip>
      </div>
    </div>
  );
}
