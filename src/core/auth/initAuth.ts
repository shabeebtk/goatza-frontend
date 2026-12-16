import { getUserApi } from "@/features/auth/services/auth.api"
import { useAuthStore } from "@/store/auth.store"
import { syncGuardianFromServer } from "@/features/guardian/store/guardian.store"
import { getFreshAccessToken, SessionExpiredError } from "@/core/auth/refreshManager"
import { isRateLimited, retryAfterMs } from "@/core/api/rateLimit"

const RETRY_DELAYS_MS = [1_000, 3_000]
/** A wait longer than this says "Reconnecting…" instead of leaving the screen blank. */
const RECONNECTING_AFTER_MS = 2_000

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

let recoveryArmed = false
let running: Promise<void> | null = null

/**
 * The session bootstrap. One at a time: a 429 can hold it for a minute, and
 * coming back to the tab meanwhile (armRecovery) must not start a second one
 * that spends the same allowance.
 */
export const initAuth = (): Promise<void> => {
  running ??= bootstrap().finally(() => {
    running = null
  })
  return running
}

async function bootstrap(): Promise<void> {
  const { setLoading, setReconnecting, setSession, clearAuth } = useAuthStore.getState()
  let failures = 0
  setLoading(true)

  try {
    for (;;) {
      try {
        const token = await getFreshAccessToken()
        const user = await getUserApi()
        setSession({ token, user })

        /*
          THE GUARDIAN LOCK, re-established from the server on every boot.

          The guardian store is per-tab sessionStorage, so without this a locked
          child could open a second tab — or just reload after it expired — and
          arrive with the gate holding nothing. /user/details is exempt from the
          server's own gate precisely so this call still works while the account is
          locked; the block it returns is the authority, and it also clears the
          flow the moment a parent approves.
        */
        syncGuardianFromServer(user?.guardian)
        return
      } catch (err) {
        if (err instanceof SessionExpiredError) {
          clearAuth("expired") // definitive — show login
          return
        }

        /*
          RATE LIMITED IS NOT LOGGED OUT. Many people share one address (a
          mobile carrier, a ground's Wi-Fi), so a 429 here says nothing about
          this session, and it lasts up to a minute: the retries below would
          run out first and AuthGuard would send a signed-in person to the
          login page. Wait as long as the server asks, with isLoading still
          true, and ask again for as long as it takes. It does not use up the
          retries below, and it never clears the session.
        */
        if (isRateLimited(err)) {
          const wait = retryAfterMs(err)
          if (wait > RECONNECTING_AFTER_MS) setReconnecting(true)
          await sleep(wait)
          // They signed in on /auth while we waited: nothing left to restore.
          if (useAuthStore.getState().isAuthenticated) return
          continue
        }

        // Retryable (offline PWA cold start, flaky network, 5xx)
        if (failures < RETRY_DELAYS_MS.length) {
          await sleep(RETRY_DELAYS_MS[failures])
          failures += 1
          // The screen is let go after the first wait and the retries carry on
          // behind it: offline, a login page beats a minute of nothing, and
          // /auth goes back by itself once one of them gets through.
          setLoading(false)
          continue
        }

        // Give up for now WITHOUT killing the server-side session (cookie stays).
        // AuthGuard will show /auth; armRecovery() re-runs bootstrap on
        // reconnect/refocus, and the /auth page (Change 6) auto-redirects to
        // /home once it succeeds — self-healing.
        armRecovery()
        return
      }
    }
  } finally {
    setLoading(false)
    setReconnecting(false)
  }
}

function armRecovery() {
  if (recoveryArmed || typeof window === "undefined") return
  recoveryArmed = true
  const retry = () => {
    if (useAuthStore.getState().isAuthenticated) return
    initAuth()
  }
  window.addEventListener("online", retry)
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") retry()
  })
}
