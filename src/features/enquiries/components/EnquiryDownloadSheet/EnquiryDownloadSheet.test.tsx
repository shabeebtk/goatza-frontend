// @vitest-environment jsdom
/**
 * The enquiries download sheet: the query is the inbox's filters plus the
 * optional range, asked as the org; the file is saved and the sheet closes. A
 * plan refusal (a 403 Blob) says nothing here, because the axios interceptor
 * has opened the upgrade sheet; any other failure toasts the server's sentence.
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { planErrorBody } from "@/features/plans/testing"
import EnquiryDownloadSheet, { RANGE_ORDER_MESSAGE } from "./EnquiryDownloadSheet"

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  toast: vi.fn(),
}))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get } }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/organization/admin/org-1/enquiries",
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))

const SUMMARY = ["Status: New", "Program: U12 Football Foundation", "Branch: All branches"]

let onClose: ReturnType<typeof vi.fn<() => void>>

const renderSheet = () =>
  render(
    <EnquiryDownloadSheet
      orgId="org-1"
      filters={{ status: "new", program_id: "p1", location_id: undefined }}
      summary={SUMMARY}
      onClose={onClose}
    />
  )

const blobError = (status: number, body: unknown) => ({
  isAxiosError: true,
  response: { status, data: new Blob([JSON.stringify(body)], { type: "application/json" }) },
})

beforeEach(() => {
  onClose = vi.fn<() => void>()
  mocks.get.mockReset()
  mocks.toast.mockReset()
  URL.createObjectURL = vi.fn(() => "blob:enquiries")
  URL.revokeObjectURL = vi.fn()
})

afterEach(cleanup)

describe("The download sheet", () => {
  it("lists what is in the file: the inbox's own filters", () => {
    renderSheet()
    for (const line of SUMMARY) expect(screen.getByText(line)).toBeTruthy()
    expect(screen.getByText("Contains families' phone numbers. Keep it inside your club.")).toBeTruthy()
  })

  it("asks as the org with the filters plus the range, saves the file and closes", async () => {
    mocks.get.mockResolvedValue({
      data: new Blob(["xlsx"]),
      headers: { "content-disposition": 'attachment; filename="enquiries-thrissur_tigers-2026-12-03.xlsx"' },
    })
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})
    renderSheet()

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-01" } })
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-30" } })
    fireEvent.click(screen.getByRole("button", { name: "Download" }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(mocks.get).toHaveBeenCalledWith("/enquiries/export", {
      actor: { type: "organization", id: "org-1" },
      params: { status: "new", program_id: "p1", from: "2026-11-01", to: "2026-11-30" },
      responseType: "blob",
    })
    expect(URL.createObjectURL).toHaveBeenCalled()
    expect(click).toHaveBeenCalledTimes(1)
    expect(mocks.toast).not.toHaveBeenCalled()
    click.mockRestore()
  })

  it("sends no range when none is picked", async () => {
    mocks.get.mockResolvedValue({ data: new Blob(["x"]), headers: {} })
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})
    renderSheet()

    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    await waitFor(() => expect(mocks.get).toHaveBeenCalled())
    expect(mocks.get.mock.calls[0][1].params).toEqual({ status: "new", program_id: "p1" })
    click.mockRestore()
  })

  it("refuses an end before the start, without asking", () => {
    renderSheet()
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-20" } })
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-02" } })

    expect(screen.getByText(RANGE_ORDER_MESSAGE)).toBeTruthy()
    const button = screen.getByRole("button", { name: "Download" }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    fireEvent.click(button)
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it("says nothing on a plan refusal (a 403 Blob) and stays open", async () => {
    mocks.get.mockRejectedValue(
      blobError(
        403,
        planErrorBody({
          code: "plan_required",
          feature: "org.enquiry_tools",
          message: "Enquiry export + reminders isn't included in your plan.",
          limit: null,
          used: null,
        })
      )
    )
    renderSheet()

    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    await waitFor(() => expect(mocks.get).toHaveBeenCalled())
    // Let the Blob be read and the button come back.
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Download" }) as HTMLButtonElement).disabled).toBe(false)
    )
    expect(mocks.toast).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it("toasts the server's sentence for any other failure", async () => {
    mocks.get.mockRejectedValue(
      blobError(400, { success: false, message: "Choose a date as YYYY-MM-DD.", data: { code: "invalid" } })
    )
    renderSheet()

    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Couldn't download enquiries",
          message: "Choose a date as YYYY-MM-DD.",
          variant: "error",
        })
      )
    )
    expect(onClose).not.toHaveBeenCalled()
  })
})
