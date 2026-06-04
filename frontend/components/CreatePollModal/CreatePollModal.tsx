"use client";

import React, { useEffect, useState } from "react";
import { useSWRConfig } from "swr";
import { mutationFetcher } from "@/lib/fetcher";
import { MESSAGE_ENDPOINTS, POLL_ENDPOINTS } from "@/api/endpoints";
import { CloseIcon, PlusIcon, TrashIcon, EmojiIcon } from "@/components/icons";
import Twemoji from "@/components/Twemoji";
import EmojiPicker from "@/components/EmojiPicker";
import styles from "./CreatePollModal.module.css";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  channelId: number;
}

interface Answer {
  text: string;
  emoji: string | null;
}

const QUESTION_MAX = 300;
const DURATIONS: { label: string; hours: number }[] = [
  { label: "1 hour", hours: 1 },
  { label: "4 hours", hours: 4 },
  { label: "8 hours", hours: 8 },
  { label: "24 hours", hours: 24 },
  { label: "3 days", hours: 72 },
  { label: "1 week", hours: 168 },
  { label: "2 weeks", hours: 336 },
];

const EMPTY: Answer[] = [
  { text: "", emoji: null },
  { text: "", emoji: null },
];

export default function CreatePollModal({ isOpen, onClose, channelId }: Props) {
  const { mutate } = useSWRConfig();
  const [question, setQuestion] = useState("");
  const [answers, setAnswers] = useState<Answer[]>(EMPTY);
  const [duration, setDuration] = useState(24);
  const [multiselect, setMultiselect] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [picker, setPicker] = useState<{ index: number; x: number; y: number } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuestion("");
      setAnswers(EMPTY);
      setDuration(24);
      setMultiselect(false);
      setSubmitting(false);
      setPicker(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const filled = answers.filter((a) => a.text.trim());
  const canPost = question.trim().length > 0 && filled.length >= 1 && !submitting;

  function setAnswer(i: number, patch: Partial<Answer>) {
    setAnswers((prev) => prev.map((a, idx) => (idx === i ? { ...a, ...patch } : a)));
  }

  async function post() {
    if (!canPost) return;
    setSubmitting(true);
    try {
      await mutationFetcher(POLL_ENDPOINTS.create(channelId), {
        method: "POST",
        body: {
          question: question.trim(),
          answers: filled.map((a) => ({ text: a.text.trim(), emoji: a.emoji })),
          duration_hours: duration,
          allow_multiselect: multiselect,
        },
      });
      await mutate(MESSAGE_ENDPOINTS.list(channelId));
      onClose();
    } catch {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.overlay} onMouseDown={onClose}>
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h1 className={styles.title}>Create a Poll</h1>
          <button className={styles.close} aria-label="Close" onClick={onClose}>
            <CloseIcon width={24} height={24} />
          </button>
        </div>

        <div className={styles.body}>
          <label className={styles.label} htmlFor="poll-question">
            Question
          </label>
          <textarea
            id="poll-question"
            className={styles.question}
            placeholder="What question do you want to ask?"
            value={question}
            maxLength={QUESTION_MAX}
            rows={1}
            onChange={(e) => setQuestion(e.target.value)}
            autoFocus
          />
          <div className={styles.counter}>
            {question.length} / {QUESTION_MAX}
          </div>

          <label className={styles.label}>Answers</label>
          <div className={styles.answers}>
            {answers.map((a, i) => (
              <div key={i} className={styles.answerRow}>
                <button
                  type="button"
                  className={styles.answerEmoji}
                  aria-label={`Add emoji, answer ${i + 1}`}
                  onClick={(e) => {
                    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    setPicker({ index: i, x: r.left, y: r.bottom + 4 });
                  }}
                >
                  {a.emoji ? <Twemoji char={a.emoji} size={20} /> : <EmojiIcon width={18} height={18} />}
                </button>
                <input
                  className={styles.answerInput}
                  placeholder="Type your answer"
                  value={a.text}
                  maxLength={55}
                  aria-label={`Answer ${i + 1}`}
                  onChange={(e) => setAnswer(i, { text: e.target.value })}
                />
                {answers.length > 1 && (
                  <button
                    className={styles.answerDelete}
                    aria-label={`Remove answer ${i + 1}`}
                    onClick={() => setAnswers((prev) => prev.filter((_, idx) => idx !== i))}
                  >
                    <TrashIcon width={16} height={16} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {answers.length < 10 && (
            <button
              className={styles.addAnswer}
              onClick={() => setAnswers((p) => [...p, { text: "", emoji: null }])}
            >
              <PlusIcon width={20} height={20} /> Add another answer
            </button>
          )}

          <label className={styles.label}>Duration</label>
          <select
            className={styles.select}
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
          >
            {DURATIONS.map((d) => (
              <option key={d.hours} value={d.hours}>
                {d.label}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.footer}>
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={multiselect}
              onChange={(e) => setMultiselect(e.target.checked)}
            />
            Allow Multiple Answers
          </label>
          <button className={styles.post} onClick={post} disabled={!canPost}>
            {submitting ? "Posting…" : "Post"}
          </button>
        </div>
      </div>

      {picker && (
        // Stop mousedown from bubbling to the overlay's onClose (which would
        // otherwise dismiss the whole poll modal when picking an emoji).
        <div onMouseDown={(e) => e.stopPropagation()}>
          <EmojiPicker
            onSelect={(char) => {
              setAnswer(picker.index, { emoji: char });
              setPicker(null);
            }}
            onClose={() => setPicker(null)}
            style={{
              left: Math.max(8, Math.min(picker.x, window.innerWidth - 498 - 8)),
              top: Math.max(8, Math.min(picker.y, window.innerHeight - 509 - 8)),
            }}
          />
        </div>
      )}
    </div>
  );
}
