"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { CheckBoldIcon, CloseIcon, PencilIcon } from "@/components/icons";
import { DISCORD_FOLDER_COLORS, hexToHsv, hsvToHex } from "@/lib/colorUtils";
import type { FolderEntry } from "./types";
import styles from "./FolderSettingsModal.module.css";

interface Props {
  folder: FolderEntry;
  onClose: () => void;
  onSave: (patch: { name: string | null; color: string | null }) => void;
}

const DEFAULT_COLOR = "#5865f2";

/**
 * Discord's "Folder Settings" dialog — rename a server folder and pick its
 * colour. The custom-colour gradient popover reuses the same HSV math
 * (`lib/colorUtils`) and interaction model as the shared `BannerColorPicker`;
 * the surrounding layout (selected swatch + pencil + 20-swatch preset grid)
 * matches Discord's folder dialog. Persists via the parent's `onSave`, which
 * PATCHes the rail arrangement.
 */
export default function FolderSettingsModal({ folder, onClose, onSave }: Props) {
  const [name, setName] = useState(folder.name ?? "");
  // `color` drives the swatch/picker display (falls back to DEFAULT_COLOR when
  // the folder has no colour yet). `colorChanged` tracks whether the user
  // actually picked a colour, so editing only the name preserves a null colour
  // instead of silently assigning DEFAULT_COLOR.
  const [color, setColor] = useState(folder.color ?? DEFAULT_COLOR);
  const [colorChanged, setColorChanged] = useState(false);

  // Custom-colour gradient popover state.
  const [pickerOpen, setPickerOpen] = useState(false);
  const init = hexToHsv(color);
  const [hue, setHue] = useState(init.h);
  const [sat, setSat] = useState(init.s);
  const [bri, setBri] = useState(init.v);
  const [hexInput, setHexInput] = useState(color.slice(1).toUpperCase());

  const pickerRef = useRef<HTMLDivElement>(null);
  const gradientRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const hueRef = useRef(hue);
  hueRef.current = hue;

  // Sync the HSV state whenever the active colour changes from outside the
  // gradient (a preset click, or opening the popover).
  const syncFromHex = useCallback((hex: string) => {
    const { h, s, v } = hexToHsv(hex);
    setHue(h);
    setSat(s);
    setBri(v);
    setHexInput(hex.slice(1).toUpperCase());
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Close just the gradient popover on an outside click (not the whole modal).
  useEffect(() => {
    function handle(e: MouseEvent) {
      if (pickerOpen && pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    }
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [pickerOpen]);

  const applyGradient = useCallback(
    (clientX: number, clientY: number) => {
      if (!gradientRef.current) return;
      const rect = gradientRef.current.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const newS = Math.round(x * 100);
      const newV = Math.round((1 - y) * 100);
      setSat(newS);
      setBri(newV);
      const hex = hsvToHex(hueRef.current, newS, newV);
      setHexInput(hex.slice(1).toUpperCase());
      setColor(hex);
      setColorChanged(true);
    },
    [],
  );

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (dragging.current) applyGradient(e.clientX, e.clientY);
    };
    const onUp = () => {
      dragging.current = false;
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
  }, [applyGradient]);

  function handleGradientDown(e: React.MouseEvent<HTMLDivElement>) {
    dragging.current = true;
    applyGradient(e.clientX, e.clientY);
  }

  function handleHue(e: React.ChangeEvent<HTMLInputElement>) {
    const h = Number(e.target.value);
    setHue(h);
    const hex = hsvToHex(h, sat, bri);
    setHexInput(hex.slice(1).toUpperCase());
    setColor(hex);
    setColorChanged(true);
  }

  function handleHexInput(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value.replace(/[^0-9a-fA-F]/g, "").slice(0, 6);
    setHexInput(val.toUpperCase());
    if (val.length === 6) {
      const hex = `#${val.toLowerCase()}`;
      syncFromHex(hex);
      setColor(hex);
      setColorChanged(true);
    }
  }

  function selectPreset(hex: string) {
    setColor(hex);
    syncFromHex(hex);
    setColorChanged(true);
  }

  function done() {
    // Only persist a colour the user actually picked; otherwise keep the
    // folder's original colour (which may be null) so a name-only edit doesn't
    // assign DEFAULT_COLOR.
    onSave({
      name: name.trim() ? name.trim() : null,
      color: colorChanged ? color : folder.color,
    });
    onClose();
  }

  const hueColor = hsvToHex(hue, 100, 100);
  const presetRows = [DISCORD_FOLDER_COLORS.slice(0, 10), DISCORD_FOLDER_COLORS.slice(10, 20)];

  return (
    <div className={styles.overlay} onMouseDown={onClose}>
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        <header className={styles.header}>
          <h1 className={styles.title}>Folder Settings</h1>
          <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
            <CloseIcon width={20} height={20} />
          </button>
        </header>

        <div className={styles.body}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="folder-name-input">
              Folder Name
            </label>
            <div className={styles.inputWrap}>
              <input
                id="folder-name-input"
                type="text"
                className={styles.input}
                placeholder="Server Folder"
                value={name}
                maxLength={100}
                autoFocus
                spellCheck={false}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") done();
                }}
              />
            </div>
          </div>

          <div className={styles.field}>
            <span className={styles.label}>Folder Color</span>
            <div className={styles.colorRow}>
              <div
                className={styles.selectedSwatch}
                style={{ backgroundColor: color }}
                aria-label={color}
              >
                <CheckBoldIcon width={26} height={26} className={styles.selectedCheck} />
              </div>

              <div className={styles.customWrap} ref={pickerRef}>
                <button
                  type="button"
                  className={styles.customSwatch}
                  aria-label="Custom Color"
                  onClick={() => {
                    if (!pickerOpen) syncFromHex(color);
                    setPickerOpen((o) => !o);
                  }}
                >
                  <PencilIcon width={14} height={14} />
                </button>

                {pickerOpen && (
                  <div className={styles.popover}>
                    <div
                      ref={gradientRef}
                      className={styles.gradient}
                      style={{
                        background: `linear-gradient(to bottom, transparent, #000), linear-gradient(to right, #fff, ${hueColor})`,
                      }}
                      onMouseDown={handleGradientDown}
                    >
                      <div
                        className={styles.gradientCursor}
                        style={{ left: `${sat}%`, top: `${100 - bri}%` }}
                      />
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="360"
                      value={hue}
                      onChange={handleHue}
                      className={styles.hueSlider}
                      aria-label="Hue"
                    />
                    <div className={styles.hexInputWrap}>
                      <span className={styles.hash}>#</span>
                      <input
                        type="text"
                        value={hexInput}
                        onChange={handleHexInput}
                        className={styles.hexInput}
                        maxLength={6}
                        spellCheck={false}
                        aria-label="Hex color input"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className={styles.presets}>
                {presetRows.map((row, ri) => (
                  <div key={ri} className={styles.presetRow}>
                    {row.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`${styles.preset} ${
                          c.toLowerCase() === color.toLowerCase() ? styles.presetSelected : ""
                        }`}
                        style={{ backgroundColor: c }}
                        aria-label={c}
                        onClick={() => selectPreset(c)}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <footer className={styles.footer}>
          <button type="button" className={styles.done} onClick={done}>
            Done
          </button>
        </footer>
      </div>
    </div>
  );
}
