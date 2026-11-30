/**
 * Impressions and taps on Promoted cards (POST /boosts/events).
 *
 * - An IMPRESSION is the card at least half on screen for a whole second, once
 *   per card mount. ONE IntersectionObserver watches every promoted card.
 * - A TAP is the card opened: a click on a link inside it, or on what opens the
 *   post viewer (`data-opens-viewer`). Follow, like and the ⋯ menu are not.
 *   Once per card mount.
 * - Events wait in memory and go in batches of up to 20 every 5 s, each as the
 *   actor the card was shown to (captured when it mounted), so switching
 *   account never sends one account's impressions as another's.
 * - On pagehide, or the page going hidden, the queue is flushed with a
 *   keepalive fetch that carries the auth header (sendBeacon can't).
 * - No retry; every failure is dropped silently; nothing on screen.
 */

import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react"

import { captureRequestActor, type RequestActor } from "@/core/api/axios"
import { useAuthStore } from "@/store/auth.store"

import { postBoostEventsApi } from "./services/boosts.api"
import type { BoostEvent, BoostSurface } from "./types"

export const IMPRESSION_RATIO = 0.5
export const IMPRESSION_MS = 1000
export const FLUSH_MS = 5000
export const BATCH_SIZE = 20

// ── The queue ─────────────────────────────────────────────────

type Bucket = { actor: RequestActor; events: BoostEvent[] }

const buckets = new Map<string, Bucket>()
let flushTimer: ReturnType<typeof setTimeout> | null = null
let exitListening = false

const actorKeyOf = (actor: RequestActor) =>
  actor.type === "organization" ? `o:${actor.id ?? ""}` : "u"

function takeAll(): Bucket[] {
  const all = [...buckets.values()]
  buckets.clear()
  if (flushTimer !== null) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  return all
}

function batches(events: BoostEvent[]): BoostEvent[][] {
  const out: BoostEvent[][] = []
  for (let i = 0; i < events.length; i += BATCH_SIZE) out.push(events.slice(i, i + BATCH_SIZE))
  return out
}

/** Queue one event; the next flush is at most FLUSH_MS away. */
export function queueBoostEvent(event: BoostEvent, actor: RequestActor): void {
  const key = actorKeyOf(actor)
  const bucket = buckets.get(key) ?? { actor, events: [] }
  bucket.events.push(event)
  buckets.set(key, bucket)
  installExitFlush()
  if (flushTimer === null) {
    flushTimer = setTimeout(() => {
      flushTimer = null
      void flushBoostEvents()
    }, FLUSH_MS)
  }
}

/** Send everything queued, in batches of 20. Never throws. */
export async function flushBoostEvents(): Promise<void> {
  for (const bucket of takeAll()) {
    for (const events of batches(bucket.events)) {
      try {
        await postBoostEventsApi(events, bucket.actor)
      } catch {
        // Dropped: a lost impression is not worth a retry or a word on screen.
      }
    }
  }
}

/**
 * The way out: a keepalive fetch per batch, with the auth and actor headers
 * (the request outlives the document). Nothing to send without a token.
 */
export function flushBoostEventsOnExit(): void {
  const all = takeAll()
  if (all.length === 0 || typeof fetch === "undefined") return
  const baseUrl = process.env.NEXT_PUBLIC_API_URL
  const { accessToken } = useAuthStore.getState()
  if (!baseUrl || !accessToken) return

  for (const bucket of all) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
      "X-Actor-Type": bucket.actor.type,
    }
    if (bucket.actor.type === "organization" && bucket.actor.id) {
      headers["X-Actor-Id"] = bucket.actor.id
    }
    for (const events of batches(bucket.events)) {
      try {
        void fetch(`${baseUrl}/boosts/events`, {
          method: "POST",
          headers,
          body: JSON.stringify({ events }),
          keepalive: true,
          credentials: "include",
        }).catch(() => {
          // A page on its way out has nowhere to say anything.
        })
      } catch {
        // Same.
      }
    }
  }
}

