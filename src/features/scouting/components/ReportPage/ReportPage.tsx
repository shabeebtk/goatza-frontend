"use client"

import { useSearchParams } from "next/navigation"
import dayjs from "dayjs"
import { Icon } from "@iconify/react"

import { isPlanError } from "@/features/plans/planErrors"
import { BackHeader } from "@/shared/components/ui"
import Button from "@/shared/components/ui/Button/Button"
import { useAuthStore } from "@/store/auth.store"

import { useScoutingOverview, useWatchlistReport } from "../../hooks/useScouting"
import { useScoutUpgrade } from "../../hooks/useScoutUpgrade"
import { playerMeta, readFilters, stageLabel, workspaceHref } from "../../scouting"
import type { ScoutReport } from "../../types"
import styles from "./ReportPage.module.css"

/**
 * A list as a printable report: the list's name, who prepared it and when, then
 * one block per player with the full note. "Print or save as PDF" is
 * window.print(), and the print rules in globals.css (`[data-print-root]`)
 * leave only the report on the page, black on white, A4; a player's block is
 * never split across two pages where the browser can help it.
 *
 * Pro. A Free account or any failure is a calm state (a plan refusal opens the
 * upgrade sheet by itself on the way in).
 */
export default function ReportPage({ listId }: { listId: string }) {
  const searchParams = useSearchParams()
  const sort = readFilters(searchParams).sort
  const role = useAuthStore((s) => s.user?.role)
  const back = workspaceHref(role)

  const report = useWatchlistReport(listId, sort)
  const overview = useScoutingOverview()
  const openUpgrade = useScoutUpgrade()

  return (
    <div className={styles.page}>
      <div className={styles.top} data-print-hide="">
        <BackHeader title="Report" fallback={`${back}?list=${listId}`} />
        {report.data && (
          <Button
            variant="brand"
            size="sm"
            onClick={() => window.print()}
            leftIcon={<Icon icon="mdi:printer-outline" width={16} height={16} />}
          >
            Print or save as PDF
          </Button>
        )}
      </div>

      {report.data ? (
        <ReportDocument report={report.data} stages={overview.data?.stages} />
      ) : report.isError ? (
        <div className={styles.calm} role="alert">
          {isPlanError(report.error) ? (
            <>
              <p>Printable reports are part of Pro.</p>
              <Button variant="brand" size="sm" onClick={openUpgrade}>
                See Pro
              </Button>
            </>
          ) : (
            <>
              <p>Couldn&apos;t load this report.</p>
              <Button variant="outline" size="sm" onClick={() => report.refetch()}>
                Try again
              </Button>
            </>
          )}
        </div>
      ) : (
        <div className={styles.skeleton} aria-busy="true" aria-label="Loading the report" />
      )}
    </div>
  )
}

export function ReportDocument({
  report,
  stages,
}: {
  report: ScoutReport
  stages?: Parameters<typeof stageLabel>[1]
}) {
  const date = dayjs(report.generated_at).format("D MMM YYYY")

  return (
    <article className={styles.report} data-print-root="" aria-labelledby="report-title">
      <header className={styles.head}>
        <h1 id="report-title" className={styles.title}>
          {report.list.name}
        </h1>
        <p className={styles.byline}>
          Prepared by {report.owner_name} · {date}
        </p>
        <p className={styles.count}>
          {report.entries.length} {report.entries.length === 1 ? "player" : "players"}
        </p>
      </header>

      {report.entries.length === 0 ? (
        <p className={styles.none}>No players on this list.</p>
      ) : (
        <ol className={styles.entries}>
          {report.entries.map((entry) => {
            const meta = playerMeta(entry.player)
            return (
              <li key={entry.id} className={styles.entry}>
                <div className={styles.entryHead}>
                  <h2 className={styles.name}>{entry.player.name}</h2>
                  <span className={styles.username}>@{entry.player.username}</span>
                </div>
                {meta && <p className={styles.meta}>{meta}</p>}
                <dl className={styles.facts}>
                  <div>
                    <dt>Stage</dt>
                    <dd>{stageLabel(entry.stage, stages)}</dd>
                  </div>
                  <div>
                    <dt>Rating</dt>
                    <dd>{entry.rating ? `${entry.rating} / 5` : "Not rated"}</dd>
                  </div>
                  <div>
                    <dt>Tags</dt>
                    <dd>{entry.tags.length ? entry.tags.join(", ") : "—"}</dd>
                  </div>
                </dl>
                {entry.note && <p className={styles.note}>{entry.note}</p>}
              </li>
            )
          })}
        </ol>
      )}

      <footer className={styles.foot}>Private scouting notes · Goatza</footer>
    </article>
  )
}
