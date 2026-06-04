"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { CloseIcon, CheckIcon, LockIcon, ChevronRightIcon } from "@/components/icons";
import styles from "./NitroModal.module.css";

type Step = "select-plan" | "plan-payment" | "payment-type" | "card";
type Plan = "nitro" | "basic";
type Billing = "yearly" | "monthly";

interface Props {
  isOpen: boolean;
  /** If passed, modal opens directly into the Plan & Payment step for this plan. */
  initialPlan?: Plan | null;
  onClose: () => void;
}

const PRICES: Record<Plan, { monthly: string; yearly: string; yearlyPerMonth: string; savePct: number; tier: string }> = {
  nitro: { monthly: "$9.99", yearly: "$99.99", yearlyPerMonth: "$8.33", savePct: 16, tier: "NITRO" },
  basic: { monthly: "$2.99", yearly: "$29.99", yearlyPerMonth: "$2.49", savePct: 16, tier: "NITRO BASIC" },
};

export default function NitroModal({ isOpen, initialPlan = null, onClose }: Props) {
  const [step, setStep] = useState<Step>("select-plan");
  // `plan` is always a concrete tier; "select-plan" step ignores it. This keeps
  // every downstream step (`plan-payment`, `payment-type`, `card`) statically
  // typed as `Plan` without a non-null assertion.
  const [plan, setPlan] = useState<Plan>("nitro");
  const [billing, setBilling] = useState<Billing>("yearly");

  // Re-seed state when the modal opens.
  useEffect(() => {
    if (!isOpen) return;
    if (initialPlan) {
      setPlan(initialPlan);
      setStep("plan-payment");
    } else {
      setPlan("nitro");
      setStep("select-plan");
    }
    setBilling("yearly");
  }, [isOpen, initialPlan]);

  // ESC closes.
  useEffect(() => {
    if (!isOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  function pickPlan(next: Plan) {
    setPlan(next);
    setStep("plan-payment");
  }
  function goPayment() { setStep("payment-type"); }
  function goCard() { setStep("card"); }
  function backTo(prev: Step) { setStep(prev); }

  return (
    <div className={styles.overlay} onMouseDown={onClose}>
      <div
        className={`${styles.modal} ${step === "select-plan" ? styles.modalTall : ""}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {step === "select-plan" ? (
          <SelectPlanStep onPickPlan={pickPlan} onClose={onClose} />
        ) : (
          <>
            <PlanHeader plan={plan} />
            <button
              type="button"
              className={styles.closeOnHeader}
              aria-label="Close"
              onClick={onClose}
            >
              <CloseIcon width={20} height={20} />
            </button>

            {step === "plan-payment" && (
              <PlanPaymentStep
                plan={plan}
                billing={billing}
                setBilling={setBilling}
                onBack={() => backTo("select-plan")}
                onNext={goPayment}
              />
            )}
            {step === "payment-type" && (
              <PaymentTypeStep
                onBack={() => backTo("plan-payment")}
                onSelectCard={goCard}
              />
            )}
            {step === "card" && (
              <CardStep onBack={() => backTo("payment-type")} onClose={onClose} />
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ── Step 1: Select Plan ──────────────────────────────────────────────────── */
function SelectPlanStep({
  onPickPlan,
  onClose,
}: {
  onPickPlan: (p: Plan) => void;
  onClose: () => void;
}) {
  return (
    <>
      <header className={styles.selectHeader}>
        <h2 className={styles.selectTitle}>Select Plan</h2>
        <button type="button" className={styles.closeBtn} aria-label="Close" onClick={onClose}>
          <CloseIcon width={20} height={20} />
        </button>
      </header>

      <div className={styles.planList}>
        <PlanCard
          plan="nitro"
          popular
          onClick={() => onPickPlan("nitro")}
        />
        <PlanCard
          plan="basic"
          onClick={() => onPickPlan("basic")}
        />
      </div>
    </>
  );
}

function PlanCard({
  plan,
  popular = false,
  onClick,
}: {
  plan: Plan;
  popular?: boolean;
  onClick: () => void;
}) {
  const isNitro = plan === "nitro";
  const features = isNitro
    ? [
        { icon: "↑", label: "500MB uploads" },
        { icon: "☺", label: "Custom emoji anywhere" },
        { icon: "✦", label: "Unlimited Super Reactions" },
        { icon: "▶", label: "HD video streaming" },
        { icon: "◆", label: "2 Server Boosts" },
        { icon: "♛", label: "Custom profiles and more!" },
      ]
    : [
        { icon: "↑", label: "50MB uploads" },
        { icon: "☺", label: "Custom emoji anywhere" },
        { icon: "✦", label: "Unlimited Super Reactions" },
        { icon: "◉", label: "Special Nitro badge on your profile" },
      ];

  return (
    <button
      type="button"
      onClick={onClick}
      className={`${styles.planCard} ${isNitro ? styles.planCardNitro : styles.planCardBasic}`}
    >
      {popular && <div className={styles.popularPill}>POPULAR</div>}
      {isNitro && (
        <Image
          src="/images/friends/space-pink-wumpus.svg"
          alt=""
          width={140}
          height={140}
          className={styles.cardMascot}
          aria-hidden="true"
        />
      )}
      <h3 className={styles.cardTier}>{PRICES[plan].tier}</h3>
      <div className={styles.cardPriceRow}>
        <span className={styles.cardPrice}>{PRICES[plan].monthly}</span>
        <span className={styles.cardPriceUnit}>/month</span>
      </div>
      <div className={styles.cardYearly}>{PRICES[plan].yearly}/year</div>
      <div className={styles.cardDivider} />
      <ul className={styles.cardFeatures}>
        {features.map((f) => (
          <li key={f.label}>
            <span className={styles.cardFeatureIcon}>{f.icon}</span>
            {f.label}
          </li>
        ))}
      </ul>
    </button>
  );
}

/* ── Header (plan name + mascot) shared across later steps ────────────────── */
function PlanHeader({ plan }: { plan: Plan }) {
  const mascot = plan === "nitro"
    ? "/images/friends/space-pink-wumpus.svg"
    : "/images/friends/space-green-wumpus.svg";
  return (
    <div className={`${styles.planHeader} ${plan === "nitro" ? styles.planHeaderNitro : styles.planHeaderBasic}`}>
      <div className={styles.planHeaderClouds} aria-hidden="true" />
      <Image
        src={mascot}
        alt=""
        width={140}
        height={140}
        className={styles.planHeaderMascot}
        aria-hidden="true"
      />
      <h2 className={styles.planHeaderTitle}>{PRICES[plan].tier}</h2>
    </div>
  );
}

/* ── Breadcrumb ───────────────────────────────────────────────────────────── */
function Breadcrumb({ current }: { current: "select-plan" | "payment" | "review" }) {
  const items: { key: typeof current; label: string }[] = [
    { key: "select-plan", label: "Select Plan" },
    { key: "payment", label: "Payment" },
    { key: "review", label: "Review" },
  ];
  return (
    <nav className={styles.breadcrumb}>
      {items.map((item, i) => (
        <React.Fragment key={item.key}>
          <span className={item.key === current ? styles.crumbActive : styles.crumbInactive}>
            {item.label}
          </span>
          {i < items.length - 1 && (
            <ChevronRightIcon className={styles.crumbSep} width={16} height={16} />
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}

/* ── Step 2: Plan & Payment (yearly / monthly) ────────────────────────────── */
function PlanPaymentStep({
  plan,
  billing,
  setBilling,
  onBack,
  onNext,
}: {
  plan: Plan;
  billing: Billing;
  setBilling: (b: Billing) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const price = billing === "yearly" ? PRICES[plan].yearly : PRICES[plan].monthly;
  return (
    <div className={styles.body}>
      <h3 className={styles.bodyHeading}>Plan &amp; Payment</h3>
      <Breadcrumb current="select-plan" />

      <div className={styles.chooseLabel}>Choose one:</div>
      <RadioRow
        checked={billing === "yearly"}
        onClick={() => setBilling("yearly")}
        left={
          <>
            <span>Yearly</span>
            <span className={styles.savePill}>SAVE {PRICES[plan].savePct}%</span>
          </>
        }
        right={PRICES[plan].yearly}
      />
      <RadioRow
        checked={billing === "monthly"}
        onClick={() => setBilling("monthly")}
        left={<span>Monthly</span>}
        right={PRICES[plan].monthly}
      />

      <div className={styles.totalRow}>
        <div className={styles.totalLabel}>Total</div>
        <div className={styles.totalAmount}>
          {price} <span className={styles.totalUnit}>/ {billing === "yearly" ? "Year" : "Month"}</span>
        </div>
      </div>

      <div className={styles.infoRow}>
        <span className={styles.infoBadge}>i</span>
        <span>
          Final price and currency will be based on your selected payment method.{" "}
          <a
              href="#"
              target="_blank"
              rel="noopener noreferrer"
              className={styles.infoLink}
            >Learn More.</a>
        </span>
      </div>

      <FooterActions
        onBack={onBack}
        primary={{ label: "Select", onClick: onNext, enabled: true }}
      />
    </div>
  );
}

function RadioRow({
  checked,
  onClick,
  left,
  right,
}: {
  checked: boolean;
  onClick: () => void;
  left: React.ReactNode;
  right: React.ReactNode;
}) {
  return (
    <button type="button" className={styles.radioRow} onClick={onClick}>
      <span className={`${styles.radioBox} ${checked ? styles.radioBoxOn : ""}`}>
        {checked && <CheckIcon width={14} height={14} />}
      </span>
      <span className={styles.radioLeft}>{left}</span>
      <span className={styles.radioRight}>{right}</span>
    </button>
  );
}

/* ── Step 3: Payment Type ─────────────────────────────────────────────────── */
function PaymentTypeStep({
  onBack,
  onSelectCard,
}: {
  onBack: () => void;
  onSelectCard: () => void;
}) {
  return (
    <div className={styles.body}>
      <h3 className={styles.bodyHeading}>Payment</h3>
      <Breadcrumb current="payment" />

      <div className={styles.sectionLabel}>Select Payment Type</div>
      <div className={styles.paymentGrid}>
        <button type="button" className={styles.paymentTile} onClick={onSelectCard}>
          <span className={styles.paymentIcon} aria-hidden="true">
            <span className={styles.cardSwatch} />
          </span>
          <span className={styles.paymentLabel}>Card</span>
        </button>
        <button
          type="button"
          className={`${styles.paymentTile} ${styles.paymentTileDisabled}`}
          disabled
          aria-disabled="true"
          title="PayPal is not available"
        >
          <span className={styles.paymentIcon} aria-hidden="true">
            <span className={styles.paypalSwatch}>P</span>
          </span>
          <span className={styles.paymentLabel}>PayPal</span>
        </button>
      </div>

      <FooterActions onBack={onBack} secure />
    </div>
  );
}

/* ── Step 5: Card ─────────────────────────────────────────────────────────── */
const CARD_BRANDS = ["VISA", "MC", "DISC", "AMEX", "JCB", "DC", "UP"];

function formatCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 19);
  return digits.replace(/(.{4})/g, "$1 ").trim();
}

function formatExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function formatCvc(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 4);
}

function CardStep({ onBack, onClose }: { onBack: () => void; onClose: () => void }) {
  const [cardNumber, setCardNumber] = useState("");
  const [exp, setExp] = useState("");
  const [cvc, setCvc] = useState("");
  const [name, setName] = useState("");

  return (
    <div className={styles.body}>
      <h3 className={styles.bodyHeading}>Payment</h3>
      <Breadcrumb current="payment" />

      <div className={styles.cardFieldHeaderRow}>
        <label htmlFor="card-number" className={styles.fieldLabel}>Card Number</label>
        <div className={styles.brandStrip}>
          {CARD_BRANDS.map((b) => (
            <span key={b} className={styles.brandPill}>{b}</span>
          ))}
        </div>
      </div>
      <div className={styles.cardInputWrap}>
        <span className={styles.cardSwatchInline} aria-hidden="true" />
        <input
          id="card-number"
          type="text"
          inputMode="numeric"
          autoComplete="cc-number"
          placeholder="Card Number"
          className={styles.cardInput}
          value={cardNumber}
          onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
        />
        <span className={styles.autofillPill}>
          Autofill <span className={styles.linkBadge}>link</span>
        </span>
      </div>

      <div className={styles.twoFieldRow}>
        <div className={styles.fieldCol}>
          <label htmlFor="card-exp" className={styles.fieldLabel}>Expiration Date</label>
          <input
            id="card-exp"
            type="text"
            inputMode="numeric"
            autoComplete="cc-exp"
            placeholder="MM/YY"
            className={styles.textInput}
            value={exp}
            onChange={(e) => setExp(formatExpiry(e.target.value))}
            maxLength={5}
          />
        </div>
        <div className={styles.fieldCol}>
          <label htmlFor="card-cvc" className={styles.fieldLabel}>CVC</label>
          <input
            id="card-cvc"
            type="text"
            inputMode="numeric"
            autoComplete="cc-csc"
            placeholder="Security Code"
            className={styles.textInput}
            value={cvc}
            onChange={(e) => setCvc(formatCvc(e.target.value))}
            maxLength={4}
          />
        </div>
      </div>

      <label htmlFor="card-name" className={styles.fieldLabel}>Name On The Card</label>
      <input
        id="card-name"
        type="text"
        autoComplete="cc-name"
        placeholder="Name"
        className={styles.textInput}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />

      <FooterActions
        onBack={onBack}
        secure
        primary={{ label: "Next", enabled: true, onClick: onClose }}
      />
    </div>
  );
}

/* ── Shared footer (Back / Secure / Primary) ──────────────────────────────── */
function FooterActions({
  onBack,
  secure = false,
  primary,
}: {
  onBack: () => void;
  secure?: boolean;
  primary?: { label: string; onClick: () => void; enabled: boolean };
}) {
  return (
    <div className={styles.footer}>
      <button type="button" className={styles.backBtn} onClick={onBack}>
        Back
      </button>
      <div className={styles.footerRight}>
        {secure && (
          <span className={styles.secure}>
            <LockIcon width={14} height={14} />
            <span>Secure</span>
          </span>
        )}
        {primary && (
          <button
            type="button"
            className={styles.primaryBtn}
            disabled={!primary.enabled}
            onClick={primary.onClick}
          >
            {primary.label}
          </button>
        )}
      </div>
    </div>
  );
}