function onVisibilityChange() {
  if (document.visibilityState === "hidden") flushBoostEventsOnExit()
}

function installExitFlush() {
  if (exitListening || typeof window === "undefined") return
  exitListening = true
  window.addEventListener("pagehide", flushBoostEventsOnExit)
  document.addEventListener("visibilitychange", onVisibilityChange)
}

// ── The impression observer ───────────────────────────────────

type Watch = { onSeen: () => void; timer: ReturnType<typeof setTimeout> | null }

const watched = new Map<Element, Watch>()
let observer: IntersectionObserver | null = null

function unwatch(element: Element) {
  const watch = watched.get(element)
  if (watch?.timer != null) clearTimeout(watch.timer)
  watched.delete(element)
  observer?.unobserve(element)
}

function getObserver(): IntersectionObserver | null {
  if (observer || typeof IntersectionObserver === "undefined") return observer
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const watch = watched.get(entry.target)
        if (!watch) continue
        const visible = entry.isIntersecting && entry.intersectionRatio >= IMPRESSION_RATIO
        if (visible && watch.timer === null) {
          const target = entry.target
          watch.timer = setTimeout(() => {
            const still = watched.get(target)
            if (!still) return
            unwatch(target)
            still.onSeen()
          }, IMPRESSION_MS)
        } else if (!visible && watch.timer !== null) {
          clearTimeout(watch.timer)
          watch.timer = null
        }
      }
    },
    { threshold: [0, IMPRESSION_RATIO, 1] }
  )
  return observer
}

/** Call `onSeen` once `element` has been half visible for a second. */
export function watchImpression(element: Element, onSeen: () => void): () => void {
  const io = getObserver()
  if (!io) return () => {}
  watched.set(element, { onSeen, timer: null })
  io.observe(element)
  return () => unwatch(element)
}

// ── The hook a promoted card uses ─────────────────────────────

const OPENS = "a[href], [data-opens-viewer]"

/**
 * `attach` for the card's root element (the impression) and `onClickCapture`
 * for it (the tap). The actor is the one the card mounted under; the per-mount
 * flags are refs, read only in the callbacks.
 */
export function usePromotedBeacon(boostId: string, surface: BoostSurface) {
  const [actor] = useState<RequestActor>(captureRequestActor)
  const mountRef = useRef({
    seen: false,
    tapped: false,
    stop: null as (() => void) | null,
  })

  useEffect(() => {
    const mount = mountRef.current
    return () => mount.stop?.()
  }, [])

  const attach = useCallback(
    (element: HTMLElement | null) => {
      const mount = mountRef.current
      mount.stop?.()
      mount.stop = null
      if (!element || mount.seen) return
      mount.stop = watchImpression(element, () => {
        mount.seen = true
        mount.stop = null
        queueBoostEvent({ boost_id: boostId, surface, kind: "impression" }, actor)
      })
    },
    [boostId, surface, actor]
  )

  const onClickCapture = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const mount = mountRef.current
      if (mount.tapped) return
      const root = event.currentTarget
      const target = event.target
      // A click in a portal (the ⋯ sheet, the viewer) bubbles through React
      // to here but is not inside the card on the page.
      if (!(target instanceof Element) || !root.contains(target)) return
      const opener = target.closest(OPENS)
      if (!opener || !root.contains(opener)) return
      mount.tapped = true
      queueBoostEvent({ boost_id: boostId, surface, kind: "tap" }, actor)
    },
    [boostId, surface, actor]
  )

  return { attach, onClickCapture }
}

/** Tests only: forget everything queued and watched. */
export function __resetBeaconsForTests(): void {
  takeAll()
  for (const element of [...watched.keys()]) unwatch(element)
  observer?.disconnect()
  observer = null
  if (exitListening && typeof window !== "undefined") {
    window.removeEventListener("pagehide", flushBoostEventsOnExit)
    document.removeEventListener("visibilitychange", onVisibilityChange)
  }
  exitListening = false
}
