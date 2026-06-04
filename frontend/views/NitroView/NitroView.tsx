"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import {
  NitroIcon,
  GiftIcon,
  HeartIcon,
  CheckIcon,
  XmarkIcon,
} from "@/components/icons";
import NitroModal from "@/components/NitroModal";
import Tooltip from "@/components/common/Tooltip";
import FloatingCta from "./FloatingCta";
import styles from "./NitroView.module.css";

type Section = "home" | "whatsNew" | "bestOfNitro" | "plans" | "compare";
type SubscribePlan = "nitro" | "basic" | null;
type OpenSubscribe = (plan?: SubscribePlan) => void;

const SubscribeContext = React.createContext<OpenSubscribe>(() => {});
function useSubscribe() { return React.useContext(SubscribeContext); }

const SUB_NAV: { id: Section; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "whatsNew", label: "What's New" },
  { id: "bestOfNitro", label: "Best of Nitro" },
  { id: "plans", label: "Plans" },
  { id: "compare", label: "Compare" },
];

export default function NitroView() {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const heroCtaRef = useRef<HTMLDivElement | null>(null);
  const closingCtaRef = useRef<HTMLDivElement | null>(null);
  const plansCtaRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Record<Section, React.RefObject<HTMLElement | null>>>({
    home: React.createRef<HTMLElement>(),
    whatsNew: React.createRef<HTMLElement>(),
    bestOfNitro: React.createRef<HTMLElement>(),
    plans: React.createRef<HTMLElement>(),
    compare: React.createRef<HTMLElement>(),
  });
  const anchorRefs = useMemo(
    () => [heroCtaRef, plansCtaRef, closingCtaRef],
    [],
  );
  const [active, setActive] = useState<Section>("home");
  // While a click-driven smooth scroll is in flight, suppress the scroll-spy so
  // it doesn't flicker through intermediate sections before settling.
  const programmaticScrollUntil = useRef<number>(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalPlan, setModalPlan] = useState<SubscribePlan>(null);

  const openSubscribe = useCallback<OpenSubscribe>((plan = null) => {
    setModalPlan(plan ?? null);
    setModalOpen(true);
  }, []);

  function scrollTo(id: Section) {
    const el = sectionRefs.current[id].current;
    const scroller = scrollRef.current;
    if (!el || !scroller) return;
    const top = el.offsetTop - 24;
    // Lock the spy long enough for the smooth scroll to land on the target.
    programmaticScrollUntil.current = Date.now() + 800;
    scroller.scrollTo({ top, behavior: "smooth" });
    setActive(id);
  }

  // Scroll-spy: highlight the tab for whichever section currently sits under the
  // top of the scroll viewport (matching the -24px offset used by scrollTo).
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const refs = sectionRefs.current;

    function onScroll() {
      if (Date.now() < programmaticScrollUntil.current) return;
      const scrollTop = scroller!.scrollTop;
      // If we're at the very bottom, force the last section active (a short
      // final section may never reach the top threshold otherwise).
      const atBottom =
        scrollTop + scroller!.clientHeight >= scroller!.scrollHeight - 2;
      let current: Section = SUB_NAV[0].id;
      if (atBottom) {
        current = SUB_NAV[SUB_NAV.length - 1].id;
      } else {
        for (const { id } of SUB_NAV) {
          const el = refs[id].current;
          if (el && el.offsetTop - 24 <= scrollTop + 1) current = id;
        }
      }
      setActive((prev) => (prev === current ? prev : current));
    }

    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <SubscribeContext.Provider value={openSubscribe}>
      <div className={styles.wrapper}>
        <SubNav active={active} onSelect={scrollTo} />

        <div className={styles.scroll} ref={scrollRef}>
          <HeroSection ref={sectionRefs.current.home} ctaRef={heroCtaRef} />
          <WhatsNewSection ref={sectionRefs.current.whatsNew} />
          <BestOfNitroSection ref={sectionRefs.current.bestOfNitro} />
          <PlansSection ref={sectionRefs.current.plans} ctaRef={plansCtaRef} />
          <CompareSection ref={sectionRefs.current.compare} />
          <ClosingCtaSection ctaRef={closingCtaRef} />
        </div>
        <FloatingCta
          anchorRefs={anchorRefs}
          onSubscribe={() => openSubscribe()}
        />
      </div>
      <NitroModal
        isOpen={modalOpen}
        initialPlan={modalPlan}
        onClose={() => setModalOpen(false)}
      />
    </SubscribeContext.Provider>
  );
}

