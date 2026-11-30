/**
 * Boosts' pure pieces: the words, the numbers, the routes and the refusal
 * sentences. No React and no requests, so all of it is tested on its own.
 */

import { isAxiosError } from "axios"

import { billingErrorCode, billingErrorSentence, billingHref } from "@/features/plans/billing"
import type { BillingAccount } from "@/features/plans/types"

import type {
  Boost,
  BoostDays,
  BoostStatus,
  BoostTargetType,
  BoostWho,
} from "./types"

export const BOOST_DAYS: BoostDays[] = [3, 7, 14]
export const DEFAULT_DAYS: BoostDays = 7
export const DEFAULT_RADIUS_KM = 50

export const PROMOTED_LABEL = "Promoted"
export const RANKING_LINE = "Boosts are labelled Promoted. They never change where anything ranks."
export const ALREADY_BOOSTED_MESSAGE = "This is already boosted."
export const EMPTY_BOOSTS_LINE =
  "No boosts yet. Boost a trial, a post, your page or your profile to reach more of the right people."

export const TYPE_WORDS: Record<BoostTargetType, string> = {
  trial: "Trial",
  post: "Post",
  page: "Page",
  profile: "Profile",
}

// ── Who sees it ───────────────────────────────────────────────

export type WhoChoice = { value: BoostWho; label: string }

/** The "who" chips a type offers; null where it is a fixed line. */
export const WHO_CHOICES: Record<BoostTargetType, WhoChoice[] | null> = {
  trial: null,
  post: [
    { value: "everyone", label: "Everyone" },
    { value: "players", label: "Players" },
    { value: "coaches_scouts", label: "Coaches & scouts" },
    { value: "clubs", label: "Clubs" },
  ],
  page: [
    { value: "everyone", label: "Everyone" },
    { value: "players", label: "Players & parents" },
  ],
  profile: null,
}

/** What a type with no who chips says instead. */
export const FIXED_WHO_LINE: Partial<Record<BoostTargetType, string>> = {
  trial: "Players this trial suits",
  profile: "Clubs, coaches and scouts",
}

export const WHO_DEFAULT: Record<BoostTargetType, BoostWho> = {
  trial: "players",
  post: "everyone",
  page: "everyone",
  profile: "clubs_coaches_scouts",
}

const WHO_WORDS: Record<BoostWho, string> = {
  everyone: "Everyone",
  players: "Players",
  coaches_scouts: "Coaches & scouts",
  clubs: "Clubs",
  clubs_coaches_scouts: "Clubs, coaches and scouts",
}

export function whoWords(type: BoostTargetType, who: BoostWho | null | undefined): string {
  if (type === "trial") return FIXED_WHO_LINE.trial as string
  if (type === "page" && who === "players") return "Players & parents"
  return WHO_WORDS[who ?? WHO_DEFAULT[type]] ?? WHO_WORDS[WHO_DEFAULT[type]]
}

export function radiusLabel(km: number): string {
  return `Within ${km} km`
}

export function sportSwitchLabel(sport: string): string {
  return `Only ${sport} people`
}

/** "About 340 people · near Kochi" (the place left out when unknown). */
export function estimateLine(people: number, centerLabel: string | null | undefined): string {
  const count = `About ${formatCount(people)} ${people === 1 ? "person" : "people"}`
  return centerLabel ? `${count} · near ${centerLabel}` : count
}

/**
 * The Boost sheet's amber note when the estimate is eligible but counts no
 * one. The audience is counted now and can grow, so Boost stays on.
 */
export const NO_MATCH_LINE = "No one matches this yet. A wider distance may reach more people."
export const NO_MATCH_TRIAL_LINE =
  "No players this trial suits are within this distance yet. Try a wider distance."

export function noMatchLine(type: BoostTargetType): string {
  return type === "trial" ? NO_MATCH_TRIAL_LINE : NO_MATCH_LINE
}

/** The results page's audience line: "About 1 person when it started". */
export function audienceAtStartLine(people: number): string {
  return `About ${formatCount(people)} ${people === 1 ? "person" : "people"} when it started`
}

export function daysLabel(days: number): string {
  return `${days} days`
}

export function formatCount(count: number): string {
  return new Intl.NumberFormat("en-IN").format(count)
}

// ── Status ────────────────────────────────────────────────────

export const STATUS_META: Record<BoostStatus, { label: string; icon: string }> = {
  active: { label: "Active", icon: "mdi:rocket-launch-outline" },
  ended: { label: "Ended", icon: "mdi:flag-checkered" },
  stopped: { label: "Stopped", icon: "mdi:pause-circle-outline" },
  cancelled: { label: "Cancelled", icon: "mdi:close-circle-outline" },
}

