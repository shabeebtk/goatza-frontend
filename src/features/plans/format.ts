import type { PlanAudience, PlanInterval, PlanPrice, PublicPlan } from "./types"

/** The pricing page for one audience, from anywhere in the app. */
export function pricingHref(audience: PlanAudience): string {
  return `/pricing?for=${audience === "organization" ? "club" : "player"}`
}

/** `?for=` as an audience; null for anything else. */
export function audienceFromParam(value: string | null | undefined): PlanAudience | null {
  if (value === "club") return "organization"
  if (value === "player") return "person"
  return null
}

const WHOLE = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 })
const WITH_PAISE = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Paise → rupees with the Indian grouping: 799900 → "₹7,999". */
export function formatRupees(paise: number): string {
  const rupees = paise / 100
  return `₹${Number.isInteger(rupees) ? WHOLE.format(rupees) : WITH_PAISE.format(rupees)}`
}

type Priced = Pick<PublicPlan, "prices"> | null | undefined

export function priceOf(plan: Priced, interval: PlanInterval): PlanPrice | undefined {
  return plan?.prices.find((price) => price.interval === interval)
}

/**
 * What paying by the year saves against twelve months, in whole percent rounded
 * DOWN: the page never promises more than it gives. Null when there is nothing
 * to compare, or nothing saved.
 */
export function yearlySaving(plan: Priced): number | null {
  const month = priceOf(plan, "month")
  const year = priceOf(plan, "year")
  if (!month || !year || month.amount <= 0) return null

  const percent = Math.floor((1 - year.amount / (month.amount * 12)) * 100)
  return percent > 0 ? percent : null
}

/** A year's price as a month's, to the nearest rupee: 79900 → "₹67". */
export function perMonthOfYear(yearPaise: number): string {
  return formatRupees(Math.round(yearPaise / 12 / 100) * 100)
}

/**
 * "2 trials", "1 branch". The API sends the unit in the plural only, and the
 * catalog's units are plain English plurals.
 */
export function countWithUnit(count: number, unit: string): string {
  if (!unit) return String(count)
  if (count !== 1) return `${count} ${unit}`
  const singular = /(?:ch|sh|x|ss)es$/.test(unit) ? unit.slice(0, -2) : unit.replace(/s$/, "")
  return `1 ${singular}`
}
