"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckBoldIcon,
  ChevronRightIcon,
  CloseIcon,
  InfoIcon,
  ShrinkIcon,
} from "@/components/icons";
import styles from "./ForumGetStarted.module.css";

/** Identifies each of the five onboarding steps Discord shows on a fresh forum. */
export type GetStartedStepId =
  | "permissions"
  | "guidelines"
  | "tags"
  | "reaction"
  | "first-post";

interface StepDef {
  id: GetStartedStepId;
  title: string;
  description: string;
}

const STEPS: StepDef[] = [
  {
    id: "permissions",
    title: "Set recommended permissions",
    description: "Forums that let everyone post typically see more engagement.",
  },
  {
    id: "guidelines",
    title: "Create post guidelines",
    description: "Make rules for posters to follow.",
  },
  {
    id: "tags",
    title: "Create tags",
    description: "Help people organise their posts into subcategories and filter searches.",
  },
  {
    id: "reaction",
    title: "Set a default reaction for posts",
    description: "Choose the default emoji people will use to react to a post.",
  },
  {
    id: "first-post",
    title: "Make the first post!",
    description: "Start the conversation and get things going.",
  },
];

interface ForumGetStartedProps {
  /** Forum channel id — namespaces the localStorage dismiss/collapse keys. */
  forumId: number;
  /** Which steps are complete, derived from real forum data by the parent. */
  completed: Record<GetStartedStepId, boolean>;
  /** Optional per-step click handlers — wired to sub-flows later. No-op for now. */
  onStepClick?: (id: GetStartedStepId) => void;
  /** Controlled visibility (info-icon toggle). When provided, it overrides the
   *  internal localStorage dismiss state; `false` hides, `true` shows. Leave
   *  undefined for the legacy empty-forum auto-show behaviour. */
  open?: boolean;
  /** Called when the user clicks the X — the parent should flip its `open` to
   *  false. Only used in the controlled (info-icon) mode. */
  onDismiss?: () => void;
}

const dismissKey = (forumId: number) => `discord:forumGetStarted:dismissed:${forumId}`;
const collapseKey = (forumId: number) => `discord:forumGetStarted:collapsed:${forumId}`;

/**
 * Moderator-only "Get Started" onboarding checklist shown at the top of a fresh
 * forum. Mirrors Discord: a header with completion count + "Only moderators can
 * see this" pill, a collapse (minimize) toggle, a dismiss (X), and five step
 * rows whose completion ticks are derived from real forum data. Collapse and
 * dismiss states persist per-forum in localStorage.
 */
export default function ForumGetStarted({
  forumId,
  completed,
  onStepClick,
  open,
  onDismiss,
}: ForumGetStartedProps) {
  const controlled = open !== undefined;
  // SSR-safe: start hidden/expanded, then hydrate from localStorage.
  const [dismissed, setDismissed] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setDismissed(window.localStorage.getItem(dismissKey(forumId)) === "1");
    setCollapsed(window.localStorage.getItem(collapseKey(forumId)) === "1");
    setHydrated(true);
  }, [forumId]);

  const handleDismiss = useCallback(() => {
    // Controlled (info-icon) mode: let the parent close it. Uncontrolled
    // (empty-forum auto-show) mode: persist the dismiss to localStorage.
    if (controlled) {
      onDismiss?.();
      return;
    }
    setDismissed(true);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(dismissKey(forumId), "1");
    }
  }, [controlled, onDismiss, forumId]);

  const handleToggleCollapse = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        window.localStorage.setItem(collapseKey(forumId), next ? "1" : "0");
      }
      return next;
    });
  }, [forumId]);

  const completedCount = useMemo(
    () => STEPS.filter((s) => completed[s.id]).length,
    [completed],
  );

  // Controlled mode: `open` is the source of truth (info-icon toggle).
  // Uncontrolled: render once hydrated and not locally dismissed.
  if (controlled) {
    if (!open) return null;
  } else if (!hydrated || dismissed) {
    return null;
  }

  return (
    <div className={styles.panel}>
      <div className={styles.body}>
        <div className={styles.headerRow}>
          <h2 className={styles.title}>Get Started</h2>
          <h3 className={styles.count}>({completedCount} of {STEPS.length} Completed)</h3>
          <div className={styles.modOnly}>
            <InfoIcon width={12} height={12} />
            Only moderators can see this
          </div>
          <button
            type="button"
            className={styles.iconButton}
            aria-label={collapsed ? "Expand" : "Collapse"}
            onClick={handleToggleCollapse}
          >
            <ShrinkIcon width={16} height={16} />
          </button>
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Dismiss"
            onClick={handleDismiss}
          >
            <CloseIcon width={16} height={16} />
          </button>
        </div>

        {!collapsed && (
          <ol className={styles.steps}>
            {STEPS.map((step) => {
              const done = completed[step.id];
              return (
                <li key={step.id} className={styles.step}>
                  <button
                    type="button"
                    className={styles.stepButton}
                    aria-label={step.title}
                    onClick={() => onStepClick?.(step.id)}
                  >
                    <span
                      className={`${styles.statusDot} ${done ? styles.statusDotDone : ""}`}
                      aria-hidden="true"
                    >
                      {done && <CheckBoldIcon width={14} height={14} />}
                    </span>
                    <span className={styles.stepText}>
                      <span
                        className={`${styles.stepTitle} ${done ? styles.stepTitleDone : ""}`}
                      >
                        {step.title}
                      </span>
                      <span
                        className={`${styles.stepDescription} ${done ? styles.stepDescriptionDone : ""}`}
                      >
                        {step.description}
                      </span>
                    </span>
                    <ChevronRightIcon
                      width={12}
                      height={12}
                      className={styles.stepChevron}
                    />
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
