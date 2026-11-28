import { create } from "zustand"

import type { EntitlementFeature, Entitlements, PlanErrorPayload } from "../types"

/**
 * The upgrade sheet: what it is about, and since when.
 *
 * A STORE rather than component state because the things that raise it live in
 * different worlds, like legalConsent.store: the axios interceptor (a refusal on
 * any write, from anywhere) and the few screens that open it themselves (a locked
 * analytics range). One sheet, mounted once per signed-in shell, reads it.
 *
 * In memory only. Nothing about a refusal should survive a reload.
 */

/** Where the sheet came from. A server refusal also means the counts moved. */
export type UpgradeSheetSource = "server" | "client"

type UpgradeSheetState = {
  payload: PlanErrorPayload | null
  source: UpgradeSheetSource
  /** `Date.now()` of the last open; 0 until one. Survives close(). */
  openedAt: number
  /** The sentence of the last open. Survives close(), for the toast check. */
  sentence: string

  open: (payload: PlanErrorPayload, source?: UpgradeSheetSource) => void
  close: () => void
}

export const useUpgradeSheetStore = create<UpgradeSheetState>((set) => ({
  payload: null,
  source: "server",
  openedAt: 0,
  sentence: "",

  open: (payload, source = "server") =>
    set({ payload, source, openedAt: Date.now(), sentence: payload.message }),

  close: () => set({ payload: null }),
}))

/** How long after the sheet opens its own sentence is not repeated as a toast. */
export const TOAST_QUIET_MS = 3000

/**
 * Whether a toast would only say again what the sheet just said.
 *
 * Every write's own error handling still runs after the interceptor has opened
 * the sheet, and most of it toasts the server's sentence. ToastProvider asks
 * this, so none of those callers has to know about plans.
 */
export function repeatsUpgradeSheet(
  texts: Array<string | undefined>,
  now: number = Date.now()
): boolean {
  const { sentence, openedAt } = useUpgradeSheetStore.getState()
  if (!sentence || now - openedAt > TOAST_QUIET_MS) return false
  return texts.includes(sentence)
}

/** What a sheet opened by the client needs to know about the feature. */
export type UpgradeFeature = Pick<
  EntitlementFeature,
  "key" | "name" | "kind" | "limit" | "used" | "message" | "upgrade"
>

/** And about the account. */
export type UpgradeAccount = Pick<
  Entitlements,
  "account" | "plan" | "pricing_visible" | "subscriptions_open"
>

/**
 * Open the sheet for a feature the client already knows is out of reach, so
 * nobody has to be refused first to see it.
 */
export function openUpgradeForFeature(feature: UpgradeFeature, entitlements: UpgradeAccount): void {
  const isLimit = feature.kind === "limit"

  useUpgradeSheetStore.getState().open(
    {
      code: isLimit ? "plan_limit" : "plan_required",
      message: feature.message,
      feature: feature.key,
      feature_name: feature.name,
      audience: entitlements.account.type,
      limit: isLimit ? feature.limit : null,
      used: isLimit ? feature.used : null,
      plan: { key: entitlements.plan.key, name: entitlements.plan.name },
      upgrade: feature.upgrade,
      pricing_visible: entitlements.pricing_visible,
      subscriptions_open: entitlements.subscriptions_open,
    },
    "client"
  )
}

/**
 * {@link openUpgradeForFeature} by feature key, for a screen that knows a
 * person's feature is locked (the server said `locked`). Uses the feature as
 * the entitlements describe it when they have arrived; before that (they are
 * quiet on failure) the sheet still opens, with `fallbackMessage`, and the
 * server's own words take over once they are here. Names no number and no
 * price.
 */
export function openUpgradeForKey(
  key: string,
  entitlements: Entitlements | null | undefined,
  fallback: { name: string; message: string; account: UpgradeAccount["account"] }
): void {
  const feature = entitlements?.features.find((item) => item.key === key)
  if (feature && entitlements) {
    openUpgradeForFeature(feature, entitlements)
    return
  }
  openUpgradeForFeature(
    {
      key,
      name: fallback.name,
      kind: "switch",
      limit: null,
      used: null,
      message: fallback.message,
      upgrade: null,
    },
    entitlements ?? {
      account: fallback.account,
      plan: { key: "", name: "Free", tier: "free", is_default: true },
      pricing_visible: false,
      subscriptions_open: false,
    }
  )
}
