"use client"

/**
 * The enquiries as an Excel file (enquiries.manage, then Pro: org.enquiry_tools).
 *
 * What's in it: the inbox's current filters (the tab, the program, the branch;
 * every status from the "Follow-ups due" view), plus an optional date range of
 * days, both included. The file is fetched as the ORG and saved.
 *
 * A plan refusal is a 403 Blob: the axios interceptor reads it and opens the
 * upgrade sheet by itself, so nothing is said here. Any other failure toasts
 * the server's sentence.
 */

import { useId, useState } from "react"
import { Icon } from "@iconify/react"

import { getApiErrorMessage } from "@/core/api/getApiErrorMessage"
import { isPlanError } from "@/features/plans/planErrors"
import PageSheet from "@/features/orgPage/components/PageSheet/PageSheet"
import { PageTextField } from "@/features/orgPage/components/PageFields/PageFields"
import Button from "@/shared/components/ui/Button/Button"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { settleViewport } from "@/shared/utils/settleViewport"
import { dayValue } from "../../followUp"
import { downloadEnquiriesApi } from "../../services/enquiries.api"
import type { EnquiryExportFilters } from "../../types"
import styles from "./EnquiryDownloadSheet.module.css"

export const RANGE_ORDER_MESSAGE = "The end date is before the start date."

/** Hand the browser a file: object URL → a temporary <a download> → revoke. */
function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Revoked a tick later: some browsers start the download asynchronously.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function EnquiryDownloadSheet({
  orgId,
  filters,
  summary,
  onClose,
}: {
  orgId: string
  /** The inbox's own filters, exactly as the list is showing them. */
  filters: Pick<EnquiryExportFilters, "status" | "program_id" | "location_id">
  /** The same filters in words: "Status: New", "Program: All programs", … */
  summary: string[]
  onClose: () => void
}) {
  const ids = useId()
  const toast = useToast()
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [pending, setPending] = useState(false)

  const today = dayValue(new Date())
  const rangeError = from && to && to < from ? RANGE_ORDER_MESSAGE : undefined

  const download = async (close: () => void) => {
    if (pending || rangeError) return
    setPending(true)
    try {
      const { blob, filename } = await downloadEnquiriesApi(orgId, {
        ...filters,
        from: from || undefined,
        to: to || undefined,
      })
      saveBlob(blob, filename)
      setPending(false)
      void settleViewport()
      close()
    } catch (err) {
      setPending(false)
      // The upgrade sheet is already open for a plan refusal.
      if (isPlanError(err)) return
      toast.show({
        title: "Couldn't download enquiries",
        message: getApiErrorMessage(err),
        variant: "error",
        position: "top-center",
      })
    }
  }

  return (
    <PageSheet
      title="Download enquiries"
      onClose={onClose}
      footer={(close) => (
        <Button
          variant="brand"
          fullWidth
          loading={pending}
          disabled={!!rangeError}
          leftIcon={<Icon icon="mdi:download-outline" width={18} height={18} aria-hidden="true" />}
          onClick={() => void download(close)}
        >
          Download
        </Button>
      )}
    >
      {() => (
        <div className={styles.body}>
          <section aria-labelledby={`${ids}-what`}>
            <h3 id={`${ids}-what`} className={styles.heading}>
              What&apos;s in it
            </h3>
            <ul className={styles.summary}>
              {summary.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>

          <section aria-labelledby={`${ids}-when`} className={styles.range}>
            <h3 id={`${ids}-when`} className={styles.heading}>
              Received between <span className={styles.optional}>(optional)</span>
            </h3>
            <div className={styles.dates}>
              <PageTextField
                id={`${ids}-from`}
                label="From"
                type="date"
                value={from}
                max={to || today}
                onChange={(event) => setFrom(event.target.value)}
              />
              <PageTextField
                id={`${ids}-to`}
                label="To"
                type="date"
                value={to}
                min={from || undefined}
                max={today}
                error={rangeError}
                onChange={(event) => setTo(event.target.value)}
              />
            </div>
            <p className={styles.hint}>Both days are included. Leave them empty for every date.</p>
          </section>

          <p className={styles.note}>
            <Icon icon="mdi:shield-account-outline" width={16} height={16} aria-hidden="true" />
            Contains families&apos; phone numbers. Keep it inside your club.
          </p>
        </div>
      )}
    </PageSheet>
  )
}
