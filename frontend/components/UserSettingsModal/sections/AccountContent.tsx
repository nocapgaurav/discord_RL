"use client";

import React from "react";
import { CheckCircleIcon, ChevronRightIcon } from "@/components/icons";
import styles from "../UserSettingsModal.module.css";
import type { SubSection, User } from "../types";

interface AccountContentProps {
  user: User;
  activeSubSection: SubSection;
}

function maskEmail(email: string): string {
  const atIndex = email.indexOf("@");
  if (atIndex < 0) return email;
  const domain = email.slice(atIndex);
  const stars = "*".repeat(12);
  return `${stars}${domain}`;
}

export default function AccountContent({ user, activeSubSection }: AccountContentProps) {
  return (
    <div className={styles.accountContent}>
      <h2 className={styles.sectionHeading}>Account Info</h2>

      {/* Account Info card */}
      <div className={styles.infoCard}>
        <div className={styles.infoRow}>
          <div className={styles.infoRowLeft}>
            <div className={styles.infoRowLabel}>Username</div>
            <div className={styles.infoRowValue}>{user.username ?? "—"}</div>
          </div>
          <button className={styles.infoRowEditBtn}>Edit</button>
        </div>

        <div className={styles.infoRowDivider} />

        <div className={styles.infoRow}>
          <div className={styles.infoRowLeft}>
            <div className={styles.infoRowLabel}>Email</div>
            <div className={styles.infoRowValue}>
              {user.email ? (
                <>
                  {maskEmail(user.email)}
                  <span className={styles.infoRowReveal}>Reveal</span>
                </>
              ) : "—"}
            </div>
          </div>
          <button className={styles.infoRowEditBtn}>Edit</button>
        </div>

        <div className={styles.infoRowDivider} />

        <div className={styles.infoRow}>
          <div className={styles.infoRowLeft}>
            <div className={styles.infoRowLabel}>Phone Number</div>
            <div className={styles.infoRowValue}>
              {user.phone ?? "You haven't added a phone number yet."}
            </div>
          </div>
          <button className={styles.infoRowEditBtn}>{user.phone ? "Edit" : "Add"}</button>
        </div>
      </div>

      {/* Password & Security — always show below account info */}
      {(activeSubSection === "account-info" || activeSubSection === "password-security") && (
        <>
          <div className={styles.dividerLine} />
          <h2 className={styles.sectionHeading}>Password &amp; Security</h2>
          <div className={styles.infoCard}>
            <div className={styles.infoRow}>
              <div className={styles.infoRowLeft}>
                <div className={styles.infoRowLabel}>Password</div>
              </div>
              <button className={styles.infoRowEditBtn}>Edit</button>
            </div>

            <div className={styles.infoRowDivider} />

            <div className={styles.mfaChevronRow}>
              <span className={styles.mfaChevronLeft}>Multi-Factor Authentication</span>
              <div className={styles.mfaChevronRight}>
                <span>Set up</span>
                <ChevronRightIcon className={styles.mfaChevronIcon} width={16} height={16} />
              </div>
            </div>

            <div className={styles.infoRowDivider} />

            <div className={styles.mfaChevronRow}>
              <span className={styles.mfaChevronLeft}>Logged-in Devices</span>
              <div className={styles.mfaChevronRight}>
                <span>1 device</span>
                <ChevronRightIcon className={styles.mfaChevronIcon} width={16} height={16} />
              </div>
            </div>
          </div>
        </>
      )}

      {/* Account Standing */}
      {(activeSubSection === "account-info" || activeSubSection === "account-standing") && (
        <>
          <div className={styles.dividerLine} />
          <h2 className={styles.sectionHeading}>Account Standing</h2>
          <div className={styles.infoCard}>
            <div className={styles.standingRow}>
              <CheckCircleIcon width={24} height={24} className={styles.standingIcon} />
              <div>
                <div className={styles.standingTitle}>Your account is all good!</div>
                <div className={styles.standingDesc}>
                  There are no current restrictions on your account.
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Family Centre */}
      {(activeSubSection === "account-info" || activeSubSection === "family-centre") && (
        <>
          <div className={styles.dividerLine} />
          <h2 className={styles.sectionHeading}>Family Centre</h2>
          <div className={styles.infoCard}>
            <div className={styles.infoRow}>
              <div className={styles.infoRowLeft}>
                <div className={styles.infoRowValue}>
                  Connect with a parent, guardian, or trusted adult to help keep your account safe.
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Danger zone */}
      <div className={styles.dividerLine} />
      <div className={styles.dangerRow}>
        <div>
          <div className={styles.dangerTitle}>Disable Account</div>
          <div className={styles.dangerDesc}>
            You can get your account back any time after disabling it.
          </div>
        </div>
        <button className={styles.dangerBtn}>Disable Account</button>
      </div>
      <div className={styles.dangerRow}>
        <div>
          <div className={styles.dangerTitle}>Delete Account</div>
          <div className={styles.dangerDesc}>
            Deleting your account will delete your data, and you will not be able to get it back.
          </div>
        </div>
        <button className={`${styles.dangerBtn} ${styles.dangerBtnRed}`}>Delete Account</button>
      </div>

      <div className={styles.spacer40} />
    </div>
  );
}
