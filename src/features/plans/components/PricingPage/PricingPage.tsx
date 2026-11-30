"use client"

/**
 * /pricing: what Pro has that Free doesn't, for players and for clubs.
 *
 * Every plan, number and price comes from the server (the founder's switchboard).
 * Only the words around them are written here, and the two promises on this page
 * are the product's own rules: what is always free, and that paying never changes
 * where anyone appears.
 *
 * "Go Pro" opens Razorpay's checkout (useCheckout) once subscriptions_open; until
 * then it says so, and while pricing_visible is off the page is the hero and the
 * free list.
 */

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Icon } from "@iconify/react"

import { LEGAL_SHORT_LABELS, legalHref } from "@/features/legal/constants"
import { COMPANY_PAGES } from "@/shared/constants/companyPages"
import { ORG_PERMISSIONS, useOrgPermission } from "@/shared/permissions/orgPermissions"
import { authUrlWithNext } from "@/shared/services/authRedirect"
import { useAuthStore } from "@/store/auth.store"

import { PERSON_ACCOUNT, billingHref, orgAccount } from "../../billing"
import { OPENING_PAYMENT_LABEL, useCheckout } from "../../checkout/useCheckout"
import { formatRupees, perMonthOfYear, priceOf, pricingHref, yearlySaving } from "../../format"
import { useEntitlements } from "../../hooks/usePlans"
import type {
  BillingAccount,
  PlanAudience,
  PlanInterval,
  PublicPlan,
  PublicPlanFeature,
  PublicPlans,
} from "../../types"
import ProBadge from "../ProBadge/ProBadge"
import styles from "./PricingPage.module.css"

const TAGLINES: Record<PlanAudience, string> = {
  person: "More room to show what you can do.",
  organization: "More trials, more squads, more room to grow.",
}

const AUDIENCES: Array<{ value: PlanAudience; label: string }> = [
  { value: "person", label: "Players" },
  { value: "organization", label: "Clubs & academies" },
]

const ALWAYS_FREE = [
  "Apply to any trial",
  "Get enquiries from parents and players",
  "Your profile, posts, career and messages",
  "Join clubs and squads",
]

/**
 * The footer: Terms and Privacy, then the pages a payment provider checks for
 * beside them. On both versions of the page, so the policies are one tap away
 * before the plans are shown too.
 */
const FOOTER_LINKS: Array<{ href: string; label: string }> = [
  { href: legalHref("terms"), label: LEGAL_SHORT_LABELS.terms },
  { href: legalHref("privacy"), label: LEGAL_SHORT_LABELS.privacy },
  COMPANY_PAGES.refund,
  COMPANY_PAGES.shipping,
  COMPANY_PAGES.contact,
  COMPANY_PAGES.about,
]

const FAQ = [
  {
    question: "Can I cancel anytime?",
    answer:
      "Yes. You keep Pro until the end of the period you paid for, and you're not charged again.",
  },
  {
    question: "What happens if I go back to Free?",
    answer:
      "Nothing is deleted. You keep everything you made; you just can't add more than the Free limits.",
  },
  {
    question: "Do you give refunds?",
    answer:
      "Payments aren't refundable. Cancel anytime and Pro stays on until the end of the period you paid for.",
  },
]

