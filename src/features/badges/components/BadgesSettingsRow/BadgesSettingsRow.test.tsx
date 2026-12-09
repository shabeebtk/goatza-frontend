// @vitest-environment jsdom
/**
 * Settings → Privacy → "Show badges on my profile". What this pins: on while
 * the setting loads (the default, so it never flickers), the server's value
 * once it has answered, and a tap that moves at once, is sent as the person,
 * and is put back with a toast when the server refuses.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import BadgesSettingsRow from "./BadgesSettingsRow"

const mocks = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), toast: vi.fn() }))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get, patch: mocks.patch } }))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))

const ok = (data: unknown) => ({ data: { data } })

const renderRow = () =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
            <BadgesSettingsRow />
        </QueryClientProvider>,
    )

const toggle = () => screen.getByRole("switch", { name: "Show badges on my profile" })

beforeEach(() => {
    mocks.get.mockReset()
    mocks.patch.mockReset()
    mocks.toast.mockReset()
})

afterEach(cleanup)

describe("BadgesSettingsRow", () => {
    it("is on while it loads, then shows the server's value", async () => {
        let answer: (value: unknown) => void = () => {}
        mocks.get.mockReturnValue(new Promise((resolve) => (answer = resolve)))
        renderRow()

        expect(toggle().getAttribute("aria-checked")).toBe("true")
        expect(screen.getByText("Signed-in people see the badges you've earned")).toBeTruthy()
        expect(mocks.get).toHaveBeenCalledWith("/badges/settings", { actor: { type: "user" } })

        answer(ok({ show_on_profile: false }))
        await waitFor(() => expect(toggle().getAttribute("aria-checked")).toBe("false"))
    })

    it("moves at once and is put back with a toast when the server refuses", async () => {
        mocks.get.mockResolvedValue(ok({ show_on_profile: true }))
        mocks.patch.mockRejectedValue({ response: { status: 500, data: {} } })
        renderRow()
        await waitFor(() => expect(mocks.get).toHaveBeenCalled())

        fireEvent.click(toggle())
        await waitFor(() =>
            expect(mocks.patch).toHaveBeenCalledWith("/badges/settings", { show_on_profile: false }, { actor: { type: "user" }, timeout: 30_000 }),
        )
        await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't save that" })))
        await waitFor(() => expect(toggle().getAttribute("aria-checked")).toBe("true"))
    })

    it("keeps the new value when the server agrees", async () => {
        mocks.get.mockResolvedValue(ok({ show_on_profile: true }))
        mocks.patch.mockResolvedValue(ok({ show_on_profile: false }))
        renderRow()
        await waitFor(() => expect(mocks.get).toHaveBeenCalled())

        fireEvent.click(toggle())
        await waitFor(() => expect(mocks.patch).toHaveBeenCalled())
        await waitFor(() => expect(toggle().getAttribute("aria-checked")).toBe("false"))
        expect(mocks.toast).not.toHaveBeenCalled()
    })
})
