// @vitest-environment jsdom
/**
 * /admin/inbox. What this pins: a 404 on the list is the app's not-found,
 * with nothing on screen naming the inbox (not even while the first read is
 * on its way); skeleton cards while loading; a calm retry on a failure; the
 * empty sentence; the filter switches the list (Unused by default, the status
 * in the query); a video card has the play badge and its duration, a photo
 * has none; tapping a thumbnail opens the media viewer on that item; copying
 * an id toasts "Copied"; a note saves on Enter and shows an error when the
 * save fails; Delete (unused only) asks first and removes the card; "Used for"
 * links to `used_for.url`. The real hooks run against a mocked api client.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { AxiosError, AxiosHeaders } from "axios"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { photoView, usedView, videoView } from "../../__fixtures__/inbox"
import AdminInboxPage, { EMPTY_INBOX, INBOX_SUBLINE, INBOX_TIP, INBOX_TITLE } from "./AdminInboxPage"

const mocks = vi.hoisted(() => ({
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    toast: vi.fn(),
    notFound: vi.fn(),
    lightbox: vi.fn(),
}))

vi.mock("@/core/api/axios", () => ({
    default: { get: mocks.get, post: mocks.post, patch: mocks.patch, delete: mocks.delete },
    withActor: () => ({}),
}))
vi.mock("next/navigation", () => ({ notFound: mocks.notFound }))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/shared/hooks/useScreenWakeLock", () => ({ useScreenWakeLock: () => undefined }))
vi.mock("@/shared/components/ui/UploadOverlay/UploadOverlay", () => ({ retryLabelFor: () => null }))
vi.mock("@/shared/components/ImageLightbox/MediaLightbox", () => ({
    default: (props: { media: { file_url: string }[]; startIndex: number; onClose: () => void }) => {
        mocks.lightbox(props)
        return (
            <div role="dialog" aria-label="Inbox media">
                {props.media[props.startIndex]?.file_url}
                <button type="button" onClick={props.onClose}>
                    Close viewer
                </button>
            </div>
        )
    },
}))
vi.mock("@/shared/components/ui/ConfirmDialog/ConfirmDialog", () => ({
    default: (props: {
        open: boolean
        title: string
        message: string
        confirmLabel: string
        cancelLabel: string
        onConfirm: () => void
        onCancel: () => void
    }) =>
        props.open ? (
            <div role="alertdialog" aria-label={props.title}>
                <p>{props.message}</p>
                <button type="button" onClick={props.onConfirm}>
                    {props.confirmLabel}
                </button>
                <button type="button" onClick={props.onCancel}>
                    {props.cancelLabel}
                </button>
            </div>
        ) : null,
}))

const ok = (data: unknown) => ({ data: { data } })

const failure = (status: number, message = "") =>
    new AxiosError("failed", "ERR_BAD_REQUEST", undefined, undefined, {
        status,
        statusText: "",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: message ? { message } : {},
    })

/** The list answer by status. */
const listing = (byStatus: Partial<Record<string, unknown[]>>) =>
    mocks.get.mockImplementation(async (_url: string, config: { params: { status: string } }) =>
        ok({ items: byStatus[config.params.status] ?? [] })
    )

const renderPage = () =>
    render(
        <QueryClientProvider
            client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}
        >
            <AdminInboxPage />
        </QueryClientProvider>
    )

const card = (shortId: string) => screen.getByRole("article", { name: new RegExp(shortId) })

beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset()
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-09T10:00:00Z"))
    Object.defineProperty(navigator, "clipboard", {
        value: { writeText: vi.fn().mockResolvedValue(undefined) },
        configurable: true,
    })
})

afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

