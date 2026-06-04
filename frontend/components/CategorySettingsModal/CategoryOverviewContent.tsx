"use client";

import React, { useEffect, useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import type { Category } from "@/lib/discord";
import SettingsSaveBar from "../ChannelSettingsModal/SettingsSaveBar";
import { useChannelSettings } from "../ChannelSettingsModal/ChannelSettingsContext";
import styles from "../ChannelSettingsModal/OverviewContent.module.css";

interface Props {
  category: Category;
}

/** Category Overview tab — just the name for now (the "Private" toggle is
 *  deferred). Reuses the channel Overview's field/label/input styling so the
 *  two settings surfaces stay visually identical. */
export default function CategoryOverviewContent({ category }: Props) {
  const [name, setName] = useState(category.name);
  const [saving, setSaving] = useState(false);
  const { mutate } = useSWRConfig();
  const { setDirty } = useChannelSettings();

  useEffect(() => {
    setName(category.name);
  }, [category]);

  const isDirty = name !== category.name;

  useEffect(() => {
    setDirty(isDirty);
    return () => setDirty(false);
  }, [isDirty, setDirty]);

  const handleSave = async () => {
    if (saving || !isDirty) return;
    const value = name.trim();
    if (!value) return;
    setSaving(true);
    try {
      await mutationFetcher(
        GUILD_ENDPOINTS.category(category.server_id, category.category_id),
        { method: "PATCH", body: { name: value } },
      );
      await mutate(GUILD_ENDPOINTS.categories(category.server_id));
    } catch (err) {
      console.error("Failed to save category", err);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => setName(category.name);

  return (
    <div className={styles.root}>
      <h1 className={styles.heading}>Overview</h1>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="cat-name">
          Category Name
        </label>
        <div className={styles.inputWrap}>
          <input
            id="cat-name"
            type="text"
            className={styles.input}
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
      </div>

      <SettingsSaveBar
        visible={isDirty}
        saving={saving}
        onSave={handleSave}
        onReset={handleReset}
      />
    </div>
  );
}
