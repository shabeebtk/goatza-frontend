import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

/**
 * The colour theme, chosen by the user: Light, Dark, or System.
 *
 * LIGHT BY DEFAULT, AND THE OS IS ONLY FOLLOWED WHEN THE PERSON PICKS SYSTEM.
 * The app once followed `prefers-color-scheme` for everyone, which meant a
 * phone set to dark got a dark Goatza whether or not the person wanted one. A
 * new user still starts light, nobody is moved off what they chose, and the
 * phone's setting is an input only under "system", where a phone that switches
 * to dark at sunset switches Goatza too (`followSystem`, one `change` listener
 * on the media query, attached while "system" is the choice and removed when
 * it is not).
 *
 * `data-theme` ALWAYS GETS THE RESOLVED VALUE, "light" or "dark", never
 * "system": every stylesheet keys off those two (globals.css defines the dark
 * tokens under `:root[data-theme="dark"]`), and this store is the only thing
 * that writes it after boot. `resolveTheme` is the one rule; `resolvedTheme` in
 * the store is what is on screen, for readers like ThemeColorMeta.
 *
 * DEVICE-LOCAL, on purpose. It persists to localStorage and nowhere else — no
 * profile field, no API call — so it is a fact about this browser, not about
 * the account. The Settings row says as much.
 *
 * TWO READERS OF THE SAME KEY. The inline script in app/layout.tsx
 * (ThemeScript) reads `THEME_STORAGE_KEY` before first paint and sets
 * `data-theme` itself, so a dark-theme user never sees a light flash while
 * React boots. It parses the exact shape `persist` writes (`{ state: { theme },
 * version }`) and resolves it by the same rule: "dark" → dark, "system" →
 * `DARK_QUERY` → dark or light, anything else → light. So the key, the shape,
 * the keywords and the query are part of that script's contract — change one,
 * change both.
 *
 * Reading `theme` or `resolvedTheme` from a component is hydration-safe as-is:
 * zustand serves the store's INITIAL state (light) for the server render and
 * for the hydration pass, and only then the persisted value, so server markup
 * and the first client render always agree. See ThemeColorMeta and the
 * Settings row.
 */

export type Theme = "light" | "dark" | "system"

/** What a theme comes to on screen: the two values `data-theme` may hold. */
export type ResolvedTheme = "light" | "dark"

export const THEME_STORAGE_KEY = "goatza:theme"

/** The OS question asked under "system" (and by ThemeScript, verbatim). */
export const DARK_QUERY = "(prefers-color-scheme: dark)"

const DEFAULT_THEME: Theme = "light"

export const isTheme = (value: unknown): value is Theme =>
  value === "light" || value === "dark" || value === "system"

/** What a persisted blob of unknown provenance is worth: a theme, or light. */
const themeFromStorage = (persisted: unknown): Theme => {
  const stored = (persisted as { theme?: unknown } | undefined)?.theme
  return isTheme(stored) ? stored : DEFAULT_THEME
}

/**
 * The one rule. "system" asks the OS; with no window (the server) or no
 * matchMedia (an old browser, a test) the answer is light, like the default.
 */
export const resolveTheme = (theme: Theme): ResolvedTheme => {
  if (theme === "dark") return "dark"
  if (theme !== "system") return "light"
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "light"
  try {
    return window.matchMedia(DARK_QUERY).matches ? "dark" : "light"
  } catch {
    return "light"
  }
}

/**
 * The one place the attribute is written: the RESOLVED value, so
 * `dataset.theme` ↔ `data-theme` is only ever "light" or "dark", which is what
 * every `[data-theme="dark"]` rule matches on. Returns what it wrote.
 */
export const applyTheme = (theme: Theme): ResolvedTheme => {
  const resolved = resolveTheme(theme)
  if (typeof document !== "undefined") document.documentElement.dataset.theme = resolved
  return resolved
}

type ThemeState = {
  /** The choice, as stored. */
  theme: Theme
  /** What is on screen: `theme` with "system" answered. Never persisted. */
  resolvedTheme: ResolvedTheme
  setTheme: (theme: Theme) => void
  toggleTheme: () => void
}

// ── Following the OS while the choice is "system" ─────────────

let systemQuery: MediaQueryList | null = null

function onSystemChange() {
  const state = useThemeStore.getState()
  if (state.theme !== "system") return
  const resolved = applyTheme("system")
  if (resolved !== state.resolvedTheme) useThemeStore.setState({ resolvedTheme: resolved })
}

/**
 * One `change` listener on `DARK_QUERY` while `on`, none otherwise. Called on
 * every choice and on rehydrate, so it is idempotent both ways. Safari before
 * 14 only has the old `addListener` / `removeListener`.
 */
function followSystem(on: boolean) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return
  if (on) {
    if (systemQuery) return
    try {
      systemQuery = window.matchMedia(DARK_QUERY)
    } catch {
      return
    }
    if (typeof systemQuery.addEventListener === "function") {
      systemQuery.addEventListener("change", onSystemChange)
    } else {
      systemQuery.addListener?.(onSystemChange)
    }
    return
  }
  if (!systemQuery) return
  if (typeof systemQuery.removeEventListener === "function") {
    systemQuery.removeEventListener("change", onSystemChange)
  } else {
    systemQuery.removeListener?.(onSystemChange)
  }
  systemQuery = null
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      theme: DEFAULT_THEME,
      resolvedTheme: "light",

      setTheme: (theme) => {
        // Anything that is not a theme is treated as "no preference", never
        // written to the DOM and never persisted.
        const next = isTheme(theme) ? theme : DEFAULT_THEME
        const resolved = applyTheme(next)
        set({ theme: next, resolvedTheme: resolved })
        followSystem(next === "system")
      },

      // Flips what is ON SCREEN: from System on a dark phone, that is light.
      toggleTheme: () => {
        get().setTheme(get().resolvedTheme === "dark" ? "light" : "dark")
      },
    }),
    {
      name: THEME_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),

      // Only the choice. The resolved value is the OS's answer of the moment,
      // the actions must not land in storage, and the next field added here
      // should have to opt in.
      partialize: (state) => ({ theme: state.theme }),

      // Storage is user-writable and survives releases, so whatever comes back
      // is validated rather than trusted: a missing key, a hand-edited value,
      // or a shape from a future version all land on the default. Empty
      // storage lands there too, which is what "light by default" means.
      // The resolved value is worked out here, not in onRehydrateStorage: a
      // synchronous storage hydrates while `create()` is still running, before
      // `useThemeStore` exists to be set.
      merge: (persisted, current) => {
        const theme = themeFromStorage(persisted)
        return { ...current, theme, resolvedTheme: resolveTheme(theme) }
      },

      // Same validation for a value written under any other `version`. The
      // head script does not look at the version at all, and without this the
      // store would refuse the value (and log) where the script accepted it —
      // the two readers of the key must agree.
      migrate: (persisted) => ({ theme: themeFromStorage(persisted) }),

      // The head script has normally set the attribute already; this
      // re-applies what the store actually accepted, so the DOM and the store
      // can never disagree — and a test, which has no head script, gets the
      // attribute from here. Unreadable storage lands on light, matching the
      // server markup. A rehydrated "system" starts following the OS here.
      onRehydrateStorage: () => (state) => {
        const theme = state?.theme ?? DEFAULT_THEME
        applyTheme(theme)
        followSystem(theme === "system")
      },
    }
  )
)

/** What is on screen ("light" | "dark"), for readers that only need that. */
export const useResolvedTheme = () => useThemeStore((s) => s.resolvedTheme)
