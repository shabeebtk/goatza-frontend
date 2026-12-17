"use client"

import { useEffect } from "react"

/**
 * "Open the account switcher", from anywhere on the page.
 *
 * The switcher's open state belongs to the nav that draws it: the desktop
 * dropdown is AppNav's / OrgNav's, and on a phone it is the account list
 * inside MobileNavSheet. Something in a page (the "+N" circle in the
 * notifications' other-accounts row) has no way to reach that state, and
 * lifting it into a store would move four pieces of local state for one
 * button. So this is a plain signal: the page asks, and whichever nav is
 * mounted answers with the surface it owns at the current width.
 *
 * Fire-and-forget on purpose. Nothing is stored, so a request made while no
 * nav is listening does nothing, and a page cannot leave the switcher "wanting
 * to open" for the next page.
 */

const listeners = new Set<() => void>()

/** Ask the mounted nav to open its account switcher. */
export function openAccountSwitcher(): void {
  listeners.forEach((listener) => listener())
}

/**
 * For the navs: run `onRequest` when a page asks for the switcher. Pass a
 * stable callback (useCallback), or it re-subscribes on every render.
 */
export function useAccountSwitcherRequest(onRequest: () => void): void {
  useEffect(() => {
    listeners.add(onRequest)
    return () => {
      listeners.delete(onRequest)
    }
  }, [onRequest])
}

/**
 * The width the navs already split at (their resize handlers): at and above
 * it the switcher is the avatar's dropdown, below it the dock's sheet.
 */
export const isDesktopNavWidth = () => window.innerWidth >= 768