export default function PricingPage({
  plans,
  initialAudience,
}: {
  /** null when the server had no usable answer: shown as not open yet. */
  plans: PublicPlans | null
  /** From ?for=, when it named one. */
  initialAudience: PlanAudience | null
}) {
  const router = useRouter()
  const [chosen, setChosen] = useState<PlanAudience | null>(initialAudience)
  // Yearly first, as the approved design has it; Monthly is one tap away.
  const [chosenInterval, setChosenInterval] = useState<PlanInterval>("year")

  // Not until the session is known: the server rendered this signed out.
  const actingAsOrg = useAuthStore((s) => s.isAuthenticated && s.actorType === "organization")
  const audience = chosen ?? (actingAsOrg ? "organization" : "person")

  const chooseAudience = (next: PlanAudience) => {
    setChosen(next)
    router.replace(pricingHref(next), { scroll: false })
  }

  const offered = plans?.pricing_visible ? plans.plans[audience] : []
  const pro = offered.find((plan) => plan.tier === "pro")
  const free = offered.find((plan) => plan.tier === "free")

  if (!plans?.pricing_visible) {
    return (
      <div className={styles.page}>
        <Hero audience={audience} />
        <p className={styles.soon}>Pro plans are coming soon.</p>
        <AlwaysFree />
        <FooterLinks />
      </div>
    )
  }

  const month = priceOf(pro, "month")
  const year = priceOf(pro, "year")
  const bothIntervals = Boolean(month && year)
  const interval: PlanInterval = bothIntervals ? chosenInterval : year ? "year" : "month"
  const saving = yearlySaving(pro)

  return (
    <div className={styles.page}>
      <Hero audience={audience} />

      <div className={styles.controls}>
        <Toggle
          label="Who the plan is for"
          options={AUDIENCES}
          value={audience}
          onChange={chooseAudience}
        />
        {bothIntervals && (
          <Toggle
            label="How often you pay"
            options={[
              { value: "month", label: "Monthly" },
              { value: "year", label: saving ? `Yearly · save ${saving}%` : "Yearly" },
            ]}
            value={interval}
            onChange={setChosenInterval}
          />
        )}
      </div>

      {pro ? (
        <>
          <div className={styles.cards}>
            {free && <FreeCard plan={free} />}
            <ProCard
              plan={pro}
              audience={audience}
              interval={interval}
              subscriptionsOpen={plans.subscriptions_open}
            />
          </div>
          <Comparison free={free} pro={pro} />
        </>
      ) : (
        <p className={styles.soon}>Pro plans are coming soon.</p>
      )}

      <AlwaysFree />

      <p className={styles.trust}>
        Paying never changes where you rank in search or in a club&rsquo;s applicant list. Boosted
        items are always labelled Promoted. Prices include all taxes.
      </p>

      <section className={styles.section} aria-labelledby="pricing-faq">
        <h2 id="pricing-faq" className={styles.sectionTitle}>
          Questions
        </h2>
        {FAQ.map(({ question, answer }) => (
          <details key={question} className={styles.faq}>
            <summary className={styles.faqQuestion}>
              <span>{question}</span>
              <Icon
                icon="mdi:chevron-down"
                width={20}
                height={20}
                className={styles.faqChevron}
                aria-hidden="true"
              />
            </summary>
            <p className={styles.faqAnswer}>{answer}</p>
          </details>
        ))}
      </section>

      <FooterLinks />
    </div>
  )
}

/* ── Pieces ─────────────────────────────────────────────────── */

function FooterLinks() {
  return (
    <nav className={styles.legal} aria-label="Policies and contact">
      {FOOTER_LINKS.map(({ href, label }) => (
        <Link key={href} href={href} className={styles.legalLink}>
          {label}
        </Link>
      ))}
    </nav>
  )
}

function Hero({ audience }: { audience: PlanAudience }) {
  return (
    <header className={styles.hero}>
      <h1 className={styles.heroTitle}>Go Pro</h1>
      <p className={styles.heroTagline}>{TAGLINES[audience]}</p>
    </header>
  )
}

