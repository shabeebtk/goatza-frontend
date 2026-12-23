// @vitest-environment jsdom

/**
 * The theme store: light unless this device has said otherwise, and the
 * phone's own setting only under "system".
 *
 * Each test loads the module fresh, because what matters is what happens on a
 * page load — `persist` reads localStorage the moment the store is created,
 * and that first read is the whole contract: empty storage is light, a stored
 * choice comes back, and garbage is light rather than a crash. A shared
 * singleton would hide all three behind whatever the previous test left in it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { DARK_QUERY, THEME_STORAGE_KEY } from "./theme.store"

async function loadModule() {
  vi.resetModules()
  return import("./theme.store")
}

async function loadStore() {
  return (await loadModule()).useThemeStore
}

const stored = () => {
  const raw = localStorage.getItem(THEME_STORAGE_KEY)
  return raw ? JSON.parse(raw) : null
}

const attr = () => document.documentElement.dataset.theme

/**
 * A phone whose colour scheme is `dark`, that can switch while the page is
 * open (`flip`). One MediaQueryList, like a browser hands back per query.
 */
function fakePhone(dark: boolean, { legacy = false } = {}) {
  const state = { dark }
  const listeners = new Set<(event: { matches: boolean }) => void>()
  const add = vi.fn((...args: unknown[]) => listeners.add(args[args.length - 1] as never))
  const remove = vi.fn((...args: unknown[]) => listeners.delete(args[args.length - 1] as never))
  const list = {
    media: DARK_QUERY,
    get matches() {
      return state.dark
    },
    onchange: null,
    dispatchEvent: vi.fn(),
    // Safari before 14 only has the old pair.
    ...(legacy ? {} : { addEventListener: add, removeEventListener: remove }),
    addListener: add,
    removeListener: remove,
  }
  const matchMedia = vi.fn(() => list)
  vi.stubGlobal("matchMedia", matchMedia)
  return {
    matchMedia,
    add,
    remove,
    listeners,
    flip(next: boolean) {
      state.dark = next
      for (const listener of [...listeners]) listener({ matches: next })
    },
  }
}

beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("theme.store", () => {
  it("defaults to light with empty storage, and says so on <html>", async () => {
    const store = await loadStore()

    expect(store.getState().theme).toBe("light")
    expect(store.getState().resolvedTheme).toBe("light")
    expect(attr()).toBe("light")
  })

  it("a dark phone still starts on light: the OS is only asked under System", async () => {
    // STALE before: this said "the OS is never consulted". It is now, but
    // only when the person picks System; the default stays light.
    const phone = fakePhone(true)
    const store = await loadStore()

    expect(store.getState().theme).toBe("light")
    expect(attr()).toBe("light")
    expect(phone.matchMedia).not.toHaveBeenCalled()
  })

  it("setTheme and toggleTheme change the value and the attribute", async () => {
    const store = await loadStore()

    store.getState().setTheme("dark")
    expect(store.getState().theme).toBe("dark")
    expect(attr()).toBe("dark")

    store.getState().toggleTheme()
    expect(store.getState().theme).toBe("light")
    expect(attr()).toBe("light")

    store.getState().toggleTheme()
    expect(store.getState().theme).toBe("dark")
    expect(attr()).toBe("dark")
  })

  it("round-trips through storage", async () => {
    const first = await loadStore()
    first.getState().setTheme("dark")

    // The shape the head script in app/layout.tsx parses — key and path are
    // its contract, so a change here has to be a change there too.
    expect(stored()).toMatchObject({ state: { theme: "dark" } })

    // Only the choice is persisted: never the actions, never the resolved value.
    expect(Object.keys(stored().state)).toEqual(["theme"])

    const second = await loadStore()
    expect(second.getState().theme).toBe("dark")
    expect(attr()).toBe("dark")
  })

  it("falls back to light when the stored value is not JSON", async () => {
    localStorage.setItem(THEME_STORAGE_KEY, "{not json")

    const store = await loadStore()

    expect(store.getState().theme).toBe("light")
    expect(attr()).toBe("light")
  })

  it("falls back to light when the stored theme is not a theme", async () => {
    localStorage.setItem(
      THEME_STORAGE_KEY,
      JSON.stringify({ state: { theme: "blue" }, version: 0 })
    )

    const store = await loadStore()

    expect(store.getState().theme).toBe("light")
    expect(attr()).toBe("light")
  })

  it("still reads a valid theme written under another version", async () => {
    // The head script ignores `version` entirely; the store has to agree with
    // it, or a dark user would get a dark first paint and a light app.
    localStorage.setItem(
      THEME_STORAGE_KEY,
      JSON.stringify({ state: { theme: "dark" }, version: 42 })
    )

    const store = await loadStore()

    expect(store.getState().theme).toBe("dark")
    expect(stored()).toMatchObject({ state: { theme: "dark" } })
  })

  it("setTheme never writes anything but a theme", async () => {
    const store = await loadStore()

    store.getState().setTheme("neon" as never)

    expect(store.getState().theme).toBe("light")
    expect(attr()).toBe("light")
  })

  // ── System ──────────────────────────────────────────────────

  it('"system" resolves through matchMedia, and is what is stored', async () => {
    const phone = fakePhone(true)
    const store = await loadStore()

    store.getState().setTheme("system")

    expect(phone.matchMedia).toHaveBeenCalledWith(DARK_QUERY)
    expect(store.getState().theme).toBe("system")
    expect(store.getState().resolvedTheme).toBe("dark")
    expect(attr()).toBe("dark")
    expect(stored()).toMatchObject({ state: { theme: "system" } })
  })

  it('"system" on a light phone is light', async () => {
    fakePhone(false)
    const store = await loadStore()

    store.getState().setTheme("system")

    expect(store.getState().resolvedTheme).toBe("light")
    expect(attr()).toBe("light")
  })

  it('data-theme is never "system", whatever the sequence', async () => {
    const phone = fakePhone(true)
    const store = await loadStore()
    const seen: (string | undefined)[] = []
    const observer = new MutationObserver(() => seen.push(attr()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] })

    for (const theme of ["system", "light", "system", "dark", "system"] as const) {
      store.getState().setTheme(theme)
      expect(attr()).not.toBe("system")
    }
    phone.flip(false)
    phone.flip(true)
    await Promise.resolve()
    observer.disconnect()

    expect(seen.length).toBeGreaterThan(0)
    for (const value of seen) expect(["light", "dark"]).toContain(value)
  })

  it("follows a change of the phone's setting while on System", async () => {
    const phone = fakePhone(false)
    const store = await loadStore()
    store.getState().setTheme("system")
    expect(attr()).toBe("light")
    expect(phone.listeners.size).toBe(1)

    phone.flip(true)
    expect(attr()).toBe("dark")
    expect(store.getState().resolvedTheme).toBe("dark")
    expect(store.getState().theme).toBe("system")

    phone.flip(false)
    expect(attr()).toBe("light")
    expect(store.getState().resolvedTheme).toBe("light")
  })

  it("choosing System twice attaches ONE listener", async () => {
    const phone = fakePhone(false)
    const store = await loadStore()

    store.getState().setTheme("system")
    store.getState().setTheme("system")

    expect(phone.add).toHaveBeenCalledTimes(1)
    expect(phone.listeners.size).toBe(1)
  })

  it("switching to Light removes the listener, and the phone no longer moves it", async () => {
    const phone = fakePhone(false)
    const store = await loadStore()
    store.getState().setTheme("system")

    store.getState().setTheme("light")
    expect(phone.remove).toHaveBeenCalledTimes(1)
    expect(phone.listeners.size).toBe(0)

    phone.flip(true)
    expect(attr()).toBe("light")
    expect(store.getState().resolvedTheme).toBe("light")
  })

  it("a stored System is resolved on load and followed from there", async () => {
    localStorage.setItem(
      THEME_STORAGE_KEY,
      JSON.stringify({ state: { theme: "system" }, version: 0 })
    )
    const phone = fakePhone(true)
    const store = await loadStore()

    expect(store.getState().theme).toBe("system")
    expect(store.getState().resolvedTheme).toBe("dark")
    expect(attr()).toBe("dark")

    phone.flip(false)
    expect(attr()).toBe("light")
  })

  it("System with no matchMedia (an old browser) is light, and nothing throws", async () => {
    vi.stubGlobal("matchMedia", undefined)
    const store = await loadStore()

    expect(() => store.getState().setTheme("system")).not.toThrow()
    expect(store.getState().theme).toBe("system")
    expect(attr()).toBe("light")
  })

  it("uses addListener where addEventListener is missing (Safari before 14)", async () => {
    const phone = fakePhone(false, { legacy: true })
    const store = await loadStore()

    store.getState().setTheme("system")
    phone.flip(true)
    expect(attr()).toBe("dark")

    store.getState().setTheme("dark")
    expect(phone.listeners.size).toBe(0)
  })

  it("toggleTheme from System flips what is on screen", async () => {
    fakePhone(true)
    const store = await loadStore()
    store.getState().setTheme("system")

    store.getState().toggleTheme()

    expect(store.getState().theme).toBe("light")
    expect(attr()).toBe("light")
  })

  it("resolveTheme is the one rule", async () => {
    const { resolveTheme } = await loadModule()

    expect(resolveTheme("light")).toBe("light")
    expect(resolveTheme("dark")).toBe("dark")
    fakePhone(true)
    expect(resolveTheme("system")).toBe("dark")
    fakePhone(false)
    expect(resolveTheme("system")).toBe("light")
  })
})
