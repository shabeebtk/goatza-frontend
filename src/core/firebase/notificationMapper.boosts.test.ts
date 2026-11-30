import { describe, expect, it, vi } from "vitest"

import { handleNotificationToast, queriesToRefresh } from "./notificationMapper"

describe("Boost pushes in the foreground", () => {
  it.each([
    ["promoted_trial", "View trial", "/recruitments/rec-1", "mdi:bullhorn-outline"],
    ["boost_ended", "See results", "/settings/boosts/b1", "mdi:chart-bar"],
    ["boost_stopped", "See results", "/organization/admin/o/boosts/b1", "mdi:pause-circle-outline"],
  ])("%s: its own action to the server's url", (type, label, url, icon) => {
    const show = vi.fn()
    const navigate = vi.fn()
    handleNotificationToast(
      { type, url, title: "Title", body: "Body" },
      { show, dismiss: vi.fn(), dismissAll: vi.fn() },
      navigate
    )
    const toast = show.mock.calls[0][0]
    expect(toast.icon).toBe(icon)
    expect(toast.action.label).toBe(label)
    toast.action.onClick()
    expect(navigate).toHaveBeenCalledWith(url)
  })

  it("an ended or stopped boost refreshes the boosts and the wallet", () => {
    expect(queriesToRefresh("boost_ended")).toEqual([["boosts"], ["billing"]])
    expect(queriesToRefresh("boost_stopped")).toEqual([["boosts"], ["billing"]])
    expect(queriesToRefresh("promoted_trial")).toEqual([])
  })
})
