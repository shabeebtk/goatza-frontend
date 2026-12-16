import { create } from "zustand"
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware"
import type { UserRole } from "@/shared/constants/roles"

/**
 * The one place onboarding state lives (per the feature contract). Holds the
 * working step, the branch chosen at step 1, and per-step draft values — nothing
 * about *whether* the modal shows (that's the gate's job, driven by auth flags +
 * the sessionStorage dismiss flag).
 *
 * PROGRESS SURVIVES A RELOAD. Answers were always kept on the server, but a
 * reload restarted the modal at step 1 and the player tapped Continue through
 * every step again. So the step, branch and role are persisted in
 * localStorage under ONBOARDING_PROGRESS_KEY, stamped with the user id — a
 * different account on the same device starts fresh — and cleared on finish
 * and on dismiss. Drafts stay in memory: the server already has the answers.
 */

// Session flag that keeps a "Skip for now" from re-opening onboarding within the
// same browser tab session. Cleared naturally when the tab/session ends.
export const ONBOARDING_DISMISSED_KEY = "goatza_onboarding_dismissed"

export type OnboardingStepId =
  | "role"
  | "identity"
  | "sports"
  | "details"
  | "preview"
  | "success"

export type OnboardingBranch = "player" | "other"

// The player branch is the full flow; every other role does identity then
// finishes. The ROLE step is only there for an account whose role is not yet
// confirmed (`is_role_confirmed === false`: Google sign-in). Email sign-up
// asks the role on the form and the backend confirms it, so asking again was
// the same question twice.
const PLAYER_STEPS: OnboardingStepId[] = [
  "identity",
  "sports",
  "details",
  "preview",
  "success",
]
const OTHER_STEPS: OnboardingStepId[] = ["identity", "success"]

const branchForRole = (role: UserRole | null): OnboardingBranch =>
  role === "player" ? "player" : "other"

export const flowForBranch = (
  branch: OnboardingBranch,
  includeRole = true,
): OnboardingStepId[] => {
  const steps = branch === "player" ? PLAYER_STEPS : OTHER_STEPS
  return includeRole ? ["role", ...steps] : steps
}

export const ONBOARDING_PROGRESS_KEY = "goatza:onboarding:progress"

/** What is kept across a reload. One account's, never anybody else's. */
export type SavedOnboardingProgress = {
  userId: string
  stepIndex: number
  branch: OnboardingBranch
  role: UserRole | null
  includeRole: boolean
}

/**
 * localStorage, every access in try/catch: Safari's private mode and a full
 * quota both throw, and losing the saved step is fine where a crash is not.
 * Null on the server, where there is no storage at all.
 */
const safeLocalStorage: StateStorage = {
  getItem: (name) => {
    try {
      return typeof window === "undefined" ? null : window.localStorage.getItem(name)
    } catch {
      return null
    }
  },
  setItem: (name, value) => {
    // "No progress" is never WRITTEN. Any set() persists, so a store that has
    // not read its saved progress yet (or failed to) would otherwise wipe it
    // with the first unrelated change. Ending the flow removes the key instead
    // (clearSavedProgress), which nothing does by accident.
    if (!holdsProgress(value)) return
    try {
      if (typeof window !== "undefined") window.localStorage.setItem(name, value)
    } catch {
      // Nothing to do: progress just won't survive a reload.
    }
  },
  removeItem: (name) => {
    try {
      if (typeof window !== "undefined") window.localStorage.removeItem(name)
    } catch {
      // As above.
    }
  },
}

const BRANCHES: OnboardingBranch[] = ["player", "other"]

/**
 * A stored blob, checked field by field: anything malformed is no progress.
 *
 * ABOVE THE STORE, with BRANCHES, and it has to stay there: `persist` reads
 * localStorage while `create()` is still running. They used to sit at the
 * bottom of the file, so that read hit BRANCHES before it existed, zustand
 * swallowed the ReferenceError, and every reload started at step 1.
 */
function readSaved(value: unknown): SavedOnboardingProgress | null {
  if (!value || typeof value !== "object") return null
  const v = value as Record<string, unknown>
  if (typeof v.userId !== "string" || !v.userId) return null
  if (typeof v.stepIndex !== "number" || !Number.isInteger(v.stepIndex) || v.stepIndex < 0) return null
  if (!BRANCHES.includes(v.branch as OnboardingBranch)) return null
  if (typeof v.includeRole !== "boolean") return null
  return {
    userId: v.userId,
    stepIndex: v.stepIndex,
    branch: v.branch as OnboardingBranch,
    role: typeof v.role === "string" ? (v.role as UserRole) : null,
    includeRole: v.includeRole,
  }
}