describe("AdminInboxPage", () => {
    it("a 404 is the app's not-found, and nothing names the inbox", async () => {
        mocks.get.mockRejectedValue(failure(404))
        renderPage()

        await waitFor(() => expect(mocks.notFound).toHaveBeenCalled())
        expect(screen.queryByText(INBOX_TITLE)).toBeNull()
        expect(screen.queryByRole("button", { name: /add photos or videos/i })).toBeNull()
    })

    it("shows skeleton cards while the first read is on its way, with no title yet", async () => {
        let answer: (value: unknown) => void = () => undefined
        mocks.get.mockReturnValue(new Promise((resolve) => (answer = resolve)))
        renderPage()

        expect(screen.getAllByTestId("inbox-card-skeleton")).toHaveLength(4)
        expect(screen.queryByText(INBOX_TITLE)).toBeNull()

        await act(async () => answer(ok({ items: [] })))
        expect(await screen.findByRole("heading", { level: 1, name: INBOX_TITLE })).toBeTruthy()
        expect(screen.queryAllByTestId("inbox-card-skeleton")).toHaveLength(0)
    })

    it("an empty inbox: the header, the subline, the tip and the empty sentence", async () => {
        listing({})
        renderPage()

        expect(await screen.findByText(EMPTY_INBOX)).toBeTruthy()
        expect(screen.getByText(INBOX_SUBLINE)).toBeTruthy()
        expect(screen.getByText(INBOX_TIP)).toBeTruthy()
        expect(screen.getByRole("button", { name: "Add photos or videos" })).toBeTruthy()
        const input = screen.getByTestId("inbox-file-input") as HTMLInputElement
        expect(input.accept).toBe("image/*,video/*")
        expect(input.multiple).toBe(true)
        expect(mocks.get).toHaveBeenCalledWith("/admin-mcp/inbox", { actor: { type: "user" }, params: { status: "unused" } })
    })

    it("a failed read is a calm retry that reads again", async () => {
        mocks.get.mockRejectedValueOnce(failure(500))
        renderPage()

        expect(await screen.findByText("Couldn't load this page.")).toBeTruthy()
        expect(mocks.notFound).not.toHaveBeenCalled()

        mocks.get.mockResolvedValueOnce(ok({ items: [photoView()] }))
        fireEvent.click(screen.getByRole("button", { name: "Try again" }))
        expect(await screen.findByRole("article", { name: /0195f0a2/ })).toBeTruthy()
    })

    it("the filter switches the list: Unused by default, then Used, then All", async () => {
        listing({ unused: [photoView(), videoView()], used: [usedView()], all: [photoView(), videoView(), usedView()] })
        renderPage()

        await screen.findByRole("article", { name: /0195f0a2/ })
        const filter = screen.getByRole("group", { name: "Show" })
        expect(within(filter).getByRole("button", { name: "Unused" }).getAttribute("aria-pressed")).toBe("true")
        expect(screen.getAllByRole("article")).toHaveLength(2)

        fireEvent.click(within(filter).getByRole("button", { name: "Used" }))
        await screen.findByRole("article", { name: /0195f0c9/ })
        expect(screen.getAllByRole("article")).toHaveLength(1)
        expect(within(filter).getByRole("button", { name: "Used" }).getAttribute("aria-pressed")).toBe("true")
        expect(mocks.get).toHaveBeenLastCalledWith("/admin-mcp/inbox", { actor: { type: "user" }, params: { status: "used" } })

        fireEvent.click(within(filter).getByRole("button", { name: "All" }))
        await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(3))
    })

    it("a video card has the play badge and its duration; a photo has none", async () => {
        listing({ unused: [photoView(), videoView()] })
        renderPage()

        const video = await screen.findByRole("article", { name: "Video 0195f0b7" })
        const badge = within(video).getByTestId("video-badge")
        expect(badge.textContent).toContain("Video")
        expect(badge.textContent).toContain("0:42")
        expect(within(card("0195f0a2")).queryByTestId("video-badge")).toBeNull()
        expect(within(card("0195f0a2")).getByText("2h ago")).toBeTruthy()
        expect(within(video).getByText("4h ago")).toBeTruthy()
        expect(within(video).getByText("Unused")).toBeTruthy()
    })

    it("tapping a thumbnail opens the media viewer on that item", async () => {
        listing({ unused: [photoView(), videoView()] })
        renderPage()

        fireEvent.click(await screen.findByRole("button", { name: "Play video 0195f0b7" }))
        const viewer = screen.getByRole("dialog", { name: "Inbox media" })
        expect(viewer.textContent).toContain("https://media.example.com/admin/inbox/b1/two.mp4")
        expect(mocks.lightbox.mock.calls[0][0]).toMatchObject({ startIndex: 1 })
        expect(mocks.lightbox.mock.calls[0][0].media[1]).toMatchObject({ media_type: "video", duration: 42 })

        fireEvent.click(screen.getByRole("button", { name: "Close viewer" }))
        expect(screen.queryByRole("dialog", { name: "Inbox media" })).toBeNull()
    })

    it("copies the short id and says so", async () => {
        listing({ unused: [videoView()] })
        renderPage()

        fireEvent.click(await screen.findByRole("button", { name: "Copy id 0195f0b7" }))
        await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Copied" })))
        expect(navigator.clipboard.writeText).toHaveBeenCalledWith("0195f0b7")
    })

    it("a note saves on Enter and says Saved", async () => {
        listing({ unused: [photoView()] })
        mocks.patch.mockResolvedValue(ok({ item: photoView({ note: "Main ground" }) }))
        renderPage()

        const input = (await screen.findByRole("textbox", { name: "Note for 0195f0a2" })) as HTMLInputElement
        expect(input.maxLength).toBe(200)
        fireEvent.focus(input)
        fireEvent.change(input, { target: { value: "  Main ground " } })
        fireEvent.keyDown(input, { key: "Enter" })
        fireEvent.blur(input)

        expect(await screen.findByText("Saved")).toBeTruthy()
        expect(mocks.patch).toHaveBeenCalledTimes(1)
        expect(mocks.patch).toHaveBeenCalledWith(
            "/admin-mcp/inbox/0195f0a2-7b1c-7d4e-9a10-3c2b1a000001",
            { note: "Main ground" },
            { actor: { type: "user" }, timeout: 30_000 }
        )
        expect(input.value).toBe("Main ground")
    })

    it("a note that fails to save says why and keeps what was typed", async () => {
        listing({ unused: [photoView()] })
        mocks.patch.mockRejectedValue(failure(400, "A note can be at most 200 characters."))
        renderPage()

        const input = (await screen.findByRole("textbox", { name: "Note for 0195f0a2" })) as HTMLInputElement
        fireEvent.focus(input)
        fireEvent.change(input, { target: { value: "Something" } })
        fireEvent.blur(input)

        expect((await screen.findByRole("alert")).textContent).toContain("A note can be at most 200 characters.")
        expect(input.value).toBe("Something")
        expect(input.getAttribute("aria-invalid")).toBe("true")
    })

    it("an unchanged note sends nothing", async () => {
        listing({ unused: [videoView()] })
        renderPage()

        const input = await screen.findByRole("textbox", { name: "Note for 0195f0b7" })
        fireEvent.focus(input)
        fireEvent.blur(input)
        expect(mocks.patch).not.toHaveBeenCalled()
    })

    it("Delete asks first, then removes the card", async () => {
        listing({ unused: [photoView(), videoView()] })
        mocks.delete.mockResolvedValue(ok({ id: "x" }))
        renderPage()

        fireEvent.click(await screen.findByRole("button", { name: "Delete 0195f0a2" }))
        const dialog = screen.getByRole("alertdialog", { name: "Delete this item?" })
        expect(mocks.delete).not.toHaveBeenCalled()

        // Cancel keeps it.
        fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
        expect(screen.queryByRole("alertdialog")).toBeNull()
        expect(mocks.delete).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole("button", { name: "Delete 0195f0a2" }))
        // The server no longer lists it once it's gone.
        listing({ unused: [videoView()] })
        fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }))

        await waitFor(() => expect(screen.queryByRole("article", { name: /0195f0a2/ })).toBeNull())
        expect(mocks.delete).toHaveBeenCalledWith("/admin-mcp/inbox/0195f0a2-7b1c-7d4e-9a10-3c2b1a000001", {
            actor: { type: "user" },
            timeout: 30_000,
        })
        expect(screen.getByRole("article", { name: /0195f0b7/ })).toBeTruthy()
    })

    it("a delete the server refuses says why and keeps the card", async () => {
        listing({ unused: [photoView()] })
        mocks.delete.mockRejectedValue(failure(400, "Already used."))
        renderPage()

        fireEvent.click(await screen.findByRole("button", { name: "Delete 0195f0a2" }))
        fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }))

        await waitFor(() =>
            expect(mocks.toast).toHaveBeenCalledWith(
                expect.objectContaining({ title: "Couldn't delete it", message: "Already used.", variant: "error" })
            )
        )
        expect(screen.getByRole("article", { name: /0195f0a2/ })).toBeTruthy()
    })

    it("a used card has no Delete, and links to what used it", async () => {
        listing({ unused: [photoView()], all: [photoView(), usedView()] })
        renderPage()

        await screen.findByRole("article", { name: /0195f0a2/ })
        fireEvent.click(within(screen.getByRole("group", { name: "Show" })).getByRole("button", { name: "All" }))
        const used = await screen.findByRole("article", { name: /0195f0c9/ })

        expect(within(used).queryByRole("button", { name: /delete/i })).toBeNull()
        const link = within(used).getByRole("link", { name: "Used for U17 trials · Kochi" })
        expect(link.getAttribute("href")).toBe("https://goatza.com/r/0195f0d1-0000-7000-8000-000000000009")
        expect(within(card("0195f0a2")).getByRole("button", { name: "Delete 0195f0a2" })).toBeTruthy()
    })
})
