"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronRightIcon, CheckCircleIcon } from "@/components/icons";
import type { User } from "./types";
import type { SubSection } from "./UserSettingsModal";
import ChangeUsernameModal from "./ChangeUsernameModal";
import EditPhoneModal from "./EditPhoneModal";
import EnterPhoneModal from "./EnterPhoneModal";
import VerifyEmailModal from "./VerifyEmailModal";
import UpdatePasswordModal from "./UpdatePasswordModal";
import { FilterRow, useSettingsFilterQuery } from "./settingsFilter";
import styles from "./UserSettingsModal.module.css";

/** Anchor ids consumed by the scroll-to-section effect + the
 *  IntersectionObserver that syncs the sidebar as the user scrolls. */
const SUB_SECTION_ANCHORS: Record<SubSection, string> = {
  "account-info":      "acct-account-info",
  "password-security": "acct-password-security",
  "account-standing":  "acct-account-standing",
  "family-centre":     "acct-family-centre",
};

interface AccountContentProps {
  user: User;
  activeSubSection?:    SubSection;
  onSubSectionChange?:  (next: SubSection) => void;
  scrollContainerRef?:  React.RefObject<HTMLDivElement | null>;
}

export default function AccountContent({
  user,
  activeSubSection,
  onSubSectionChange,
  scrollContainerRef,
}: AccountContentProps) {
  const [changeUsernameOpen, setChangeUsernameOpen] = useState(false);
  const [emailRevealed, setEmailRevealed] = useState(false);
  const [phoneRevealed, setPhoneRevealed] = useState(false);
  const [editPhoneOpen, setEditPhoneOpen] = useState(false);
  const [addPhoneOpen, setAddPhoneOpen] = useState(false);
  const [verifyEmailOpen, setVerifyEmailOpen] = useState(false);
  const [updatePasswordOpen, setUpdatePasswordOpen] = useState(false);
  // Active settings-search query (empty unless the user is searching). When set,
  // FilterRow renders only the matching sub-sections / rows.
  const filterQuery = useSettingsFilterQuery();

  /* ── Scroll-on-sidebar-click ────────────────────────────────────────
   * When the sidebar selection changes, scroll the matching h2 into view
   * inside the modal's scroll container. The `isScrollingToRef` latch
   * suppresses the observer below so it doesn't immediately override the
   * sidebar selection mid-scroll.
   * ────────────────────────────────────────────────────────────────── */
  const isScrollingToRef = useRef(false);
  useEffect(() => {
    if (!activeSubSection || !scrollContainerRef) return;
    const anchorId = SUB_SECTION_ANCHORS[activeSubSection];
    const container = scrollContainerRef.current;
    const target = container?.querySelector<HTMLElement>(`#${anchorId}`);
    if (!container || !target) return;
    isScrollingToRef.current = true;
    container.scrollTo({
      top: target.offsetTop - container.offsetTop - 24,
      behavior: "smooth",
    });
    const t = setTimeout(() => {
      isScrollingToRef.current = false;
    }, 600);
    return () => clearTimeout(t);
  }, [activeSubSection, scrollContainerRef]);

  /* ── Observer: sync sidebar as the user scrolls naturally ─────────── */
  useEffect(() => {
    if (!onSubSectionChange || !scrollContainerRef) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    const ids = Object.values(SUB_SECTION_ANCHORS);
    const headings = ids
      .map((id) => container.querySelector<HTMLElement>(`#${id}`))
      .filter((el): el is HTMLElement => el !== null);
    if (headings.length === 0) return;

    function pickActive(): SubSection | null {
      if (!container) return null;
      const topGuard = container.scrollTop + 80;
      let candidate: SubSection | null = null;
      for (const h of headings) {
        if (h.offsetTop - container.offsetTop <= topGuard) {
          const entry = (Object.entries(SUB_SECTION_ANCHORS) as [SubSection, string][])
            .find(([, anchorId]) => anchorId === h.id);
          if (entry) candidate = entry[0];
        }
      }
      return candidate;
    }

    function onScroll() {
      if (isScrollingToRef.current) return;
      const next = pickActive();
      if (next && next !== activeSubSection) onSubSectionChange?.(next);
    }

    container.addEventListener("scroll", onScroll, { passive: true });
    return () => container.removeEventListener("scroll", onScroll);
  }, [scrollContainerRef, activeSubSection, onSubSectionChange]);

  return (
    <div className={styles.accountContent}>
      {/* ── Account Info ─────────────────────────────────────────────── */}
      <FilterRow terms={["Account Info", "Username", "handle", "Email", "Phone Number", "phone", "reveal"]}>
      <section className={styles.acctSection}>
        <h2 id={SUB_SECTION_ANCHORS["account-info"]} className={styles.acctSectionHeading}>Account Info</h2>
        <div className={styles.acctRows}>
          <FilterRow terms={["Username", "handle", "change username"]}>
          <div className={styles.acctRow}>
            <div className={styles.acctRowLabel}>Username</div>
            <div className={styles.acctRowControl}>
              <div className={styles.acctRowValue}>{user.username ?? "—"}</div>
              <button
                type="button"
                className={styles.acctEditBtn}
                aria-label="Edit username"
                onClick={() => setChangeUsernameOpen(true)}
              >
                Edit
              </button>
            </div>
          </div>
          </FilterRow>

          <FilterRow terms={["Email", "change email", "reveal email"]}>
          <div className={styles.acctRow}>
            <div className={styles.acctRowLabel}>Email</div>
            <div className={styles.acctRowControl}>
              <div className={styles.acctRowValueGroup}>
                <div className={styles.acctRowValue}>
                  {user.email ? (emailRevealed ? user.email : maskEmail(user.email)) : "—"}
                </div>
                {user.email && (
                  <button
                    type="button"
                    className={styles.acctRevealBtn}
                    aria-label={emailRevealed ? "Hide email address" : "Reveal email address"}
                    aria-pressed={emailRevealed}
                    onClick={() => setEmailRevealed((v) => !v)}
                  >
                    {emailRevealed ? "Hide" : "Reveal"}
                  </button>
                )}
              </div>
              <button
                type="button"
                className={styles.acctEditBtn}
                aria-label="Edit email address"
                onClick={() => setVerifyEmailOpen(true)}
              >
                Edit
              </button>
            </div>
          </div>
          </FilterRow>

          <FilterRow terms={["Phone Number", "phone", "add phone", "reveal phone"]}>
          <div className={styles.acctRow}>
            <div className={styles.acctRowLabel}>Phone Number</div>
            <div className={styles.acctRowControl}>
              {user.phone ? (
                <>
                  <div className={styles.acctRowValueGroup}>
                    <div className={styles.acctRowValue}>
                      {phoneRevealed ? user.phone : maskPhone(user.phone)}
                    </div>
                    <button
                      type="button"
                      className={styles.acctRevealBtn}
                      aria-label={phoneRevealed ? "Hide phone number" : "Reveal phone number"}
                      aria-pressed={phoneRevealed}
                      onClick={() => setPhoneRevealed((v) => !v)}
                    >
                      {phoneRevealed ? "Hide" : "Reveal"}
                    </button>
                  </div>
                  <button
                    type="button"
                    className={styles.acctEditBtn}
                    aria-label="Edit phone number"
                    onClick={() => setEditPhoneOpen(true)}
                  >
                    Edit
                  </button>
                </>
              ) : (
                <>
                  <div className={styles.acctRowValueMuted}>You haven&apos;t added a phone number yet.</div>
                  <button
                    type="button"
                    className={styles.acctEditBtn}
                    aria-label="Add phone number"
                    onClick={() => setAddPhoneOpen(true)}
                  >
                    Add
                  </button>
                </>
              )}
            </div>
          </div>
          </FilterRow>
        </div>
      </section>
      </FilterRow>

      {!filterQuery && <div className={styles.acctSectionDivider} />}

      {/* ── Password & Security ──────────────────────────────────────── */}
      <FilterRow terms={["Password & Security", "Password", "Multi-Factor Authentication", "2fa", "two factor", "mfa", "Logged-in Devices", "sessions"]}>
      <section className={styles.acctSection}>
        <h2 id={SUB_SECTION_ANCHORS["password-security"]} className={styles.acctSectionHeading}>Password &amp; Security</h2>
        <div className={styles.acctRows}>
          <FilterRow terms={["Password", "change password"]}>
          <div className={styles.acctRow}>
            <div className={styles.acctRowLabel}>Password</div>
            <div className={styles.acctRowControl}>
              <button
                type="button"
                className={styles.acctEditBtn}
                aria-label="Change Password"
                onClick={() => setUpdatePasswordOpen(true)}
              >
                Edit
              </button>
            </div>
          </div>
          </FilterRow>

          <FilterRow terms={["Multi-Factor Authentication", "2fa", "two factor", "mfa", "authenticator"]}>
          <button type="button" className={styles.acctChevronRow} aria-label="Multi-Factor Authentication">
            <span className={styles.acctChevronLabel}>Multi-Factor Authentication</span>
            <span className={styles.acctChevronRight}>
              <span className={styles.acctChevronValue}>Set up</span>
              <ChevronRightIcon className={styles.acctChevronIcon} width={24} height={24} />
            </span>
          </button>
          </FilterRow>

          <FilterRow terms={["Logged-in Devices", "sessions", "sign out"]}>
          <button type="button" className={styles.acctChevronRow} aria-label="Logged-in Devices">
            <span className={styles.acctChevronLabel}>Logged-in Devices</span>
            <span className={styles.acctChevronRight}>
              <span className={styles.acctChevronValue}>1 device</span>
              <ChevronRightIcon className={styles.acctChevronIcon} width={24} height={24} />
            </span>
          </button>
          </FilterRow>
        </div>
      </section>
      </FilterRow>

      {!filterQuery && <div className={styles.acctSectionDivider} />}

      {/* ── Account Standing ─────────────────────────────────────────── */}
      <FilterRow terms={["Account Standing", "restrictions", "warnings", "violations", "good standing"]}>
      <section className={styles.acctSection}>
        <h2 id={SUB_SECTION_ANCHORS["account-standing"]} className={styles.acctSectionHeading}>Account Standing</h2>
        <button type="button" className={styles.acctStandingRow} aria-label="Account Standing">
          <span className={styles.acctStandingIconBox}>
            <CheckCircleIcon width={24} height={24} className={styles.acctStandingIcon} />
          </span>
          <span className={styles.acctStandingBody}>
            <span className={styles.acctStandingTitle}>Your account is all good!</span>
            <span className={styles.acctStandingDesc}>
              There are no current restrictions on your account.
            </span>
          </span>
          <ChevronRightIcon className={styles.acctChevronIcon} width={24} height={24} />
        </button>
      </section>
      </FilterRow>

      {!filterQuery && <div className={styles.acctSectionDivider} />}

      {/* ── Family Center ────────────────────────────────────────────── */}
      <FilterRow terms={["Family Center", "family centre", "parental", "teen", "supervision", "kids"]}>
      <section className={styles.acctSection}>
        <h2 id={SUB_SECTION_ANCHORS["family-centre"]} className={styles.acctSectionHeading}>Family Center</h2>
        <button type="button" className={styles.acctStandingRow} aria-label="Family Center">
          <span className={styles.acctStandingBody}>
            <span className={styles.acctStandingTitle}>Set up Family Center</span>
            <span className={styles.acctStandingDesc}>
              Stay informed about your teen&apos;s experience on Discord. See their activity, manage
              key safety settings, and start better conversations together.
            </span>
          </span>
          <ChevronRightIcon className={styles.acctChevronIcon} width={24} height={24} />
        </button>
      </section>
      </FilterRow>

      {!filterQuery && <div className={styles.acctSectionDivider} />}

      {/* ── Danger zone (no heading) ─────────────────────────────────── */}
      <section className={styles.acctSection}>
        <div className={styles.acctRows}>
          <FilterRow terms={["Disable your account", "disable account", "temporarily disable"]}>
          <div className={styles.acctRow}>
            <div className={styles.acctRowLabelGroup}>
              <div className={styles.acctRowLabel}>Disable your account</div>
              <div className={styles.acctRowSubLabel}>Temporarily disable your account.</div>
            </div>
            <div className={styles.acctRowControl}>
              <button
                type="button"
                className={styles.acctDisableBtn}
                disabled
                aria-disabled="true"
              >
                Disable Account
              </button>
            </div>
          </div>
          </FilterRow>

          <FilterRow terms={["Close your account", "delete account", "permanently close"]}>
          <div className={styles.acctRow}>
            <div className={styles.acctRowLabelGroup}>
              <div className={styles.acctRowLabel}>Close your account</div>
              <div className={styles.acctRowSubLabel}>Permanently close your account.</div>
            </div>
            <div className={styles.acctRowControl}>
              <button
                type="button"
                className={styles.acctDeleteBtn}
                disabled
                aria-disabled="true"
              >
                Delete Account
              </button>
            </div>
          </div>
          </FilterRow>
        </div>
      </section>

      <ChangeUsernameModal
        isOpen={changeUsernameOpen}
        onClose={() => setChangeUsernameOpen(false)}
        currentUsername={user.username ?? ""}
        storedPassword={user.password}
      />

      <EditPhoneModal
        isOpen={editPhoneOpen}
        onClose={() => setEditPhoneOpen(false)}
        currentPhone={user.phone}
        storedPassword={user.password}
      />

      <EnterPhoneModal
        isOpen={addPhoneOpen}
        onClose={() => setAddPhoneOpen(false)}
        storedPassword={user.password}
      />

      <VerifyEmailModal
        isOpen={verifyEmailOpen}
        onClose={() => setVerifyEmailOpen(false)}
        currentEmail={user.email}
        storedPassword={user.password}
      />

      <UpdatePasswordModal
        isOpen={updatePasswordOpen}
        onClose={() => setUpdatePasswordOpen(false)}
        storedPassword={user.password}
      />
    </div>
  );
}

export function maskEmail(email: string): string {
  const atIndex = email.indexOf("@");
  if (atIndex < 0) return "*".repeat(email.length);
  const localLen = atIndex;
  const domain = email.slice(atIndex);
  return `${"*".repeat(localLen)}${domain}`;
}

function maskPhone(phone: string): string {
  if (phone.length <= 4) return phone;
  const visible = phone.slice(-4);
  const stars = "*".repeat(phone.length - 4);
  return `${stars}${visible}`;
}