export function daysLeftLabel(daysLeft: number): string {
  if (daysLeft <= 0) return "Ends today"
  return `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`
}

export function boostedLabel(boost: Pick<Boost, "days_left">): string {
  return `Boosted · ${daysLeftLabel(boost.days_left)}`
}

export function reachLine(stats: Pick<Boost["stats"], "reach" | "taps">): string {
  const people = `${formatCount(stats.reach)} ${stats.reach === 1 ? "person" : "people"}`
  const taps = `${formatCount(stats.taps)} ${stats.taps === 1 ? "tap" : "taps"}`
  return `${people} · ${taps}`
}

export function stopReasonSentence(boost: Pick<Boost, "status" | "stop_reason">): string {
  if (boost.status !== "stopped") return ""
  if (boost.stop_reason === "admin") return "Goatza stopped this boost."
  return "What you boosted isn't available any more, so this boost stopped."
}

/** "1 credit", "171 credits". */
export function creditsLabel(credits: number): string {
  return `${formatCount(credits)} ${credits === 1 ? "credit" : "credits"}`
}

export function creditsBackLine(credits: number): string {
  return `${creditsLabel(credits)} back`
}

export function creditsBackToast(credits: number): string {
  const verb = credits === 1 ? "is" : "are"
  return `${formatCount(credits)} ${credits === 1 ? "credit" : "credits"} ${verb} back in your wallet`
}

// ── The refund rule (the server's) ────────────────────────────

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The REFUND's days: floor((ends_at − now) / 1 day), at most `days`, never
 * below 0. Only the stop dialog's preview reads it. What is SHOWN ("3 days
 * left") is the server's `days_left`, which counts the day you are in.
 */
export function wholeDaysLeft(
  boost: Pick<Boost, "ends_at" | "days">,
  now: number = Date.now()
): number {
  const ends = new Date(boost.ends_at).getTime()
  if (Number.isNaN(ends) || ends <= now) return 0
  return Math.max(0, Math.min(boost.days, Math.floor((ends - now) / DAY_MS)))
}

/** What stopping now gives back: floor(credits × whole days left / days). */
export function refundPreview(
  boost: Pick<Boost, "ends_at" | "days" | "credits">,
  now: number = Date.now()
): number {
  if (boost.days <= 0) return 0
  return Math.floor((boost.credits * wholeDaysLeft(boost, now)) / boost.days)
}

export function stopConfirmMessage(preview: number): string {
  return `Stop this boost? About ${formatCount(preview)} ${
    preview === 1 ? "credit comes" : "credits come"
  } back for the unused days.`
}

// ── Routes ────────────────────────────────────────────────────

/** The boosts list: /settings/boosts, or the club's under its dashboard. */
export function boostsHref(account: BillingAccount): string {
  return account.kind === "organization"
    ? `/organization/admin/${account.orgId}/boosts`
    : "/settings/boosts"
}

export function boostResultsHref(account: BillingAccount, boostId: string): string {
  return `${boostsHref(account)}/${boostId}`
}

/** The wallet, where "Get credits" goes. */
export function walletHref(account: BillingAccount): string {
  return `${billingHref(account)}/credits`
}

// ── Refusals ──────────────────────────────────────────────────

export type BoostErrorCode =
  | "boosts_closed"
  | "forbidden"
  | "not_eligible"
  | "already_boosted"
  | "no_location"
  | "invalid"
  | "invalid_days"
  | "not_found"
  | "not_active"
  | "not_enough_credits"
  | "throttled"

export function boostErrorCode(error: unknown): BoostErrorCode | null {
  return billingErrorCode(error) as BoostErrorCode | null
}

/** The server's numbers on a not_enough_credits refusal. */
export function shortfallOf(error: unknown): { balance: number; needed: number } | null {
  if (!isAxiosError(error) || boostErrorCode(error) !== "not_enough_credits") return null
  const data = (error.response?.data as { data?: { balance?: unknown; needed?: unknown } })?.data
  const balance = Number(data?.balance)
  const needed = Number(data?.needed)
  if (!Number.isFinite(balance) || !Number.isFinite(needed)) return null
  return { balance, needed }
}

/** The sentence for a refused boost request: the server's, except ours for
 * already_boosted and the network. */
export function boostErrorSentence(error: unknown): string {
  if (boostErrorCode(error) === "already_boosted") return ALREADY_BOOSTED_MESSAGE
  return billingErrorSentence(error)
}

export function shortLine(price: number, balance: number): string {
  const more = Math.max(0, price - balance)
  return `You need ${formatCount(more)} more.`
}
