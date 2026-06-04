"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { PencilIcon } from "@/components/icons";
import { hexToHsv, hsvToHex, DISCORD_PRESETS } from "@/lib/colorUtils";
import styles from "./BannerColorPicker.module.css";

interface Props {
  color: string;
  onChange: (hex: string) => void;
}

export default function BannerColorPicker({ color, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const { h: ih, s: is, v: iv } = hexToHsv(color);
  const [hue, setHue] = useState(ih);
  const [sat, setSat] = useState(is);
  const [bri, setBri] = useState(iv);
  const [hexInput, setHexInput] = useState(color.slice(1).toUpperCase());
  const containerRef = useRef<HTMLDivElement>(null);
  const gradientRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const hueRef = useRef(hue);
  hueRef.current = hue;

  useEffect(() => {
    const { h, s, v } = hexToHsv(color);
    setHue(h); setSat(s); setBri(v);
    setHexInput(color.slice(1).toUpperCase());
  }, [color]);

  useEffect(() => {
    function handle(e: MouseEvent) {
      if (open && containerRef.current && !containerRef.current.contains(e.target as Node))
        setOpen(false);
    }
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [open]);

  const pickPos = useCallback((e: MouseEvent) => {
    if (!dragging.current || !gradientRef.current) return;
    const rect = gradientRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const newS = Math.round(x * 100), newV = Math.round((1 - y) * 100);
    setSat(newS); setBri(newV);
    const hex = hsvToHex(hueRef.current, newS, newV);
    setHexInput(hex.slice(1).toUpperCase());
    onChange(hex);
  }, [onChange]);

  useEffect(() => {
    const onUp = () => { dragging.current = false; };
    document.addEventListener("mousemove", pickPos);
    document.addEventListener("mouseup", onUp);
    return () => {
      document.removeEventListener("mousemove", pickPos);
      document.removeEventListener("mouseup", onUp);
    };
  }, [pickPos]);

  function handleGradientDown(e: React.MouseEvent<HTMLDivElement>) {
    dragging.current = true;
    const rect = gradientRef.current!.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const newS = Math.round(x * 100), newV = Math.round((1 - y) * 100);
    setSat(newS); setBri(newV);
    const hex = hsvToHex(hue, newS, newV);
    setHexInput(hex.slice(1).toUpperCase());
    onChange(hex);
  }

  function handleHue(e: React.ChangeEvent<HTMLInputElement>) {
    const h = Number(e.target.value);
    setHue(h);
    const hex = hsvToHex(h, sat, bri);
    setHexInput(hex.slice(1).toUpperCase());
    onChange(hex);
  }

  function handleHexInput(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value.replace(/[^0-9a-fA-F]/g, "").slice(0, 6);
    setHexInput(val.toUpperCase());
    if (val.length === 6) {
      const hex = `#${val}`;
      const { h, s, v } = hexToHsv(hex);
      setHue(h); setSat(s); setBri(v);
      onChange(hex);
    }
  }

  const hueColor = hsvToHex(hue, 100, 100);

  return (
    <div className={styles.colorPickerWrap} ref={containerRef}>
      <button
        type="button"
        className={styles.colorSwatch}
        style={{ backgroundColor: color }}
        onClick={() => setOpen((o) => !o)}
        aria-label="Select banner color"
      >
        <span className={styles.colorSwatchPen}>
          <PencilIcon width={14} height={14} />
        </span>
      </button>

      {open && (
        <div className={styles.colorPickerPopover}>
          <div
            ref={gradientRef}
            className={styles.colorPickerGradient}
            style={{
              background: `linear-gradient(to bottom, transparent, #000), linear-gradient(to right, #fff, ${hueColor})`,
            }}
            onMouseDown={handleGradientDown}
          >
            <div
              className={styles.colorPickerCursor}
              style={{ left: `${sat}%`, top: `${100 - bri}%` }}
            />
          </div>

          <input
            type="range"
            min="0"
            max="360"
            value={hue}
            onChange={handleHue}
            className={styles.colorPickerHueSlider}
            aria-label="Hue"
          />

          <div className={styles.colorPickerHexRow}>
            <div className={styles.colorPickerHexPreview} style={{ backgroundColor: color }} />
            <div className={styles.colorPickerHexInputWrap}>
              <span className={styles.colorPickerHash}>#</span>
              <input
                type="text"
                value={hexInput}
                onChange={handleHexInput}
                className={styles.colorPickerHexInput}
                maxLength={6}
                spellCheck={false}
                aria-label="Hex color input"
              />
            </div>
          </div>

          <div className={styles.colorPickerPresets} role="group" aria-label="Preset colors">
            {DISCORD_PRESETS.map((c) => (
              <button
                key={c}
                type="button"
                className={styles.colorPickerPreset}
                style={{ backgroundColor: c }}
                aria-label={`Select color ${c}`}
                onClick={() => {
                  const { h, s, v } = hexToHsv(c);
                  setHue(h); setSat(s); setBri(v);
                  setHexInput(c.slice(1).toUpperCase());
                  onChange(c);
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