function Toggle<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: Array<{ value: T; label: string }>
  value: T
  onChange: (next: T) => void
}) {
  return (
    <div className={styles.toggle} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          className={`${styles.toggleBtn} ${option.value === value ? styles.toggleBtnOn : ""}`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** Desktop only: on a phone the table's Free column says the same. */
function FreeCard({ plan }: { plan: PublicPlan }) {
  return (
    <section className={`${styles.card} ${styles.cardFree}`} aria-label={plan.name}>
      <h2 className={styles.cardName}>{plan.name}</h2>
      <p className={styles.cardTagline}>{plan.tagline || "What everyone starts with."}</p>
      <p className={styles.price}>
        <span className={styles.priceAmount}>{formatRupees(0)}</span>
      </p>
    </section>
  )
}

function ProCard({
  plan,
  audience,
  interval,
  subscriptionsOpen,
}: {
  plan: PublicPlan
  audience: PlanAudience
  interval: PlanInterval
  subscriptionsOpen: boolean
}) {
  const price = priceOf(plan, interval)

  return (
    <section className={`${styles.card} ${styles.cardPro}`} aria-label={plan.name}>
      <div className={styles.cardHead}>
        <h2 className={styles.cardName}>{plan.name}</h2>
        <ProBadge size="lg" />
      </div>
      {plan.tagline && <p className={styles.cardTagline}>{plan.tagline}</p>}

      {price && (
        <p className={styles.price}>
          <span className={styles.priceAmount}>{formatRupees(price.amount)}</span>
          <span className={styles.priceUnit}>/{price.interval}</span>
        </p>
      )}
      {price?.interval === "year" && (
        <p className={styles.priceNote}>
          {perMonthOfYear(price.amount)} a month, billed once a year
        </p>
      )}

      <PlanCta
        plan={plan}
        audience={audience}
        interval={price?.interval ?? interval}
        subscriptionsOpen={subscriptionsOpen}
      />
    </section>
  )
}

/**
 * The Pro card's action, in this order:
 *
 * 1. a club member without billing.manage → who can change it;
 * 2. already on this plan → "You're on …" and the way to Billing;
 * 3. payments not open → "Coming soon";
 * 4. signed out → "Go Pro" to sign in, coming back here;
 * 5. signed in as the other kind of account → which account buys it;
 * 6. otherwise → "Go Pro" opens checkout for the chosen interval.
 */
function PlanCta({
  plan,
  audience,
  interval,
  subscriptionsOpen,
}: {
  plan: PublicPlan
  audience: PlanAudience
  interval: PlanInterval
  subscriptionsOpen: boolean
}) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const actorType = useAuthStore((s) => s.actorType)
  const actorId = useAuthStore((s) => s.actorId)
  const actingAsOrg = isAuthenticated && actorType === "organization"
  const canManageBilling = useOrgPermission(ORG_PERMISSIONS.BILLING_MANAGE)
  const { data: entitlements } = useEntitlements()

  const account = useMemo<BillingAccount>(
    () => (actingAsOrg && actorId ? orgAccount(actorId) : PERSON_ACCOUNT),
    [actingAsOrg, actorId]
  )
  const checkout = useCheckout(account)

  if (audience === "organization" && actingAsOrg && !canManageBilling) {
    return <p className={styles.ctaNote}>Only an owner can change the plan.</p>
  }

  const onThisPlan =
    isAuthenticated &&
    entitlements?.account.type === audience &&
    entitlements.plan.key === plan.key
  if (onThisPlan) {
    return (
      <>
        <p className={styles.ctaOn}>You&rsquo;re on {plan.name}</p>
        <Link href={billingHref(account)} className={styles.ctaSecondary}>
          Go to Billing
        </Link>
      </>
    )
  }

  if (!subscriptionsOpen) {
    return (
      <>
        <button type="button" className={styles.cta} disabled>
          Coming soon
        </button>
        <p className={styles.ctaNote}>Payments open soon.</p>
      </>
    )
  }

  if (!isAuthenticated) {
    return (
      <Link href={authUrlWithNext(pricingHref(audience))} className={styles.cta}>
        Go Pro
      </Link>
    )
  }

  if ((audience === "organization") !== actingAsOrg) {
    return (
      <p className={styles.ctaNote}>
        {audience === "organization"
          ? `Switch to your club's account to buy ${plan.name}.`
          : `Switch to your personal account to buy ${plan.name}.`}
      </p>
    )
  }

  return (
    <button
      type="button"
      className={styles.cta}
      disabled={checkout.busy}
      aria-busy={checkout.busy}
      onClick={() => void checkout.start(plan.key, interval)}
    >
      {checkout.busy ? OPENING_PAYMENT_LABEL : "Go Pro"}
    </button>
  )
}

function Mark({ included }: { included: boolean }) {
  return (
    <span
      role="img"
      aria-label={included ? "Included" : "Not included"}
      className={included ? styles.markYes : styles.markNo}
    >
      {included ? <Icon icon="mdi:check-bold" width={18} height={18} aria-hidden="true" /> : "—"}
    </span>
  )
}

/** One cell: the founder's own text first, then the tick, the dash or the number. */
function Cell({ feature }: { feature: PublicPlanFeature | undefined }) {
  if (!feature) return <Mark included={false} />
  if (feature.display) return <>{feature.display}</>
  if (feature.kind === "switch") return <Mark included={feature.enabled} />
  if (feature.limit === null) return <>No limit</>
  if (feature.limit === 0) return <Mark included={false} />
  return <>{feature.limit.toLocaleString("en-IN")}</>
}

function Comparison({ free, pro }: { free: PublicPlan | undefined; pro: PublicPlan }) {
  const freeName = free?.name ?? "Free"
  const inFree = new Map(free?.features.map((feature) => [feature.key, feature]))

  return (
    <section className={styles.section} aria-labelledby="pricing-compare">
      <h2 id="pricing-compare" className={styles.sectionTitle}>
        What you get
      </h2>
      {/* Focusable so the keyboard can scroll it where it doesn't fit. */}
      <div
        className={styles.tableBox}
        role="region"
        aria-label={`${freeName} and ${pro.name} compared`}
        tabIndex={0}
      >
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Feature</span>
              </th>
              <th scope="col">{freeName}</th>
              <th scope="col" className={styles.colPro}>
                {pro.name}
              </th>
            </tr>
          </thead>
          <tbody>
            {pro.features.map((feature) => (
              <tr key={feature.key}>
                <th scope="row">
                  {feature.name}
                  {!feature.available && <span className={styles.soonTag}>Soon</span>}
                </th>
                <td>
                  <Cell feature={inFree.get(feature.key)} />
                </td>
                <td className={styles.colPro}>
                  <Cell feature={feature} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function AlwaysFree() {
  return (
    <section className={`${styles.section} ${styles.free}`} aria-labelledby="pricing-free">
      <h2 id="pricing-free" className={styles.sectionTitle}>
        Always free, for everyone
      </h2>
      <ul className={styles.freeList}>
        {ALWAYS_FREE.map((item) => (
          <li key={item} className={styles.freeItem}>
            <Icon
              icon="mdi:check-circle"
              width={20}
              height={20}
              className={styles.freeIcon}
              aria-hidden="true"
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
