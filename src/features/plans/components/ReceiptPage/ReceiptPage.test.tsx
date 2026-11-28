// @vitest-environment jsdom
/**
 * A receipt: every field, the two tax lines, the payment id, printing, and the
 * one screen for a receipt that isn't this account's.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { AxiosError, AxiosHeaders } from "axios"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/shared/components/ui", () => ({
  BackHeader: ({ title, fallback }: { title: string; fallback?: string }) => (
    <a href={fallback}>{title}</a>
  ),
}))
vi.mock("../../services/billing.api", () => ({ getReceiptApi: vi.fn() }))

import { orgAccount } from "../../billing"
import { getReceiptApi } from "../../services/billing.api"
import type { Receipt } from "../../types"
import ReceiptPage, { NOT_A_TAX_INVOICE, PRICES_INCLUDE_TAX } from "./ReceiptPage"

const getReceipt = vi.mocked(getReceiptApi)

const RECEIPT: Receipt = {
  id: "pay-1",
  receipt_number: "GZ-2026-000042",
  status: "captured",
  paid_at: "2026-11-25T06:00:00Z",
  amount: 99900,
  currency: "INR",
  description: "Club Pro · Monthly",
  method_detail: "Visa •••• 4242",
  period_start: "2026-11-25T06:00:00Z",
  period_end: "2026-12-25T06:00:00Z",
  provider_payment_id: "pay_RZP123",
  seller: { name: "Goatza", email: "billing@goatza.test", phone: "+91 88489 67775" },
  buyer: { name: "Kannur FA", email: "owner@example.com" },
}

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ReceiptPage account={orgAccount("org-1")} paymentId="pay-1" />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(cleanup)

describe("ReceiptPage", () => {
  it("renders every field and the two tax lines", async () => {
    getReceipt.mockResolvedValue(RECEIPT)
    mount()
    const receipt = await screen.findByRole("article", { name: "Receipt" })
    const text = receipt.textContent ?? ""

    for (const part of [
      "Goatza",
      "billing@goatza.test",
      "+91 88489 67775",
      "GZ-2026-000042",
      "25 Nov 2026",
      "Kannur FA",
      "owner@example.com",
      "Club Pro · Monthly",
      "25 Nov 2026 – 25 Dec 2026",
      "Visa •••• 4242",
      "₹999",
      "Paid",
      "Payment ID: pay_RZP123",
    ]) {
      expect(text).toContain(part)
    }
    expect(within(receipt).getByText(PRICES_INCLUDE_TAX)).toBeTruthy()
    expect(within(receipt).getByText(NOT_A_TAX_INVOICE)).toBeTruthy()
    expect(PRICES_INCLUDE_TAX).toBe("Prices include all taxes.")
    expect(NOT_A_TAX_INVOICE).toBe("This is a receipt, not a tax invoice.")
    expect(receipt.hasAttribute("data-print-root")).toBe(true)
    expect(text.toLowerCase()).not.toContain("gstin")
    expect(getReceipt).toHaveBeenCalledWith({ kind: "organization", orgId: "org-1" }, "pay-1")
  })

  it("prints, and the print button is not on the paper", async () => {
    getReceipt.mockResolvedValue(RECEIPT)
    const print = vi.fn()
    window.print = print
    mount()
    const button = await screen.findByRole("button", { name: "Print or save as PDF" })
    expect(button.closest("[data-print-hide]")).toBeTruthy()
    expect(button.closest("[data-print-root]")).toBeNull()
    fireEvent.click(button)
    expect(print).toHaveBeenCalledTimes(1)
  })

  it("leads back to the club's Billing", async () => {
    getReceipt.mockResolvedValue(RECEIPT)
    mount()
    await screen.findByRole("article", { name: "Receipt" })
    expect(screen.getByRole("link", { name: "Receipt" }).getAttribute("href")).toBe(
      "/organization/admin/org-1/billing"
    )
  })

  it("another account's receipt is one calm screen", async () => {
    getReceipt.mockRejectedValue(
      new AxiosError("Not found", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 404,
        statusText: "",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { success: false, message: "This receipt wasn't found.", data: { code: "not_found" } },
      })
    )
    mount()
    expect(await screen.findByText("This receipt wasn't found.")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()
  })
})