/** The progress inside a persisted `{state: {saved}}` string, checked. */
function parseProgress(raw: string | null): SavedOnboardingProgress | null {
  if (!raw) return null
  try {
    return readSaved((JSON.parse(raw) as { state?: { saved?: unknown } } | null)?.state?.saved)
  } catch {
    return null
  }
}

function holdsProgress(raw: string): boolean {
  return parseProgress(raw) !== null
}

/** Straight from localStorage, for when this copy of the store has none. */
function readStoredProgress(): SavedOnboardingProgress | null {
  const raw = safeLocalStorage.getItem(ONBOARDING_PROGRESS_KEY)
  return typeof raw === "string" ? parseProgress(raw) : null
}

/** The flow ended (finished, or "Skip for now"): nothing left to resume. */
function clearSavedProgress() {
  safeLocalStorage.removeItem(ONBOARDING_PROGRESS_KEY)
}

/**
 * Where a saved step lands in the flow the user has NOW. By step id first:
 * the role step may have been answered since (its flow is one longer), and
 * "identity" is still "identity". Else the index, clamped to the flow.
 */
export const resumeIndex = (
  saved: SavedOnboardingProgress,
  flow: OnboardingStepId[],
): number => {
  const savedFlow = flowForBranch(saved.branch, saved.includeRole)
  const savedStep = savedFlow[Math.max(0, Math.min(saved.stepIndex, savedFlow.length - 1))]
  const byId = flow.indexOf(savedStep)
  if (byId >= 0) return byId
  return Math.max(0, Math.min(saved.stepIndex, flow.length - 1))
}

type StepDrafts = Record<string, unknown>

export type StartOptions = {
  /** The account's id: progress is saved for, and resumed by, this user only. */
  userId?: string | null
  /** `user.is_role_confirmed`. True skips the role step. */
  roleConfirmed?: boolean
}

type OnboardingState = {
  active: boolean
  stepIndex: number
  role: UserRole | null
  branch: OnboardingBranch
  /** False when the role is already confirmed: the flow starts at identity. */
  includeRole: boolean
  userId: string | null
  /** The persisted progress (the only persisted field). */
  saved: SavedOnboardingProgress | null
  drafts: Partial<Record<OnboardingStepId, StepDrafts>>
  dismissed: boolean
  // True while a nested editor (e.g. the photo cropper) is open over a step, so the
  // modal's Escape handler defers to it instead of opening the close-warning.
  nestedOpen: boolean

  // Derived helpers
  steps: () => OnboardingStepId[]
  currentStep: () => OnboardingStepId

  // Flow control
  start: (initialRole: UserRole | null, options?: StartOptions) => void
  setRole: (role: UserRole) => void
  next: () => void
  back: () => void
  goTo: (index: number) => void
  setDraft: (step: OnboardingStepId, values: StepDrafts) => void

  setNestedOpen: (open: boolean) => void

  // Lifecycle: `active` (not the auth flag) drives whether the modal is mounted,
  // so the Success screen keeps showing even after is_onboarding_completed flips.
  finish: () => void

  // Dismissal (mirrors the sessionStorage flag so reads stay reactive)
  hydrateDismissed: () => void
  dismiss: () => void

  // Full reset for a genuine auth transition (login / signup-verify / google /
  // logout): clears drafts + lifecycle AND the sessionStorage skip flag, so the
  // next login re-evaluates onboarding. NOT called on page-refresh bootstrap, so a
  // "Skip for now" still survives a refresh within the same session. The saved
  // progress is left alone: it is stamped with its user id, so the next
  // account cannot pick it up, and the same one resumes where it was.
  resetSession: () => void

  reset: () => void
}

type Progress = Pick<OnboardingState, "stepIndex" | "branch" | "role" | "includeRole" | "userId">

