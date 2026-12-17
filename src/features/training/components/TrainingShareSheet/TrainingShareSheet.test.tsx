// @vitest-environment jsdom
/**
 * The share sheet: a locked Pro design opens the upgrade sheet and fetches
 * nothing; the preview waits 400 ms after the last change and collapses a run
 * of changes into one image; every object URL is revoked (the old one when a
 * new one arrives, the rest on close); Share appears only where the browser
 * can hand over a file, a cancelled share says nothing; Save image downloads;
 * a failed preview offers a retry and holds the buttons.
 */

import type { ReactNode } from "react"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import TrainingShareSheet, { PREVIEW_DEBOUNCE_MS, detectFileShare } from "./TrainingShareSheet"

const mocks = vi.hoisted(() => ({
    fetchBlob: vi.fn(),
    upgrade: vi.fn(),
    toast: vi.fn(),
    catalog: undefined as unknown,
}))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/features/plans/components/ProBadge/ProBadge", () => ({ default: () => <span>Pro</span> }))
vi.mock("../../hooks/useTraining", () => ({ useTrainingCatalog: () => ({ data: mocks.catalog }) }))
vi.mock("../../hooks/useTrainingUpgrade", () => ({ useTrainingUpgrade: () => mocks.upgrade }))
vi.mock("../TrainingSheet/TrainingSheet", () => ({
    default: ({ title, children, footer }: { title: string; children: () => ReactNode; footer?: () => ReactNode }) => (
        <div role="dialog" aria-label={title}>
            {children()}
            {footer?.()}
        </div>
    ),
}))
vi.mock("../../utils/sessionCardImage", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../utils/sessionCardImage")>()),
    fetchSessionCardBlob: mocks.fetchBlob,
}))

const catalog = (hasPro: boolean) => ({
    card_designs: [
        { key: "classic", label: "Classic", pro: false },
        { key: "pitch", label: "Pitch", pro: true },
        { key: "bold", label: "Bold", pro: true },
        { key: "minimal", label: "Minimal", pro: true },
    ],
    pro: { card_designs: hasPro },
})

let created = 0
const createObjectURL = vi.fn(() => `blob:card-${(created += 1)}`)
const revokeObjectURL = vi.fn()

const png = () => new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" })

const renderSheet = () =>
    render(<TrainingShareSheet sessionId="s1" localDate="2026-12-06" onClose={() => {}} />)

/** Past the debounce, and let the image's promise settle. */
const settle = async (ms = PREVIEW_DEBOUNCE_MS) => {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(ms)
    })
}

const radio = (name: string) => screen.getByRole("radio", { name: new RegExp(`^${name}`) })

function stubShare(share: ((data: ShareData) => Promise<void>) | null) {
    Object.defineProperty(navigator, "share", { configurable: true, value: share ?? undefined })
    Object.defineProperty(navigator, "canShare", { configurable: true, value: share ? () => true : undefined })
}

beforeEach(() => {
    vi.useFakeTimers()
    created = 0
    createObjectURL.mockClear()
    revokeObjectURL.mockClear()
    Object.assign(URL, { createObjectURL, revokeObjectURL })
    mocks.fetchBlob.mockReset()
    mocks.fetchBlob.mockImplementation(async () => png())
    mocks.upgrade.mockReset()
    mocks.toast.mockReset()
    mocks.catalog = catalog(false)
    stubShare(null)
})

afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

describe("the preview", () => {
    it("is asked for 400 ms after opening: classic, as a post", async () => {
        renderSheet()

        await settle(PREVIEW_DEBOUNCE_MS - 1)
        expect(mocks.fetchBlob).not.toHaveBeenCalled()
        // CardLoader holds the card's shape, busy, with its first caption.
        expect(screen.getByRole("status").textContent).toBe("Making your card…")
        expect(document.querySelector("[aria-busy='true'][data-format='post']")).toBeTruthy()

        await settle(1)
        expect(mocks.fetchBlob).toHaveBeenCalledTimes(1)
        expect(mocks.fetchBlob.mock.calls[0].slice(0, 3)).toEqual(["s1", "classic", "post"])
        expect(screen.getByRole("img", { name: "Your session card" }).getAttribute("src")).toBe("blob:card-1")
    })

    it("draws once for a run of quick changes", async () => {
        mocks.catalog = catalog(true)
        renderSheet()
        await settle()
        mocks.fetchBlob.mockClear()

        fireEvent.click(radio("Story"))
        await settle(100)
        fireEvent.click(radio("Pitch"))
        await settle(100)
        fireEvent.click(radio("Bold"))
        await settle()

        expect(mocks.fetchBlob).toHaveBeenCalledTimes(1)
        expect(mocks.fetchBlob.mock.calls[0].slice(0, 3)).toEqual(["s1", "bold", "story"])
        expect(radio("Bold").getAttribute("aria-checked")).toBe("true")
    })

    it("revokes the old image when the new one arrives, and every one on close", async () => {
        const { unmount } = renderSheet()
        await settle()
        fireEvent.click(radio("Story"))
        await settle()

        expect(revokeObjectURL).toHaveBeenCalledWith("blob:card-1")
        expect(revokeObjectURL).not.toHaveBeenCalledWith("blob:card-2")

        unmount()
        expect(revokeObjectURL).toHaveBeenCalledWith("blob:card-2")
    })

    it("offers a retry when the image can't be made, and holds the buttons", async () => {
        mocks.fetchBlob.mockRejectedValueOnce(new Error("404"))
        renderSheet()
        await settle()

        expect(screen.getByRole("alert").textContent).toContain("Couldn't make the image.")
        expect((screen.getByRole("button", { name: "Save image" }) as HTMLButtonElement).disabled).toBe(true)

        fireEvent.click(screen.getByRole("button", { name: "Try again" }))
        await settle()

        expect(mocks.fetchBlob).toHaveBeenCalledTimes(2)
        expect(screen.queryByRole("alert")).toBeNull()
        expect((screen.getByRole("button", { name: "Save image" }) as HTMLButtonElement).disabled).toBe(false)
    })
})

