import { describe, expect, it } from "vitest"

import { helpPlatformFor, helpSectionsFor } from "./notificationHelp"

/**
 * After "Block", a page cannot ask again: requestPermission() answers
 * "denied" without a prompt. The bell used to alert() a sentence; now it opens
 * steps for THIS device first, the others under them.
 */
describe("helpPlatformFor", () => {
  it("maps the OS to the three sets of steps", () => {
    expect(helpPlatformFor({ os: "ios" } as never)).toBe("iphone")
    expect(helpPlatformFor({ os: "android" } as never)).toBe("android")
    expect(helpPlatformFor({ os: "windows" } as never)).toBe("desktop")
    expect(helpPlatformFor({ os: "other" } as never)).toBe("desktop")
  })
})

describe("helpSectionsFor", () => {
  it("puts this device first and keeps the other two", () => {
    expect(helpSectionsFor({ os: "android" } as never).map((s) => s.platform)).toEqual([
      "android",
      "iphone",
      "desktop",
    ])
    expect(helpSectionsFor({ os: "ios" } as never).map((s) => s.platform)).toEqual([
      "iphone",
      "android",
      "desktop",
    ])
  })

  it("tells an iPhone in Safari to install first, with a link to how", () => {
    const [iphone] = helpSectionsFor({ os: "ios" } as never, false)

    expect(iphone.steps[0]).toMatch(/installed app/)
    expect(iphone.installLink).toBe(true)
  })

  it("drops the install steps inside the installed iPhone app", () => {
    const [iphone] = helpSectionsFor({ os: "ios" } as never, true)

    expect(iphone.installLink).toBe(false)
    expect(iphone.steps).toHaveLength(1)
    expect(iphone.steps[0]).toMatch(/Settings → Notifications → Goatza/)
  })

  it("every section has steps", () => {
    for (const section of helpSectionsFor({ os: "windows" } as never)) {
      expect(section.steps.length).toBeGreaterThan(0)
    }
  })
})