/** The saved progress for a state, or null when there is no user to save it for. */
const snapshot = (state: Progress): SavedOnboardingProgress | null =>
  state.userId
    ? {
        userId: state.userId,
        stepIndex: state.stepIndex,
        branch: state.branch,
        role: state.role,
        includeRole: state.includeRole,
      }
    : null

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set, get) => ({
      active: false,
      stepIndex: 0,
      role: null,
      branch: "other",
      includeRole: true,
      userId: null,
      saved: null,
      drafts: {},
      dismissed: false,
      nestedOpen: false,

      steps: () => flowForBranch(get().branch, get().includeRole),
      currentStep: () => {
        const { stepIndex } = get()
        const steps = flowForBranch(get().branch, get().includeRole)
        return steps[Math.min(stepIndex, steps.length - 1)]
      },

      start: (initialRole, options = {}) => {
        const userId = options.userId ?? null
        const includeRole = !options.roleConfirmed
        const saved = get().saved ?? readStoredProgress()
        const mine = saved && userId && saved.userId === userId ? saved : null

        // A confirmed role is the SERVER's answer and picks the branch; an
        // unconfirmed one may have been picked on the role step before the
        // reload, which only the saved progress knows.
        const role = includeRole ? (mine?.role ?? initialRole) : initialRole
        const branch = branchForRole(role)
        const flow = flowForBranch(branch, includeRole)
        const stepIndex = mine ? resumeIndex(mine, flow) : 0

        const progress = { stepIndex, branch, role, includeRole, userId }
        set({ active: true, drafts: {}, ...progress, saved: snapshot(progress) })
      },

      // Changing the role at step 1 can flip the branch (player ↔ other), which
      // resizes the flow. We stay on step 1 (index 0) so that's always safe.
      setRole: (role) =>
        set((state) => {
          const progress = { ...state, role, branch: branchForRole(role) }
          return { role, branch: progress.branch, saved: snapshot(progress) }
        }),

      next: () =>
        set((state) => {
          const steps = flowForBranch(state.branch, state.includeRole)
          const stepIndex = Math.min(state.stepIndex + 1, steps.length - 1)
          return { stepIndex, saved: snapshot({ ...state, stepIndex }) }
        }),

      back: () =>
        set((state) => {
          const stepIndex = Math.max(state.stepIndex - 1, 0)
          return { stepIndex, saved: snapshot({ ...state, stepIndex }) }
        }),

      goTo: (index) =>
        set((state) => {
          const steps = flowForBranch(state.branch, state.includeRole)
          const stepIndex = Math.max(0, Math.min(index, steps.length - 1))
          return { stepIndex, saved: snapshot({ ...state, stepIndex }) }
        }),

      setDraft: (step, values) =>
        set((state) => ({
          drafts: {
            ...state.drafts,
            [step]: { ...(state.drafts[step] ?? {}), ...values },
          },
        })),

      setNestedOpen: (open) => set({ nestedOpen: open }),

      // Explicit end of the flow (Success "Go to your feed"). Tears the modal down
      // without touching the sessionStorage dismiss flag. Done: nothing to resume.
      finish: () => {
        clearSavedProgress()
        set({ active: false, nestedOpen: false, saved: null })
      },

      hydrateDismissed: () => {
        if (typeof window === "undefined") return
        let flag: string | null = null
        try {
          flag = window.sessionStorage.getItem(ONBOARDING_DISMISSED_KEY)
        } catch {
          flag = null
        }
        set({ dismissed: flag === "1" })
      },

      // "Skip for now" forgets the saved step too: a later open starts at the
      // top rather than mid-flow on a screen the player walked away from.
      dismiss: () => {
        try {
          if (typeof window !== "undefined") {
            window.sessionStorage.setItem(ONBOARDING_DISMISSED_KEY, "1")
          }
        } catch {
          // The skip still holds for this page; it just won't survive a reload.
        }
        clearSavedProgress()
        set({ active: false, dismissed: true, saved: null })
      },

      resetSession: () => {
        try {
          if (typeof window !== "undefined") {
            window.sessionStorage.removeItem(ONBOARDING_DISMISSED_KEY)
          }
        } catch {
          // Nothing stored to clear.
        }
        set({
          active: false,
          dismissed: false,
          nestedOpen: false,
          stepIndex: 0,
          role: null,
          branch: "other",
          includeRole: true,
          userId: null,
          drafts: {},
        })
      },

      reset: () =>
        set({
          active: false,
          stepIndex: 0,
          role: null,
          branch: "other",
          includeRole: true,
          userId: null,
          drafts: {},
        }),
    }),
    {
      name: ONBOARDING_PROGRESS_KEY,
      version: 1,
      storage: createJSONStorage(() => safeLocalStorage),
      // ONLY the saved progress. Everything else is this page's state.
      partialize: (state) => ({ saved: state.saved }),
      merge: (persisted, current) => ({
        ...current,
        saved: readSaved((persisted as { saved?: unknown } | undefined)?.saved),
      }),
    },
  ),
)