describe("designs", () => {
    it("marks the Pro ones locked without Pro; a tap opens the upgrade sheet and fetches nothing", async () => {
        renderSheet()
        await settle()
        mocks.fetchBlob.mockClear()

        expect(screen.getAllByText("Pro")).toHaveLength(3)
        fireEvent.click(radio("Pitch"))
        await settle()

        expect(mocks.upgrade).toHaveBeenCalledWith("cards")
        expect(mocks.fetchBlob).not.toHaveBeenCalled()
        expect(radio("Classic").getAttribute("aria-checked")).toBe("true")
        expect(radio("Pitch").getAttribute("aria-checked")).toBe("false")
    })

    it("are all open with Pro", async () => {
        mocks.catalog = catalog(true)
        renderSheet()

        expect(screen.queryByText("Pro")).toBeNull()
        fireEvent.click(radio("Minimal"))
        await settle()

        expect(mocks.upgrade).not.toHaveBeenCalled()
        expect(mocks.fetchBlob).toHaveBeenLastCalledWith("s1", "minimal", "post", expect.anything())
    })

    it("falls back to the four known designs before the catalog arrives", () => {
        mocks.catalog = undefined
        renderSheet()
        expect(screen.getAllByRole("radio").map((el) => el.textContent?.replace("Pro", ""))).toEqual([
            "Classic",
            "Pitch",
            "Bold",
            "Minimal",
            "Story",
            "Post",
        ])
    })
})

describe("sharing and saving", () => {
    it("offers only Save image where the browser can't share a file", async () => {
        expect(detectFileShare()).toBe(false)
        renderSheet()
        expect(screen.queryByRole("button", { name: "Share" })).toBeNull()
        expect(screen.getByRole("button", { name: "Save image" })).toBeTruthy()
    })

    it("hands the PNG to the share sheet, named by the day", async () => {
        const share = vi.fn(async () => {})
        stubShare(share)
        expect(detectFileShare()).toBe(true)
        renderSheet()
        await settle()

        await act(async () => {
            fireEvent.click(screen.getByRole("button", { name: "Share" }))
        })

        expect(share).toHaveBeenCalledTimes(1)
        const data = (share.mock.calls[0] as unknown as [ShareData])[0]
        expect(data.text).toBe("My session on Goatza")
        expect(data.files?.[0].name).toBe("goatza-session-2026-12-06.png")
        expect(data.files?.[0].type).toBe("image/png")
        // The preview's own image, not a second fetch.
        expect(mocks.fetchBlob).toHaveBeenCalledTimes(1)
    })

    it("says nothing when the share is cancelled", async () => {
        stubShare(async () => {
            throw Object.assign(new Error("cancelled"), { name: "AbortError" })
        })
        renderSheet()
        await settle()

        await act(async () => {
            fireEvent.click(screen.getByRole("button", { name: "Share" }))
        })
        expect(mocks.toast).not.toHaveBeenCalled()
    })

    it("says so when the share fails", async () => {
        stubShare(async () => {
            throw new Error("NotAllowedError")
        })
        renderSheet()
        await settle()

        await act(async () => {
            fireEvent.click(screen.getByRole("button", { name: "Share" }))
        })
        expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't share the image", variant: "error" }))
    })

    it("downloads the image on Save image", async () => {
        const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
            expect(this.download).toBe("goatza-session-2026-12-06.png")
            expect(this.href).toMatch(/^blob:card-/)
        })
        renderSheet()
        await settle()

        await act(async () => {
            fireEvent.click(screen.getByRole("button", { name: "Save image" }))
        })

        expect(click).toHaveBeenCalledTimes(1)
        click.mockRestore()
    })

    // Save image and Share wait for the image of the CURRENT design and
    // format, so a tap can no longer start a second fetch of its own.
    it("holds Save image and Share until the image is here", async () => {
        stubShare(vi.fn(async () => {}))
        mocks.fetchBlob.mockImplementation(() => new Promise(() => {}))
        renderSheet()
        await settle()

        const save = screen.getByRole("button", { name: "Save image" }) as HTMLButtonElement
        const share = screen.getByRole("button", { name: "Share" }) as HTMLButtonElement
        expect(save.disabled).toBe(true)
        expect(share.disabled).toBe(true)
        await act(async () => {
            fireEvent.click(save)
        })
        expect(mocks.fetchBlob).toHaveBeenCalledTimes(1)
        expect(mocks.toast).not.toHaveBeenCalled()
    })

    it("says so when the image can't be saved", async () => {
        renderSheet()
        await settle()
        createObjectURL.mockImplementationOnce(() => {
            throw new Error("quota")
        })

        await act(async () => {
            fireEvent.click(screen.getByRole("button", { name: "Save image" }))
        })
        expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't save the image", variant: "error" }))
    })
})
