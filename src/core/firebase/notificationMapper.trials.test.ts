import { describe, expect, it, vi } from "vitest"

import { handleNotificationToast, queriesToRefresh } from "./notificationMapper"

describe("Trial alert pushes in the foreground", () => {
  it.each([
    ["trial_match", "View trial", "/recruitments/rec-1", "mdi:whistle"],
    ["trial_digest", "See trials", "/recruitments/recommended", "mdi:format-list-bulleted-square"],
  ])("%s: the server's copy, an action to the server's url", (type, label, url, icon) => {
    const show = vi.fn()
    const navigate = vi.fn()

    handleNotificationToast(
      { type, url, title: "New trial for you — U17 Open Trial", body: "Kochi FC · Striker · 12 km" },
      { show, dismiss: vi.fn(), dismissAll: vi.fn() },
      navigate
    )

    const toast = show.mock.calls[0][0]
    expect(toast.title).toBe("New trial for you — U17 Open Trial")
    expect(toast.message).toBe("Kochi FC · Striker · 12 km")
    expect(toast.action.label).toBe(label)
    expect(toast.icon).toBe(icon)

    toast.action.onClick()
    expect(navigate).toHaveBeenCalledWith(url)
  })

  it("trial_match with the club's logo shows the logo instead of the icon", () => {
    const show = vi.fn()
    handleNotificationToast(
      { type: "trial_match", url: "/recruitments/rec-1", title: "t", body: "b", actor_avatar: "https://m/k.webp", actor_initials: "KO" },
      { show, dismiss: vi.fn(), dismissAll: vi.fn() },
      vi.fn()
    )
    expect(show.mock.calls[0][0].avatarSrc).toBe("https://m/k.webp")
    expect(show.mock.calls[0][0].icon).toBeUndefined()
  })

  it("refreshes nothing extra", () => {
    expect(queriesToRefresh("trial_match")).toEqual([])
    expect(queriesToRefresh("trial_digest")).toEqual([])
  })
})
