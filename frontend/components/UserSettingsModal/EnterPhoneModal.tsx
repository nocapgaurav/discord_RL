"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { CloseIcon, ChevronDownIcon } from "@/components/icons";
import { COUNTRIES, DEFAULT_COUNTRY, flagEmoji, type Country } from "@/lib/countries";
import VerifyPhoneCodeModal from "./VerifyPhoneCodeModal";
import styles from "./EnterPhoneModal.module.css";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Called after the new phone is successfully PATCHed and the SWR cache revalidated. */
  onSaved?: () => void;
  /** Stored password hash piped through to the final confirmation step. */
  storedPassword?: string | null;
}

export default function EnterPhoneModal({
  isOpen,
  onClose,
  onSaved,
  storedPassword,
}: Props) {
  const [country, setCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [pendingPhone, setPendingPhone] = useState<string>("");
  const [highlightedIso2, setHighlightedIso2] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchBufferRef = useRef<string>("");
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCountry(DEFAULT_COUNTRY);
      setPhone("");
      setError(null);
      setDropdownOpen(false);
      setVerifyOpen(false);
      setPendingPhone("");
      setHighlightedIso2(null);
    }
  }, [isOpen]);

  const handleClose = useCallback(() => {
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (dropdownOpen) setDropdownOpen(false);
        else handleClose();
        return;
      }
      if (!dropdownOpen) return;

      // Enter commits the highlighted item, if any.
      if (e.key === "Enter") {
        if (highlightedIso2) {
          const match = COUNTRIES.find((c) => c.iso2 === highlightedIso2);
          if (match) {
            setCountry(match);
            setDropdownOpen(false);
            e.preventDefault();
          }
        }
        return;
      }

      // Type-to-jump: a-z / 0-9 keystrokes accumulate into a short-lived buffer.
      // The buffer matches against the country name from the start;
      // 800 ms of idle time resets it. Pressing the same single letter
      // repeatedly cycles through countries starting with that letter.
      if (e.key.length === 1 && /^[a-zA-Z0-9 ]$/.test(e.key)) {
        e.preventDefault();
        const ch = e.key.toLowerCase();
        const prev = searchBufferRef.current;
        const sameLetterRepeat =
          prev.length === 1 && prev === ch && highlightedIso2 !== null;

        // Cycle within same-letter repeats; otherwise extend the buffer.
        if (sameLetterRepeat) {
          const startIdx = COUNTRIES.findIndex((c) => c.iso2 === highlightedIso2);
          for (let i = 1; i <= COUNTRIES.length; i++) {
            const c = COUNTRIES[(startIdx + i) % COUNTRIES.length];
            if (c.name.toLowerCase().startsWith(ch)) {
              setHighlightedIso2(c.iso2);
              break;
            }
          }
        } else {
          const nextBuffer = prev + ch;
          searchBufferRef.current = nextBuffer;
          const match = COUNTRIES.find((c) =>
            c.name.toLowerCase().startsWith(nextBuffer)
          );
          if (match) setHighlightedIso2(match.iso2);
        }

        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        searchTimerRef.current = setTimeout(() => {
          searchBufferRef.current = "";
        }, 800);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, [isOpen, handleClose, dropdownOpen, highlightedIso2]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const onClick = (e: MouseEvent) => {
      if (!dropdownRef.current?.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [dropdownOpen]);

  // Scroll the currently-selected country into view when the dropdown opens
  // and seed the type-to-jump highlight at the same row.
  useEffect(() => {
    if (!dropdownOpen) {
      searchBufferRef.current = "";
      return;
    }
    setHighlightedIso2(country.iso2);
    const node = listRef.current?.querySelector<HTMLButtonElement>(
      `[data-iso2="${country.iso2}"]`
    );
    node?.scrollIntoView({ block: "center" });
  }, [dropdownOpen, country.iso2]);

  // Whenever the type-to-jump highlight changes, scroll that item into view.
  useEffect(() => {
    if (!dropdownOpen || !highlightedIso2) return;
    const node = listRef.current?.querySelector<HTMLButtonElement>(
      `[data-iso2="${highlightedIso2}"]`
    );
    node?.scrollIntoView({ block: "nearest" });
  }, [dropdownOpen, highlightedIso2]);

  if (!isOpen) return null;

  const trimmedPhone = phone.trim();
  // Strip all non-digits for length validation, but keep what the user typed
  // (with spaces / dashes) as the display value.
  const digits = trimmedPhone.replace(/\D/g, "");
  const isValidPhone = digits.length >= 9 && digits.length <= 11;
  const sendDisabled = !isValidPhone;

  function handleSend() {
    if (sendDisabled) return;
    setError(null);
    setPendingPhone(`${country.dial}${digits}`);
    setVerifyOpen(true);
  }

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Enter a phone number">
      <div className={styles.backdrop} onClick={handleClose} aria-hidden="true" />
      <div className={styles.card}>
        <header className={styles.header}>
          <div className={styles.headerTopRow}>
            <h1 className={styles.title}>Enter a phone number</h1>
            <button
              type="button"
              className={styles.closeBtn}
              onClick={handleClose}
              aria-label="Close"
            >
              <CloseIcon width={20} height={20} />
            </button>
          </div>
          <div className={styles.subtitle}>
            You will receive a text message with a verification code.
          </div>
        </header>

        <div className={styles.body}>
          <fieldset className={styles.fieldset}>
            <div className={styles.fieldRow}>
              <div className={`${styles.field} ${styles.fieldCountry}`}>
                <label className={styles.fieldLabel} htmlFor="enter-phone-country">
                  Country Code
                </label>
                <div className={styles.dropdownWrap} ref={dropdownRef}>
                  <button
                    id="enter-phone-country"
                    type="button"
                    className={`${styles.dropdownBtn} ${dropdownOpen ? styles.dropdownBtnOpen : ""}`}
                    onClick={() => setDropdownOpen((v) => !v)}
                    aria-haspopup="listbox"
                    aria-expanded={dropdownOpen}
                  >
                    <span className={styles.flagBox}>
                      <span className={styles.flagEmoji}>{flagEmoji(country.iso2)}</span>
                    </span>
                    <span className={styles.dropdownCountryName}>{country.name}</span>
                    <span className={styles.dropdownDivider} aria-hidden="true" />
                    <span className={styles.dropdownCaret}>
                      <ChevronDownIcon width={20} height={20} />
                    </span>
                  </button>
                  {dropdownOpen && (
                    <div className={styles.dropdownList} role="listbox" ref={listRef}>
                      {COUNTRIES.map((c) => (
                        <button
                          key={c.iso2}
                          type="button"
                          role="option"
                          aria-selected={c.iso2 === country.iso2}
                          data-iso2={c.iso2}
                          className={`${styles.dropdownItem} ${
                            c.iso2 === country.iso2 ? styles.dropdownItemActive : ""
                          } ${
                            c.iso2 === highlightedIso2 && c.iso2 !== country.iso2
                              ? styles.dropdownItemHighlighted
                              : ""
                          }`}
                          onClick={() => {
                            setCountry(c);
                            setDropdownOpen(false);
                          }}
                        >
                          <span className={styles.flagEmoji}>{flagEmoji(c.iso2)}</span>
                          <span className={styles.dropdownItemName}>{c.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className={`${styles.field} ${styles.fieldPhone}`}>
                <label className={styles.fieldLabel} htmlFor="enter-phone-input">
                  Phone Number
                </label>
                <div className={styles.phoneInputBox}>
                  <span className={styles.dialPrefix}>{country.dial}</span>
                  <input
                    id="enter-phone-input"
                    type="tel"
                    className={styles.phoneInput}
                    value={phone}
                    // Keep the raw user formatting (spaces, dashes, parens) in the
                    // display value; cap by digit *count* so the visual stays intact.
                    onChange={(e) => {
                      const next = e.target.value;
                      if (next.replace(/\D/g, "").length > 11) return;
                      setPhone(next);
                    }}
                    autoComplete="tel-national"
                    inputMode="tel"
                  />
                </div>
              </div>
            </div>
          </fieldset>

          <p className={styles.helperText}>
            Your phone number can be used to verify <strong>one Discord account</strong> at a time
            and is only used for verification and login.
          </p>

          {error && <div className={styles.errorText}>{error}</div>}
        </div>

        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.sendBtn}
            onClick={handleSend}
            disabled={sendDisabled}
          >
            Send
          </button>
        </footer>
      </div>

      <VerifyPhoneCodeModal
        isOpen={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        onComplete={() => {
          setVerifyOpen(false);
          onClose();
          onSaved?.();
        }}
        pendingPhone={pendingPhone}
        storedPassword={storedPassword}
      />
    </div>
  );
}
