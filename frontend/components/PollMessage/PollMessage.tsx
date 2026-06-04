"use client";

import React, { useState } from "react";
import { mutationFetcher } from "@/lib/fetcher";
import { POLL_ENDPOINTS } from "@/api/endpoints";
import { Poll } from "@/lib/discord";
import { formatPollTimeLeft, parseUtc } from "@/lib/time";
import Twemoji from "@/components/Twemoji";
import { CheckIcon, RadioSelectedIcon, RadioUnselectedIcon } from "@/components/icons";
import styles from "./PollMessage.module.css";

interface Props {
  poll: Poll;
  channelId: number;
  onChanged: () => void;
}

/**
 * Discord poll: pick answer(s) then Vote, or peek via Show Results. Once voted,
 * results (bars + percentages) show with a checkmark on your pick and a Remove
 * Vote button.
 */
export default function PollMessage({ poll, channelId, onChanged }: Props) {
  const [selected, setSelected] = useState<number[]>([]);
  const [showResults, setShowResults] = useState(false);
  const [busy, setBusy] = useState(false);

  const closed = poll.is_finalized || parseUtc(poll.expires_at).getTime() <= Date.now();
  const hasVoted = poll.answers.some((a) => a.me_voted);
  const revealed = hasVoted || showResults || closed;

  function selectAnswer(answerId: number) {
    if (hasVoted || closed) return;
    setSelected((prev) =>
      poll.allow_multiselect
        ? prev.includes(answerId)
          ? prev.filter((id) => id !== answerId)
          : [...prev, answerId]
        : [answerId],
    );
  }

  async function submitVote() {
    if (busy || selected.length === 0) return;
    setBusy(true);
    try {
      for (const answerId of selected) {
        await mutationFetcher(POLL_ENDPOINTS.vote(channelId, poll.poll_id, answerId), {
          method: "PUT",
        });
      }
      setSelected([]);
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function removeVote() {
    if (busy) return;
    setBusy(true);
    try {
      for (const a of poll.answers.filter((x) => x.me_voted)) {
        await mutationFetcher(POLL_ENDPOINTS.vote(channelId, poll.poll_id, a.answer_id), {
          method: "DELETE",
        });
      }
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.poll}>
      <div className={styles.question}>{poll.question_text}</div>
      <div className={styles.subtitle}>
        {poll.allow_multiselect ? "Select one or more answers" : "Select one answer"}
      </div>

      <div className={styles.answers} aria-label="Poll options">
        {poll.answers.map((a) => {
          const pct = poll.total_votes > 0 ? Math.round((a.count / poll.total_votes) * 100) : 0;
          const isSelected = selected.includes(a.answer_id);
          return (
            <button
              key={a.answer_id}
              type="button"
              className={`${styles.answer} ${a.me_voted ? styles.answerVoted : ""} ${
                isSelected ? styles.answerSelected : ""
              }`}
              onClick={() => selectAnswer(a.answer_id)}
              disabled={closed || hasVoted}
            >
              {revealed && <span className={styles.bar} style={{ width: `${pct}%` }} />}
              <span className={styles.answerInner}>
                {a.emoji && <Twemoji char={a.emoji} size={18} />}
                <span className={styles.answerText}>{a.text}</span>
                {revealed ? (
                  <span className={styles.answerRight}>
                    <span className={styles.answerStats}>
                      {a.count} {a.count === 1 ? "vote" : "votes"}
                      <span className={styles.answerPct}>{pct}%</span>
                    </span>
                    {a.me_voted && (
                      <span className={styles.voteCheck}>
                        <CheckIcon width={14} height={14} />
                      </span>
                    )}
                  </span>
                ) : isSelected ? (
                  <RadioSelectedIcon width={24} height={24} className={styles.radioOn} />
                ) : (
                  <RadioUnselectedIcon width={24} height={24} className={styles.radioOff} />
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className={styles.footer}>
        <span className={styles.footerInfo}>
          {poll.total_votes} {poll.total_votes === 1 ? "vote" : "votes"} ·{" "}
          {formatPollTimeLeft(poll.expires_at)}
        </span>
        {!closed && !revealed && (
          <button type="button" className={styles.linkBtn} onClick={() => setShowResults(true)}>
            Show results
          </button>
        )}
        {!closed && !hasVoted && showResults && (
          <button type="button" className={styles.linkBtn} onClick={() => setShowResults(false)}>
            Hide results
          </button>
        )}
        {!closed &&
          (hasVoted ? (
            <button type="button" className={styles.voteBtn} onClick={removeVote} disabled={busy}>
              Remove Vote
            </button>
          ) : (
            <button
              type="button"
              className={styles.voteBtn}
              onClick={submitVote}
              disabled={busy || selected.length === 0}
            >
              Vote
            </button>
          ))}
      </div>
    </div>
  );
}
