// @vitest-environment jsdom
/**
 * The bell once the browser has BLOCKED notifications.
 *
 * It used to show a red "Blocked" and alert() a sentence. Nothing is wrong
 * with the app, and a page cannot re-ask after Block — only the person can,
 * in the browser's settings. So it reads "Off", a "How to turn on" link sits
 * beside it, and both open a sheet with this device's steps. Never alert().
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/core/firebase/fcm", () => ({ initFCM: vi.fn() }))
vi.mock("@/core/api/axios", () => ({ default: { post: vi.fn() } }))
vi.mock("../NotificationHelpSheet/NotificationHelpSheet", () => ({
  default: ({ onClose }: { onClose: () => void }) => (
    <div role="dialog" aria-label="Turn on notifications">
      <button type="button" onClick={onClose}>
        Got it
      </button>
    </div>
  ),
}))

import NotificationBell from "./NotificationBell"

const setPermission = (permission: NotificationPermission) => {
  Object.defineProperty(window, "Notification", {
    configurable: true,
    value: { permission },
  })
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {} })
}

beforeEach(() => {
  setPermission("denied")
  vi.spyOn(window, "alert").mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe("NotificationBell when the browser blocked notifications", () => {
  it("reads Off, not Blocked, with a How to turn on link", () => {
    render(<NotificationBell showLabel />)

    expect(screen.getByText("Off")).toBeTruthy()
    expect(screen.queryByText(/blocked/i)).toBeNull()
    expect(screen.getByRole("button", { name: "How to turn on" })).toBeTruthy()
  })

  it("the link opens the steps sheet, and Got it closes it", () => {
    render(<NotificationBell showLabel />)

    fireEvent.click(screen.getByRole("button", { name: "How to turn on" }))
    expect(screen.getByRole("dialog", { name: "Turn on notifications" })).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "Got it" }))
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("tapping the bell itself opens the sheet too, and never alert()s", () => {
    render(<NotificationBell />)

    fireEvent.click(screen.getAllByRole("button")[0])

    expect(screen.getByRole("dialog")).toBeTruthy()
    expect(window.alert).not.toHaveBeenCalled()
  })

  it("an icon-only bell shows no link (the sheet still opens from the bell)", () => {
    render(<NotificationBell />)

    expect(screen.queryByRole("button", { name: "How to turn on" })).toBeNull()
  })
})

describe("NotificationBell when notifications are simply off", () => {
  it("shows no help link", () => {
    setPermission("default")
    render(<NotificationBell showLabel />)

    expect(screen.getByText("Off")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "How to turn on" })).toBeNull()
  })
})
