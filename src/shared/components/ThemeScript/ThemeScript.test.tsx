// @vitest-environment jsdom

/**
 * The inline script that sets `data-theme` before first paint.
 *
 * It runs in <head> with no React and no module scope, so the test does what
 * the browser does: takes the text out of the rendered <script> and executes
 * it against a real (jsdom) document and localStorage. The promises it makes —
 * dark for a stored "dark", the OS's answer for a stored "system", light for
 * anything else, never "system" on <html>, never throws — are each a case
 * below.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render } from "@testing-library/react"

import { DARK_QUERY, THEME_STORAGE_KEY } from "@/store/theme.store"
import ThemeScript, { SCRIPT } from "./ThemeScript"

afterEach(cleanup)

function run() {
  const { container } = render(<ThemeScript />)
  const text = container.querySelector("script")?.textContent ?? ""
  expect(text).not.toBe("")
  // Executed exactly as a browser would: as script text, not as a module.
  new Function(text)()
  return document.documentElement.dataset.theme
}

beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
  vi.restoreAllMocks()
})

describe("ThemeScript", () => {
  it("lands on light when nothing is stored", () => {
    expect(run()).toBe("light")
  })

  it("lands on dark when the store wrote dark, whatever the version", () => {
    localStorage.setItem(
      THEME_STORAGE_KEY,
      JSON.stringify({ state: { theme: "dark" }, version: 7 })
    )

    expect(run()).toBe("dark")
  })

  it("lands on light for anything that is not dark or system", () => {
    for (const raw of [
      "{not json",
      JSON.stringify({ state: { theme: "blue" }, version: 0 }),
      JSON.stringify({ theme: "dark" }),
      JSON.stringify("dark"),
      "null",
    ]) {
      localStorage.setItem(THEME_STORAGE_KEY, raw)
      expect(run(), raw).toBe("light")
    }
  })

  it("survives a localStorage that throws (private mode), on light", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError")
    })

    expect(() => run()).not.toThrow()
    expect(document.documentElement.dataset.theme).toBe("light")
  })

  // STALE before: "never consults the OS colour scheme". It does now, but
  // only for a stored "system"; dark and light never ask.
  it("asks the OS only for a stored System", () => {
    const matchMedia = vi.fn(() => ({ matches: true }))
    vi.stubGlobal("matchMedia", matchMedia)

    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify({ state: { theme: "dark" }, version: 0 }))
    expect(run()).toBe("dark")
    cleanup()
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify({ state: { theme: "light" }, version: 0 }))
    expect(run()).toBe("light")
    cleanup()
    expect(matchMedia).not.toHaveBeenCalled()

    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify({ state: { theme: "system" }, version: 0 }))
    expect(run()).toBe("dark")
    expect(matchMedia).toHaveBeenCalledWith(DARK_QUERY)
    vi.unstubAllGlobals()
  })
})

/**
 * The SCRIPT string on its own, against a fake localStorage, matchMedia and
 * <html>: exactly the globals it may touch in <head>, and nothing else.
 */
describe("ThemeScript SCRIPT", () => {
  function runScript(raw: string | null, { dark = false, matchMedia = true } = {}) {
    const html = { dataset: {} as Record<string, string> }
    const fakeStorage = { getItem: vi.fn(() => raw) }
    const fakeWindow = matchMedia
      ? { matchMedia: vi.fn((query: string) => ({ matches: query === DARK_QUERY && dark })) }
      : {}
    new Function("localStorage", "window", "document", SCRIPT)(
      fakeStorage,
      fakeWindow,
      { documentElement: html }
    )
    expect(fakeStorage.getItem).toHaveBeenCalledWith(THEME_STORAGE_KEY)
    return html.dataset.theme
  }

  const saved = (theme: unknown) => JSON.stringify({ state: { theme }, version: 0 })

  it("stored dark → dark", () => {
    expect(runScript(saved("dark"))).toBe("dark")
  })

  it("stored system on a dark phone → dark", () => {
    expect(runScript(saved("system"), { dark: true })).toBe("dark")
  })

  it("stored system on a light phone → light", () => {
    expect(runScript(saved("system"), { dark: false })).toBe("light")
  })

  it("stored system with no matchMedia → light", () => {
    expect(runScript(saved("system"), { matchMedia: false })).toBe("light")
  })

  it("nothing stored → light", () => {
    expect(runScript(null)).toBe("light")
  })

  it("garbage → light, and never 'system'", () => {
    for (const raw of ["{not json", saved("blue"), saved(null), JSON.stringify("system"), "null"]) {
      expect(runScript(raw, { dark: true }), raw).toBe("light")
    }
  })

  it("is one statement", () => {
    expect(SCRIPT.startsWith("(function(){")).toBe(true)
    expect(SCRIPT.endsWith("})()")).toBe(true)
  })
})
