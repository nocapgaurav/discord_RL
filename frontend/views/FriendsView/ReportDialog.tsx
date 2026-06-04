"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { createPortal } from "react-dom";
import Avatar from "@/components/common/Avatar/Avatar";
import {
  CheckIcon,
  ChevronRightLargeIcon,
  CloseIcon,
  InfoIcon,
} from "@/components/icons";
import type { UserSummary } from "./UserProfileModal";
import styles from "./ReportDialog.module.css";

interface Props {
  open: boolean;
  user: UserSummary;
  onClose: () => void;
  /** Switch the parent's dialog state to the Ignore confirmation flow. Called
   *  when the user clicks the "Ignore" action on the Report-Submitted success
   *  step. */
  onSwitchToIgnore?: () => void;
  /** Mirror of {@link onSwitchToIgnore} for the Block action. */
  onSwitchToBlock?: () => void;
  /** Fired once when the report reaches the "submitted" success step — used by
   *  the DM view to drop the reported conversation from the DM list. */
  onSubmitted?: () => void;
}

/* ── Step machine ─────────────────────────────────────────────────────── */
type Step =
  | "intro"
  | "what"
  | "happening"
  | "abuse-sub"
  | "abuse-sexual"
  | "abuse-threat"
  | "abuse-minor"
  | "impersonation-sub"
  | "something-else-sub"
  | "summary"
  | "submitted";

/* "What are you reporting?" checkbox options. */
const WHAT_OPTIONS = [
  { id: "photo", title: "Their photo", desc: "Avatar and/or banner image" },
  { id: "name", title: "Their name", desc: "Username and/or display name" },
  {
    id: "descriptors",
    title: "Their text descriptors",
    desc: "About me, status, and/or pronouns",
  },
  {
    id: "server-tag",
    title: "Their server tag",
    desc: "Custom tag shown beside username",
  },
] as const;
type WhatId = (typeof WHAT_OPTIONS)[number]["id"];

/* "What's happening?" primary categories — each has a follow-up Step. */
const HAPPENING_OPTIONS: { label: string; next: Step }[] = [
  { label: "Spam", next: "summary" },
  { label: "Abuse or harassment", next: "abuse-sub" },
  { label: "Hate speech or glorifying violence", next: "summary" },
  { label: "Impersonation, scam, or fraud", next: "impersonation-sub" },
  { label: "Something else", next: "something-else-sub" },
];

const ABUSE_SUB: { label: string; next: Step }[] = [
  { label: "Promoting hate based on identity or vulnerability", next: "summary" },
  { label: "Explicit, graphic, or unwanted sexual content", next: "abuse-sexual" },
  { label: "Threatening violence or real world harm", next: "abuse-threat" },
  { label: "Content involving a minor", next: "abuse-minor" },
];
const ABUSE_SEXUAL = [
  "Gore, animal cruelty, or violent shock content",
  "Unwanted adult sexual images",
  "Degrading adult pornography",
  "Revenge porn or a threat to share it",
  "Sexual content or behavior involving a minor",
];
const ABUSE_THREAT = [
  "A threat to physically hurt me or someone else",
  "Celebrating or glorifying acts of violence",
];
const ABUSE_MINOR = [
  "Illustration that sexualizes minors, such as lolicon, shotacon, or cub",
  "This person's profile talks about minors in a sexual way",
  "The person is a minor and their profile includes sexual content",
  "Photo or video depicting real world child sexual abuse",
];
const IMPERSONATION_SUB = [
  "Impersonating an employee or support agent",
  "Impersonating me or someone I know",
  "Impersonating a celebrity or public figure",
  "Impersonating a business or organization",
  "Scamming or defrauding",
];
const SOMETHING_ELSE_SUB = [
  "This person is too young to use Discord",
  "The profile mentions self-harm or suicide",
  "Distributing stolen accounts or credit cards",
  "Selling drugs or other illegal goods",
  "Hacks, cheats, phishing or malicious links",
  "The profile exposes private identifying information",
];

