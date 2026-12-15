/**
 * How to turn notifications back on once the browser has blocked them.
 *
 * A page cannot re-ask after "Block": `Notification.requestPermission()`
 * answers "denied" at once, without a prompt. So the only honest help is the
 * steps for THIS device, first, with the others under them for anyone the
 * sniffing got wrong. Pure, so a test can feed it any platform.
 */

import type { PlatformInfo } from "@/core/pwa/platform"

export type HelpPlatform = "android" | "iphone" | "desktop"

export type HelpSection = {
  platform: HelpPlatform
  title: string
  steps: string[]
  /** iPhone only: notifications need the installed app, which /install explains. */
  installLink?: boolean
}

const SECTIONS: Record<HelpPlatform, HelpSection> = {
  android: {
    platform: "android",
    title: "Android (Chrome)",
    steps: [
      "Tap the lock icon next to the address.",
      "Tap Permissions, then Notifications.",
      "Choose Allow, then come back and tap the bell.",
    ],
  },
  iphone: {
    platform: "iphone",
    title: "iPhone",
    steps: [
      "Notifications only work in the installed app (Add to Home Screen, iOS 16.4 or later).",
      "Open Goatza from your Home Screen.",
      "Go to Settings → Notifications → Goatza and turn on Allow Notifications.",
    ],
    installLink: true,
  },
  desktop: {
    platform: "desktop",
    title: "Computer",
    steps: [
      "Click the lock icon in the address bar.",
      "Find Notifications and choose Allow.",
      "Reload the page and click the bell.",
    ],
  },
}

/** The device this most likely is. iPad counts as iPhone: same rules. */
export function helpPlatformFor(platform: Pick<PlatformInfo, "os">): HelpPlatform {
  if (platform.os === "ios") return "iphone"
  if (platform.os === "android") return "android"
  return "desktop"
}

/**
 * Every section, this device's first. `standalone` (the installed app) drops
 * the iPhone's "install it first" step: they already have.
 */
export function helpSectionsFor(
  platform: Pick<PlatformInfo, "os">,
  standalone = false,
): HelpSection[] {
  const first = helpPlatformFor(platform)
  const order: HelpPlatform[] = [first, ...(["android", "iphone", "desktop"] as const).filter((p) => p !== first)]
  return order.map((key) => {
    const section = SECTIONS[key]
    if (key === "iphone" && standalone && first === "iphone") {
      return { ...section, steps: section.steps.slice(2), installLink: false }
    }
    return section
  })
}
