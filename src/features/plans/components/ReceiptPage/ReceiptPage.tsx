"use client"

/**
 * One receipt: /settings/billing/receipts/[id], or the club's under its
 * dashboard. Printable: "Print or save as PDF" is window.print(), and the print
 * rules in globals.css (`[data-print-root]`) leave only the receipt on the page,
 * black on white, A4.
 *
 * A RECEIPT, never a tax invoice: the seller is not GST-registered, so it says
 * so, and carries no tax line.
 */

import { isAxiosError } from "axios"

import { BackHeader } from "@/shared/components/ui"

import { billingHref, formatDay } from "../../billing"
import { formatRupees } from "../../format"
import { useReceipt } from "../../hooks/useBilling"
import type { BillingAccount, Receipt } from "../../types"
import styles from "./ReceiptPage.module.css"

export const PRICES_INCLUDE_TAX = "Prices include all taxes."
export const NOT_A_TAX_INVOICE = "This is a receipt, not a tax invoice."

const STATUS_WORD: Record<Receipt["status"], string> = {
  captured: "Paid",
  failed: "Failed",
  refunded: "Refunded",
}

export default function ReceiptPage({
  account,
  paymentId,
}: {
  account: BillingAccount
  paymentId: string
}) {
  const receipt = useReceipt(account, paymentId)
  const notFound = isAxiosError(receipt.error) && receipt.error.response?.status === 404

  return (
    <div className={styles.page}>
      <div data-print-hide="">
        <BackHeader title="Receipt" fallback={billingHref(account)} />
      </div>

      {receipt.data ? (
        <ReceiptDocument receipt={receipt.data} />
      ) : receipt.isError ? (
        <div className={styles.message} role="alert">
          <p>
            {notFound
              ? "This receipt wasn't found."
              : "Couldn't load this receipt right now."}
          </p>
          {!notFound && (
            <button
              type="button"
              className={styles.printButton}
              onClick={() => void receipt.refetch()}
            >
              Try again
            </button>
          )}
        </div>
      ) : (
        <div className={styles.skeleton} aria-busy="true" aria-label="Loading the receipt" />
      )}
    </div>
  )
}

function ReceiptDocument({ receipt }: { receipt: Receipt }) {
  const paidOn = formatDay(receipt.paid_at ?? receipt.created_at ?? null)
  const period =
    receipt.period_start && receipt.period_end
      ? `${formatDay(receipt.period_start)} – ${formatDay(receipt.period_end)}`
      : ""

  return (
    <>
      <article className={styles.receipt} data-print-root="" aria-labelledby="receipt-title">
        <header className={styles.seller}>
          <p className={styles.sellerName}>{receipt.seller.name}</p>
          <p className={styles.sellerLine}>{receipt.seller.email}</p>
          <p className={styles.sellerLine}>{receipt.seller.phone}</p>
        </header>

        <div className={styles.titleRow}>
          <h1 id="receipt-title" className={styles.title}>
            Receipt
          </h1>
          <p className={styles.number}>{receipt.receipt_number ?? "—"}</p>
        </div>

        <dl className={styles.facts}>
          <div className={styles.fact}>
            <dt>Date paid</dt>
            <dd>{paidOn || "—"}</dd>
          </div>
          <div className={styles.fact}>
            <dt>Billed to</dt>
            <dd>
              <span className={styles.block}>{receipt.buyer.name}</span>
              {receipt.buyer.email && (
                <span className={styles.block}>{receipt.buyer.email}</span>
              )}
            </dd>
          </div>
          <div className={styles.fact}>
            <dt>Status</dt>
            <dd>{STATUS_WORD[receipt.status]}</dd>
          </div>
        </dl>

        <table className={styles.items}>
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col" className={styles.amountCol}>
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <span className={styles.block}>{receipt.description || "Goatza Pro"}</span>
                {period && <span className={styles.itemPeriod}>{period}</span>}
              </td>
              <td className={styles.amountCol}>{formatRupees(receipt.amount)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className={styles.amountCol}>{formatRupees(receipt.amount)}</td>
            </tr>
          </tfoot>
        </table>

        {receipt.method_detail && (
          <p className={styles.method}>
            Paid with <span className={styles.strong}>{receipt.method_detail}</span>
          </p>
        )}

        <footer className={styles.footer}>
          <p>{PRICES_INCLUDE_TAX}</p>
          <p>{NOT_A_TAX_INVOICE}</p>
          <p className={styles.paymentId}>Payment ID: {receipt.provider_payment_id}</p>
        </footer>
      </article>

      <div className={styles.actions} data-print-hide="">
        <button type="button" className={styles.printButton} onClick={() => window.print()}>
          Print or save as PDF
        </button>
      </div>
    </>
  )
}