export default function ReportDialog({
  open,
  user,
  onClose,
  onSwitchToIgnore,
  onSwitchToBlock,
  onSubmitted,
}: Props) {
  const [history, setHistory] = useState<Step[]>(["intro"]);
  const step = history[history.length - 1];

  const [selectedWhat, setSelectedWhat] = useState<WhatId[]>([]);
  /** Accumulated user-facing label trail shown on the final Summary screen. */
  const [trail, setTrail] = useState<string[]>([]);

  /* Reset state every time the dialog opens. */
  useEffect(() => {
    if (open) {
      setHistory(["intro"]);
      setSelectedWhat([]);
      setTrail([]);
    }
  }, [open]);

  /* Escape closes. */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const displayName = user.display_name ?? user.username;

  function goNext(next: Step, label?: string) {
    setHistory((h) => [...h, next]);
    if (label) setTrail((t) => [...t, label]);
  }
  function goBack() {
    setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h));
    // Drop the most-recent breadcrumb on back to keep trail in sync.
    setTrail((t) => (t.length > 0 ? t.slice(0, -1) : t));
  }

  function toggleWhat(id: WhatId) {
    setSelectedWhat((sel) =>
      sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id],
    );
  }

  /* ── Step renderers ────────────────────────────────────────────────── */
  let stepContent: React.ReactNode;
  let footer: React.ReactNode;

  if (step === "intro") {
    stepContent = (
      <>
        <header className={styles.headerBlock}>
          <h2 className={styles.title}>Report User Profile</h2>
          <p className={styles.subtitle}>
            Reports help us keep Discord safe — this user will not be notified
            that you reported them.
          </p>
        </header>

        <SectionLabel>Selected User</SectionLabel>
        <div className={styles.userCard}>
          <Avatar
            src={user.avatar_url}
            alt={displayName}
            size={36}
            seed={user.user_id}
          />
          <div>
            <div className={styles.userCardName}>{displayName}</div>
            <div className={styles.userCardSub}>{user.username}</div>
          </div>
        </div>

        <SectionLabel>Learn More</SectionLabel>
        <button
          type="button"
          className={styles.learnMoreCard}
          disabled
          aria-disabled="true"
        >
          <span>Learn more about content that breaks Discord&apos;s rules</span>
          <span className={styles.externalArrow} aria-hidden="true">↗</span>
        </button>
      </>
    );
    footer = (
      <button
        type="button"
        className={`${styles.footerBtn} ${styles.footerPrimary} ${styles.footerFullWidth}`}
        onClick={() => goNext("what")}
      >
        Next
      </button>
    );
  } else if (step === "what") {
    stepContent = (
      <>
        <header className={styles.headerBlock}>
          <h2 className={styles.title}>What are you reporting?</h2>
          <p className={styles.subtitle}>
            Select the elements that you want to report in this user&apos;s profile.
          </p>
        </header>

        <ul className={styles.checkList}>
          {WHAT_OPTIONS.map((opt) => {
            const checked = selectedWhat.includes(opt.id);
            return (
              <li key={opt.id}>
                <button
                  type="button"
                  className={styles.checkRow}
                  onClick={() => toggleWhat(opt.id)}
                  aria-checked={checked}
                  role="checkbox"
                >
                  <span
                    className={`${styles.checkbox} ${checked ? styles.checkboxOn : ""}`}
                  >
                    {checked && <CheckIcon width={14} height={14} />}
                  </span>
                  <div className={styles.checkBody}>
                    <div className={styles.checkTitle}>{opt.title}</div>
                    <div className={styles.checkDesc}>{opt.desc}</div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </>
    );
    footer = (
      <>
        <button
          type="button"
          className={`${styles.footerBtn} ${styles.footerSecondary}`}
          onClick={goBack}
        >
          Back
        </button>
        <button
          type="button"
          className={`${styles.footerBtn} ${styles.footerPrimary}`}
          disabled={selectedWhat.length === 0}
          onClick={() => {
            // Trail entry summarises the multi-select.
            const summary =
              selectedWhat.length === 1
                ? (WHAT_OPTIONS.find((o) => o.id === selectedWhat[0])?.title ?? "")
                : `${selectedWhat.length} elements`;
            goNext("happening", summary);
          }}
        >
          Next
        </button>
      </>
    );
  } else if (step === "happening") {
    stepContent = (
      <>
        <header className={styles.headerBlock}>
          <h2 className={styles.title}>What&apos;s happening?</h2>
          <p className={styles.subtitle}>
            Please select the option that best describes the problem.
          </p>
        </header>
        <ChoiceList
          options={HAPPENING_OPTIONS}
          onPick={(o) => goNext(o.next, o.label)}
        />
      </>
    );
    footer = (
      <button
        type="button"
        className={`${styles.footerBtn} ${styles.footerSecondary} ${styles.footerFullWidth}`}
        onClick={goBack}
      >
        Back
      </button>
    );
  } else if (step === "abuse-sub") {
    stepContent = (
      <>
        <header className={styles.headerBlock}>
          <h2 className={styles.title}>What kind of abuse or harassment is it?</h2>
        </header>
        <ChoiceList options={ABUSE_SUB} onPick={(o) => goNext(o.next, o.label)} />
      </>
    );
    footer = (
      <button
        type="button"
        className={`${styles.footerBtn} ${styles.footerSecondary} ${styles.footerFullWidth}`}
        onClick={goBack}
      >
        Back
      </button>
    );
  } else if (step === "abuse-sexual") {
    stepContent = (
      <>
        <header className={styles.headerBlock}>
          <h2 className={styles.title}>What kind of content is in the user&apos;s profile?</h2>
        </header>
        <ChoiceList
          options={ABUSE_SEXUAL.map((l) => ({ label: l, next: "summary" }))}
          onPick={(o) => goNext("summary", o.label)}
        />
      </>
    );
    footer = (
      <button
        type="button"
        className={`${styles.footerBtn} ${styles.footerSecondary} ${styles.footerFullWidth}`}
        onClick={goBack}
      >
        Back
      </button>
    );
  } else if (step === "abuse-threat") {
    stepContent = (
      <>
        <header className={styles.headerBlock}>
          <h2 className={styles.title}>What kind of threat is in the user&apos;s profile?</h2>
        </header>
        <InfoBanner>
          If there is immediate danger, contact emergency help as soon as possible.
        </InfoBanner>
        <ChoiceList
          options={ABUSE_THREAT.map((l) => ({ label: l, next: "summary" }))}
          onPick={(o) => goNext("summary", o.label)}
        />
      </>
    );
    footer = (
      <button
        type="button"
        className={`${styles.footerBtn} ${styles.footerSecondary} ${styles.footerFullWidth}`}
        onClick={goBack}
      >
        Back
      </button>
    );
  } else if (step === "abuse-minor") {
    stepContent = (
      <>
        <header className={styles.headerBlock}>
          <h2 className={styles.title}>What kind of content is in the user&apos;s profile?</h2>
        </header>
        <InfoBanner>
          If there is immediate danger, contact emergency help as soon as possible.
        </InfoBanner>
        <ChoiceList
          options={ABUSE_MINOR.map((l) => ({ label: l, next: "summary" }))}
          onPick={(o) => goNext("summary", o.label)}
        />
      </>
    );
    footer = (
      <button
        type="button"
        className={`${styles.footerBtn} ${styles.footerSecondary} ${styles.footerFullWidth}`}
        onClick={goBack}
      >
        Back
      </button>
    );
  } else if (step === "impersonation-sub") {
    stepContent = (
      <>
        <header className={styles.headerBlock}>
          <h2 className={styles.title}>What kind of impersonation or scam is it?</h2>
        </header>
        <ChoiceList
          options={IMPERSONATION_SUB.map((l) => ({ label: l, next: "summary" }))}
          onPick={(o) => goNext("summary", o.label)}
        />
      </>
    );
    footer = (
      <button
        type="button"
        className={`${styles.footerBtn} ${styles.footerSecondary} ${styles.footerFullWidth}`}
        onClick={goBack}
      >
        Back
      </button>
    );
  } else if (step === "something-else-sub") {
    stepContent = (
      <>
        <header className={styles.headerBlock}>
          <h2 className={styles.title}>How can we help?</h2>
        </header>
        <ChoiceList
          options={SOMETHING_ELSE_SUB.map((l) => ({ label: l, next: "summary" }))}
          onPick={(o) => goNext("summary", o.label)}
        />
      </>
    );
    footer = (
      <button
        type="button"
        className={`${styles.footerBtn} ${styles.footerSecondary} ${styles.footerFullWidth}`}
        onClick={goBack}
      >
        Back
      </button>
    );
  } else if (step === "summary") {
    stepContent = (
      <>
        <header className={styles.headerBlock}>
          <h2 className={styles.title}>Report Summary</h2>
          <p className={styles.subtitle}>
            Review your report before submitting. <br />
            By submitting this report you confirm that it is truthful and made in
            good faith. Please follow our{" "}
            <span className={styles.summaryLink}>Community Guidelines</span> and do
            not submit false or duplicate reports.
          </p>
        </header>

        <div className={styles.summaryHeading}>Report Category</div>
        <ul className={styles.summaryTrail}>
          {trail.map((label, i) => (
            <li key={`${label}-${i}`} className={styles.summaryItem}>
              <span className={styles.summaryDot} aria-hidden="true" />
              <span className={styles.summaryLabel}>{label}</span>
            </li>
          ))}
        </ul>
      </>
    );
    footer = (
      <>
        <button
          type="button"
          className={`${styles.footerBtn} ${styles.footerSecondary}`}
          onClick={goBack}
        >
          Back
        </button>
        <button
          type="button"
          className={`${styles.footerBtn} ${styles.footerDanger}`}
          onClick={() => {
            setHistory(["submitted"]);
            onSubmitted?.();
          }}
        >
          Submit Report
        </button>
      </>
    );
  } else {
    // step === "submitted" — success state. No Back button (history is cleared).
    stepContent = (
      <>
        <header className={styles.headerBlock}>
          <h2 className={styles.title}>Report Submitted</h2>
        </header>

        <div className={styles.submittedHero}>
          <Image
            src="/images/friends/safety-shield.svg"
            alt="Safety shield"
            width={272}
            height={153}
            priority
          />
        </div>

        <p className={styles.submittedThanks}>
          Thanks for helping make Discord safer.
        </p>

        <div className={styles.submittedSectionLabel}>More you can do</div>
        <div className={styles.submittedActions}>
          <div className={styles.submittedActionCard}>
            <div className={styles.submittedActionBody}>
              <div className={styles.submittedActionTitle}>
                Ignore {displayName}
              </div>
              <div className={styles.submittedActionDesc}>
                Get space without letting them know
              </div>
            </div>
            <button
              type="button"
              className={`${styles.submittedActionBtn} ${styles.submittedActionBtnNeutral}`}
              disabled
              aria-disabled="true"
            >
              Ignore
            </button>
          </div>

          <div className={styles.submittedActionCard}>
            <div className={styles.submittedActionBody}>
              <div className={styles.submittedActionTitle}>
                Block {displayName}
              </div>
              <div className={styles.submittedActionDesc}>
                Stop seeing their messages
              </div>
            </div>
            <button
              type="button"
              className={`${styles.submittedActionBtn} ${styles.submittedActionBtnDanger}`}
              disabled
              aria-disabled="true"
            >
              Block
            </button>
          </div>
        </div>
      </>
    );
    footer = (
      <button
        type="button"
        className={`${styles.footerBtn} ${styles.footerPrimary} ${styles.footerFullWidth}`}
        onClick={onClose}
      >
        Done
      </button>
    );
  }

  return createPortal(
    <div className={styles.overlay} onMouseDown={onClose} role="presentation">
      <div
        className={styles.dialog}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <button
          type="button"
          className={styles.close}
          aria-label="Close"
          onClick={onClose}
        >
          <CloseIcon width={20} height={20} />
        </button>

        <div className={styles.body}>{stepContent}</div>
        <div className={styles.footer}>{footer}</div>
      </div>
    </div>,
    document.body,
  );
}

/* ── Small sub-components ──────────────────────────────────────────────── */

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div className={styles.sectionLabel}>{children}</div>;
}

function ChoiceList({
  options,
  onPick,
}: {
  options: { label: string; next: Step }[];
  onPick: (o: { label: string; next: Step }) => void;
}) {
  // Memoize keys to keep the lint clean even though `options` arrays are
  // declared at module scope.
  const items = useMemo(() => options, [options]);
  return (
    <ul className={styles.choiceList}>
      {items.map((opt) => (
        <li key={opt.label}>
          <button
            type="button"
            className={styles.choiceRow}
            onClick={() => onPick(opt)}
          >
            <span className={styles.choiceLabel}>{opt.label}</span>
            <ChevronRightLargeIcon
              className={styles.choiceChevron}
              width={20}
              height={20}
            />
          </button>
        </li>
      ))}
    </ul>
  );
}

function InfoBanner({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.infoBanner}>
      <span className={styles.infoBannerIcon} aria-hidden="true">
        <InfoIcon width={20} height={20} />
      </span>
      <span className={styles.infoBannerBody}>{children}</span>
    </div>
  );
}
