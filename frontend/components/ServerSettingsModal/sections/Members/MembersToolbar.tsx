"use client";

import React from "react";
import SearchInput from "@/components/common/SearchInput";
import { SortIcon } from "@/components/icons";
import styles from "./MembersToolbar.module.css";

interface Props {
  query: string;
  onQueryChange: (v: string) => void;
  onSearchSubmit: () => void;
  onSortClick: (e: React.MouseEvent) => void;
  onPruneClick: () => void;
  canPrune: boolean;
}

export default function MembersToolbar({
  query,
  onQueryChange,
  onSearchSubmit,
  onSortClick,
  onPruneClick,
  canPrune,
}: Props) {
  return (
    <div className={styles.toolbar}>
      <h2 className={styles.title}>Recent Members</h2>
      <div className={styles.actions}>
        <div className={styles.searchWrap}>
          <SearchInput
            value={query}
            onChange={onQueryChange}
            onSubmit={onSearchSubmit}
            placeholder="Search by username or id"
            ariaLabel="Search members by username or id"
          />
        </div>
        <button type="button" className={styles.toolBtn} onClick={onSortClick}>
          <SortIcon width={18} height={18} />
          Sort
        </button>
        {canPrune && (
          <button
            type="button"
            className={`${styles.toolBtn} ${styles.prune}`}
            onClick={onPruneClick}
          >
            Prune
          </button>
        )}
      </div>
    </div>
  );
}
