// @vitest-environment jsdom
/** Settings → Notifications: trial alerts for a player as themselves, enquiry emails for a handler, or both. */

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"
import NotificationSettingsPage from "./NotificationSettingsPage"

const mocks = vi.hoisted(() => ({ profile: null as unknown }))

vi.mock("@/shared/components/ui", () => ({ BackHeader: ({ title }: { title: string }) => <h1>{title}</h1> }))
vi.mock("@/features/profile/hooks/useProfileQueries", () => ({ useMyProfile: () => ({ data: mocks.profile }) }))
vi.mock("@/features/recruitments/components/TrialAlertSettingsCard/TrialAlertSettingsCard", () => ({
  default: () => <section>Trial alerts card</section>,
}))
vi.mock("@/features/training/components/TrainingReminderCard/TrainingReminderCard", () => ({
  default: () => <section>Training reminders card</section>,
}))
vi.mock("@/features/enquiries/components/EnquiryEmailSettingsPage/EnquiryEmailSettingsPage", () => ({
  EnquiryEmailSettings: () => <section>Enquiry emails section</section>,
}))

const ENQUIRIES = { id: "org-1", name: "Tigers", my_permissions: ["enquiries.manage"] }

beforeEach(() => {
  mocks.profile = { role: "player" }
  useAuthStore.setState({
    user: { id: "user-1", role: "player" } as never,
    actorType: "user",
    actorId: null,
    organizations: [],
  })
})

afterEach(cleanup)

describe("NotificationSettingsPage", () => {
  it("a player sees their trial alerts, then their training reminders", () => {
    const { container } = render(<NotificationSettingsPage />)
    expect(screen.getByText("Trial alerts card")).toBeTruthy()
    const text = container.textContent ?? ""
    expect(text.indexOf("Trial alerts card")).toBeLessThan(text.indexOf("Training reminders card"))
    expect(screen.queryByText("Enquiry emails section")).toBeNull()
  })

  it("an enquiry handler sees the enquiry emails", () => {
    mocks.profile = { role: "coach" }
    useAuthStore.setState({ user: { id: "user-1", role: "coach" } as never, organizations: [ENQUIRIES] as never })
    render(<NotificationSettingsPage />)
    expect(screen.queryByText("Trial alerts card")).toBeNull()
    expect(screen.queryByText("Training reminders card")).toBeNull()
    expect(screen.getByText("Enquiry emails section")).toBeTruthy()
  })

  it("a player who handles enquiries sees both, trial alerts first", () => {
    useAuthStore.setState({ organizations: [ENQUIRIES] as never })
    const { container } = render(<NotificationSettingsPage />)
    const text = container.textContent ?? ""
    expect(text.indexOf("Trial alerts card")).toBeLessThan(text.indexOf("Enquiry emails section"))
  })

  it("no trial alerts while acting as an org", () => {
    useAuthStore.setState({ actorType: "organization", actorId: "org-1" })
    render(<NotificationSettingsPage />)
    expect(screen.queryByText("Trial alerts card")).toBeNull()
    expect(screen.queryByText("Training reminders card")).toBeNull()
    expect(
      screen.getByText("Switch to your personal account to change your trial alerts and training reminders.")
    ).toBeTruthy()
  })
})