/* ── Sub-nav (Home / What's New / Best of Nitro / Plans / Compare) ────────── */
interface SubNavProps {
  active: Section;
  onSelect: (id: Section) => void;
}
function SubNav({ active, onSelect }: SubNavProps) {
  const openSubscribe = useSubscribe();
  return (
    <header className={styles.subNav}>
      <NitroIcon className={styles.subNavLogo} width={24} height={24} />
      <nav className={styles.subNavTabs}>
        {SUB_NAV.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`${styles.subNavTab} ${
              active === tab.id ? styles.subNavTabActive : ""
            }`}
            onClick={() => onSelect(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>
      <div className={styles.subNavRight}>
        <Tooltip label="Wishlist" position="bottom">
          <button
            type="button"
            className={styles.iconBtn}
            aria-label="Wishlist"
            disabled
          >
            <HeartIcon width={20} height={20} />
          </button>
        </Tooltip>
        <button type="button" className={styles.giftBtn} onClick={() => openSubscribe()}>
          <GiftIcon width={18} height={18} />
          <span>Gift Nitro</span>
        </button>
      </div>
    </header>
  );
}

/* ── Subscribe + Gift Nitro button pair (hero + closing) ──────────────────── */
function CtaPair() {
  const openSubscribe = useSubscribe();
  return (
    <>
      <button type="button" className={styles.ctaSubscribe} onClick={() => openSubscribe()}>
        <NitroIcon width={20} height={20} />
        <span>Subscribe</span>
      </button>
      <button type="button" className={styles.ctaGift} onClick={() => openSubscribe()}>
        <GiftIcon width={20} height={20} />
        <span>Gift Nitro</span>
      </button>
    </>
  );
}

/* ── Hero ─────────────────────────────────────────────────────────────────── */
interface CtaSectionProps {
  ctaRef: React.RefObject<HTMLDivElement | null>;
}
const HeroSection = React.forwardRef<HTMLElement, CtaSectionProps>(
  function HeroSection({ ctaRef }, ref) {
    return (
      <section ref={ref} className={styles.hero}>
        <div className={styles.heroDecorStar} aria-hidden="true" />
        <div className={styles.heroDecorKey} aria-hidden="true" />
        <div className={styles.heroDecorOrb} aria-hidden="true" />
        <Image
          src="/images/friends/space-pink-wumpus.svg"
          alt=""
          width={260}
          height={260}
          className={styles.heroMascot}
          aria-hidden="true"
          priority
        />

        <h1 className={styles.heroTitle}>
          UNLOCK A WORLD OF<br />PERKS WITH NITRO
        </h1>
        <div className={styles.heroCtaRow} ref={ctaRef}>
          <CtaPair />
        </div>
        <p className={styles.heroFinePrint}>
          Plans start at only $2.99/month. Cancel anytime
        </p>
      </section>
    );
  },
);

/* ── What's New ───────────────────────────────────────────────────────────── */
const WhatsNewSection = React.forwardRef<HTMLElement>(function WhatsNewSection(
  _props,
  ref,
) {
  const openSubscribe = useSubscribe();
  return (
    <section ref={ref} className={styles.section}>
      <h2 className={styles.displayHeading}>WHAT&apos;S NEW</h2>

      <article className={styles.featureCard}>
        <div className={styles.featureCardBody}>
          <h3 className={styles.featureCardTitle}>
            Nitro now comes with Xbox<br />Game Pass (Starter Edition)
          </h3>
          <ul className={styles.featureCardList}>
            <li><span className={styles.bullet}>▦</span>50+ games like Stardew Valley &amp; Fallout 4</li>
            <li><span className={styles.bullet}>☁</span>10 hours of cloud gaming each month</li>
            <li><span className={styles.bullet}>★</span>Earn Rewards with Xbox just by playing</li>
            <li><span className={styles.bullet}>▶</span>Cloud gaming for select games from your Xbox library</li>
          </ul>
          <button type="button" className={styles.cardSubscribeBtn} onClick={() => openSubscribe("nitro")}>
            <NitroIcon width={18} height={18} />
            <span>Subscribe</span>
          </button>
          <span className={styles.cardLink}>Terms &amp; eligibility rules apply.</span>
        </div>
        <div className={styles.featureCardArt} aria-hidden="true">
          <div className={styles.xboxArt}>XBOX GAME PASS</div>
        </div>
      </article>

      <div className={styles.twoCol}>
        <article className={styles.miniCard}>
          <div className={styles.miniCardArt} aria-hidden="true">
            <video
              className={styles.miniCardVideo}
              src="/videos/unlock-more-orbs.webm"
              autoPlay
              loop
              muted
              playsInline
            />
          </div>
          <h3 className={styles.miniCardTitle}>Unlock more Orbs with Nitro</h3>
          <p className={styles.miniCardDesc}>
            Grow your stash with monthly Orb drops and a 1.2x multiplier on Quest Rewards.
          </p>
          <button type="button" className={styles.ghostBtn} disabled>Check it out</button>
        </article>

        <article className={styles.miniCard}>
          <div className={styles.miniCardArt} aria-hidden="true">
            <video
              className={styles.miniCardVideo}
              src="/videos/same-name-new-look.webm"
              autoPlay
              loop
              muted
              playsInline
            />
          </div>
          <h3 className={styles.miniCardTitle}>Same name. New look.</h3>
          <p className={styles.miniCardDesc}>
            Mix and match fonts, effects, and colors to create a display name that stands out in style.
          </p>
          <button type="button" className={styles.ghostBtn} disabled>Take me there</button>
        </article>
      </div>
    </section>
  );
});

/* ── Best of Nitro ────────────────────────────────────────────────────────── */
interface BestCard {
  title: string;
  desc: string;
  cta: string;
  tone: "purple" | "blue" | "pink" | "violet";
  video: string;
}

interface FeaturedBestCard extends BestCard {
  /** Which side the text block sits on inside the landscape card. */
  align: "text-left" | "text-right";
}

const BEST_OF_FEATURED: FeaturedBestCard[] = [
  {
    title: "Show off your style",
    desc: "Add an animated avatar, profile theme, banner image, and more.",
    cta: "Take me there",
    tone: "purple",
    video: "/videos/show-style-video.webm",
    align: "text-left",
  },
  {
    title: "Make this place your space",
    desc: "Choose from 20+ color app themes and custom app icons.",
    cta: "Take me there",
    tone: "blue",
    video: "/videos/changing-themes.webm",
    align: "text-right",
  },
];

const BEST_OF_GRID: BestCard[] = [
  {
    title: "Up your emoji game",
    desc: "Hype, roast, and meme with custom emoji anywhere.",
    cta: "Take me there",
    tone: "pink",
    video: "/videos/emoji-video.webm",
  },
  {
    title: "No limits, all fun",
    desc: "Upload bigger files and stream in HD up to 4K 60FPS.",
    cta: "Take me there",
    tone: "violet",
    video: "/videos/better-quality-video.webm",
  },
];

const BestOfNitroSection = React.forwardRef<HTMLElement>(function BestOfNitroSection(
  _props,
  ref,
) {
  return (
    <section ref={ref} className={styles.section}>
      <h2 className={styles.displayHeading}>BEST OF NITRO</h2>

      {BEST_OF_FEATURED.map((card) => (
        <article
          key={card.title}
          className={`${styles.featuredCard} ${styles[`tone_${card.tone}`]} ${
            card.align === "text-right" ? styles.featuredCardArtFirst : ""
          }`}
        >
          <div className={styles.featuredCardBody}>
            <h3 className={styles.featuredCardTitle}>{card.title}</h3>
            <p className={styles.featuredCardDesc}>{card.desc}</p>
            <button type="button" className={styles.ghostBtn} disabled>
              {card.cta}
            </button>
          </div>
          <div className={styles.featuredCardArt} aria-hidden="true">
            <video
              className={styles.featuredCardVideo}
              src={card.video}
              autoPlay
              loop
              muted
              playsInline
            />
          </div>
        </article>
      ))}

      <div className={styles.bestGrid}>
        {BEST_OF_GRID.map((card) => (
          <article
            key={card.title}
            className={`${styles.bestCard} ${styles[`tone_${card.tone}`]}`}
          >
            <div className={styles.bestCardArt} aria-hidden="true">
              <video
                className={styles.bestCardVideo}
                src={card.video}
                autoPlay
                loop
                muted
                playsInline
              />
            </div>
            <div className={styles.bestCardBody}>
              <h3 className={styles.bestCardTitle}>{card.title}</h3>
              <p className={styles.bestCardDesc}>{card.desc}</p>
              <button type="button" className={styles.ghostBtn} disabled>
                {card.cta}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
});

/* ── Pick Your Plan ───────────────────────────────────────────────────────── */
const PlansSection = React.forwardRef<HTMLElement, CtaSectionProps>(
  function PlansSection({ ctaRef }, ref) {
  return (
    <section ref={ref} className={styles.section}>
      <h2 className={styles.displayHeading}>PICK YOUR PLAN</h2>
      <div className={styles.plansGrid} ref={ctaRef}>
        <PlanCard
          tier="NITRO BASIC"
          price="$2.99"
          yearly="$29.99/year"
          accent="basic"
          popular={false}
          features={[
            { icon: "↑", label: "50MB uploads" },
            { icon: "☺", label: "Custom emoji anywhere" },
            { icon: "✦", label: "Unlimited Super Reactions" },
            { icon: "◉", label: "Special Nitro badge on your profile" },
          ]}
          plus={null}
        />
        <PlanCard
          tier="NITRO"
          price="$9.99"
          yearly="$99.99/year"
          accent="premium"
          popular
          plus="Everything in Basic, plus"
          features={[
            { icon: "↑", label: "500MB uploads" },
            { icon: "☺", label: "Custom emoji anywhere" },
            { icon: "✦", label: "Unlimited Super Reactions" },
            { icon: "▶", label: "HD video streaming" },
            { icon: "◆", label: "2 Server Boosts" },
            { icon: "♛", label: "Custom profiles and more!" },
          ]}
        />
      </div>
    </section>
  );
});

interface PlanCardProps {
  tier: string;
  price: string;
  yearly: string;
  accent: "basic" | "premium";
  popular: boolean;
  plus: string | null;
  features: { icon: string; label: string }[];
}
function PlanCard({ tier, price, yearly, accent, popular, plus, features }: PlanCardProps) {
  const openSubscribe = useSubscribe();
  const plan: SubscribePlan = accent === "premium" ? "nitro" : "basic";
  return (
    <div className={`${styles.planCard} ${styles[`plan_${accent}`]}`}>
      {popular && <div className={styles.popularBadge}>POPULAR</div>}
      {accent === "premium" && (
        <Image
          src="/images/friends/space-pink-wumpus.svg"
          alt=""
          width={160}
          height={160}
          className={styles.planMascot}
          aria-hidden="true"
        />
      )}
      <h3 className={styles.planTier}>{tier}</h3>
      <div className={styles.planPriceRow}>
        <span className={styles.planPrice}>{price}</span>
        <span className={styles.planPriceUnit}>/month</span>
      </div>
      <div className={styles.planYearly}>{yearly}</div>
      <div className={styles.planDivider} />
      {plus && <div className={styles.planPlus}>{plus}</div>}
      <ul className={styles.planFeatures}>
        {features.map((feature) => (
          <li key={feature.label}>
            <span className={styles.planFeatureIcon}>{feature.icon}</span>
            {feature.label}
          </li>
        ))}
      </ul>
      <button
        type="button"
        className={popular ? styles.planSubscribePrimary : styles.planSubscribeSecondary}
        onClick={() => openSubscribe(plan)}
      >
        <NitroIcon width={18} height={18} />
        <span>Subscribe</span>
      </button>
    </div>
  );
}

/* ── Compare table ────────────────────────────────────────────────────────── */
interface CompareGroup {
  heading: string;
  note?: string;
  rows: { label: string; basic: boolean | string; nitro: boolean | string }[];
}
const COMPARE_GROUPS: CompareGroup[] = [
  {
    heading: "Nitro Rewards",
    note: "Terms & conditions apply.",
    rows: [{ label: "Xbox Game Pass (Starter Edition)", basic: false, nitro: true }],
  },
  {
    heading: "Show off your style",
    rows: [
      { label: "Nitro profile badge", basic: true, nitro: true },
      { label: "Custom per-server profiles", basic: false, nitro: true },
      { label: "Personalized entrance sounds", basic: false, nitro: true },
      { label: "Display Name Styles", basic: false, nitro: true },
    ],
  },
  {
    heading: "Make this place your space",
    rows: [
      { label: "Animated and custom emojis anywhere", basic: true, nitro: true },
      { label: "Custom stickers anywhere", basic: true, nitro: true },
      { label: "Custom app icons", basic: true, nitro: true },
      { label: "Custom Soundboard sounds anywhere", basic: false, nitro: true },
      { label: "20+ app color themes", basic: false, nitro: true },
    ],
  },
  {
    heading: "No limits, all fun",
    rows: [
      { label: "Larger File Uploads", basic: "50 MB", nitro: "500 MB" },
      { label: "Custom video backgrounds", basic: true, nitro: true },
      { label: "Super Reactions", basic: true, nitro: true },
      { label: "Keep Quest avatar decorations rewards longer", basic: false, nitro: true },
      { label: "HD streaming", basic: false, nitro: true },
      { label: "2 Boosts + 30% off extra Boosts", basic: false, nitro: true },
      { label: "3 Nitro friend passes", basic: false, nitro: true },
      { label: "Shop member pricing, and exclusive items", basic: false, nitro: true },
      { label: "Early Access", basic: false, nitro: true },
      { label: "1.2x Orbs on Quests", basic: false, nitro: true },
      { label: "Monthly Orbs drops", basic: false, nitro: true },
      { label: "Longer messages up to 4000 characters", basic: false, nitro: true },
      { label: "Join up to 200 servers", basic: false, nitro: true },
    ],
  },
];

const CompareSection = React.forwardRef<HTMLElement>(function CompareSection(_props, ref) {
  return (
    <section ref={ref} className={styles.section}>
      <h2 className={styles.displayHeading}>COMPARE OUR PLANS</h2>

      <div className={styles.compareTable}>
        <div className={styles.popularOutline} aria-hidden="true" />
        <div className={styles.compareHead}>
          <div className={styles.compareHeadTitle}>Pricing and Features</div>
          <div className={styles.compareHeadCol}>
            <NitroIcon width={18} height={18} />
            <span className={styles.compareHeadLabel}>Basic</span>
            <span className={styles.compareHeadPrice}>$2.99</span>
          </div>
          <div className={`${styles.compareHeadCol} ${styles.compareHeadColPopular}`}>
            <div className={styles.popularBadgeSmall}>POPULAR</div>
            <NitroIcon width={18} height={18} />
            <span className={styles.compareHeadLabel}>Nitro</span>
            <span className={styles.compareHeadPrice}>$9.99</span>
          </div>
        </div>

        {COMPARE_GROUPS.map((group) => (
          <div key={group.heading} className={styles.compareGroup}>
            <div className={styles.compareGroupHeader}>
              <h4 className={styles.compareGroupTitle}>{group.heading}</h4>
              {group.note && <span className={styles.compareGroupNote}>{group.note}</span>}
            </div>
            {group.rows.map((row) => (
              <div key={row.label} className={styles.compareRow}>
                <div className={styles.compareRowLabel}>{row.label}</div>
                <div className={styles.compareRowCell}>
                  <CellMark value={row.basic} />
                </div>
                <div className={`${styles.compareRowCell} ${styles.compareRowCellPopular}`}>
                  <CellMark value={row.nitro} />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
});

function CellMark({ value }: { value: boolean | string }) {
  if (typeof value === "string") return <span className={styles.cellText}>{value}</span>;
  return value ? (
    <CheckIcon className={styles.cellCheck} width={20} height={20} />
  ) : (
    <XmarkIcon className={styles.cellCross} width={18} height={18} />
  );
}

/* ── Closing CTA ──────────────────────────────────────────────────────────── */
function ClosingCtaSection({ ctaRef }: CtaSectionProps) {
  return (
    <section className={styles.closing}>
      <Image
        src="/images/friends/jumping-wumpus.png"
        alt=""
        width={200}
        height={200}
        className={styles.closingMascot}
        aria-hidden="true"
      />
      <h2 className={styles.closingHeading}>WHAT ARE YOU<br />WAITING FOR?</h2>
      <div className={styles.closingCta} ref={ctaRef}>
        <CtaPair />
      </div>
    </section>
  );
}
