// @vitest-environment jsdom
/** A squad photo that fails to load is the sport-icon placeholder, as no photo is. */

import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import SquadPhoto from "./SquadPhoto"

vi.mock("@iconify/react", () => ({
  Icon: ({ icon }: { icon: string }) => <svg data-icon={icon} />,
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const sport = { id: "s1", name: "Football", icon_name: "mdi:soccer" } as never

describe("SquadPhoto", () => {
  it("no photo draws the pitch artwork with the sport icon on it", () => {
    const { container } = render(<SquadPhoto photoUrl="" sport={sport} seed="sq-1" showAddHint={false} />)
    const art = container.querySelector("[data-default-art='cover']")!
    expect(art).toBeTruthy()
    // The icon is laid on the art, not inside its hidden layer.
    expect(art.querySelector("svg[data-icon='mdi:soccer']")).toBeTruthy()
  })

  it("a photo draws no artwork", () => {
    const { container } = render(
      <SquadPhoto photoUrl="https://cdn.test/squads/u17.webp" sport={sport} seed="sq-1" showAddHint={false} />
    )
    expect(container.querySelector("img")).toBeTruthy()
    expect(container.querySelector("[data-default-art]")).toBeNull()
  })

  it("the same squad draws the same artwork on every render", () => {
    const a = render(<SquadPhoto photoUrl="" sport={sport} seed="sq-1" showAddHint={false} />).container.innerHTML
    cleanup()
    const b = render(<SquadPhoto photoUrl="" sport={sport} seed="sq-1" showAddHint={false} />).container.innerHTML
    expect(a).toBe(b)
  })

  it("a photo that fails to load renders exactly as no photo", () => {
    const none = render(<SquadPhoto photoUrl="" sport={sport} showAddHint={false} />).container.innerHTML
    cleanup()

    const { container } = render(
      <SquadPhoto photoUrl="https://cdn.test/squads/gone.webp" sport={sport} showAddHint={false} />
    )
    expect(container.querySelector("img")).toBeTruthy()
    fireEvent.error(container.querySelector("img")!)

    expect(container.querySelector("img")).toBeNull()
    expect(container.querySelector("svg[data-icon='mdi:soccer']")).toBeTruthy()
    expect(container.innerHTML).toBe(none)
  })

  it("keeps the manager's Add a squad photo hint on a failed photo", () => {
    const { container, getByText } = render(
      <SquadPhoto photoUrl="https://cdn.test/squads/gone.webp" sport={sport} showAddHint />
    )
    fireEvent.error(container.querySelector("img")!)
    expect(getByText("Add a squad photo")).toBeTruthy()
  })

  it("one that failed before hydration falls back on mount", () => {
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true)
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(0)

    const { container } = render(
      <SquadPhoto photoUrl="https://cdn.test/squads/gone.webp" sport={sport} showAddHint={false} />
    )
    expect(container.querySelector("img")).toBeNull()
  })
})
