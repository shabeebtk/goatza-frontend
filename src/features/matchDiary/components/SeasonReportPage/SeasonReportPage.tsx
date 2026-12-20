"use client"

/**
 * `/matches/report?season=2026`: a year of the diary as a document. "Save as
 * PDF" is window.print(): the print rules in globals.css (`[data-print-root]`)
 * leave only the report on the page, and each section here starts a page of its
 * own. The numbers are the server's; nothing is added up in the browser.
 *
 * Pro (person.match_report). The diary's button asks the plan first, so a Free
 * account only gets here by a link, and sees what the report is and where Pro is.
 */

import { useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Icon } from "@iconify/react"

import { planErrorPayload } from "@/features/plans/planErrors"
import { BackHeader } from "@/shared/components/ui"
import Button from "@/shared/components/ui/Button/Button"
import Select from "@/shared/components/ui/Select/Select"
import Skeleton from "@/shared/components/ui/Skeleton/Skeleton"
import { useToast } from "@/shared/components/ui/Toast/Toast"

import { useSeasonReport } from "../../hooks/useMatchDiary"
import { useMatchFeatures } from "../../hooks/useMatchFeatures"
import { downloadMatchesCsvApi, getMatchDiaryErrorMessage } from "../../services/matches.api"
import SeasonReportDocument from "./SeasonReportDocument"
import styles from "./SeasonReportPage.module.css"

/** `?season=` when it is a year; anything else is the server's own choice. */
const readSeason = (raw: string | null): number | undefined =>
    raw && /^\d{4}$/.test(raw) ? Number(raw) : undefined

export default function SeasonReportPage() {
    const router = useRouter()
    const toast = useToast()
    const asked = readSeason(useSearchParams().get("season"))
    const report = useSeasonReport(asked)
    const features = useMatchFeatures()
    const [downloading, setDownloading] = useState(false)

    const data = report.data
    const season = asked ?? data?.season
    // The year on screen is in the list even when it holds no match.
    const seasons =
        data && season !== undefined
            ? [...new Set([season, ...data.seasons])].sort((a, b) => b - a)
            : []
    const refusal = planErrorPayload(report.error)

    const download = async () => {
        if (downloading || season === undefined) return
        setDownloading(true)
        try {
            const url = URL.createObjectURL(await downloadMatchesCsvApi(season))
            const link = document.createElement("a")
            link.href = url
            link.download = `goatza-matches-${season}.csv`
            document.body.appendChild(link)
            link.click()
            link.remove()
            // Not in this tick: Safari has not read the blob yet.
            setTimeout(() => URL.revokeObjectURL(url), 10_000)
        } catch (err) {
            toast.show({
                title: "Couldn't download your matches",
                message: getMatchDiaryErrorMessage(err),
                variant: "error",
            })
        } finally {
            setDownloading(false)
        }
    }

    return (
        <div className={styles.page}>
            <div data-print-hide="">
                <BackHeader title="Season report" fallback="/matches" />
                {data && !report.isError && (
                    <div className={styles.tools}>
                        {seasons.length > 1 && (
                            <Select
                                size="sm"
                                className={styles.season}
                                aria-label="Season"
                                sheetTitle="Season"
                                value={String(season)}
                                onChange={(value) =>
                                    router.replace(`/matches/report?season=${value}`, {
                                        scroll: false,
                                    })
                                }
                                options={seasons.map((year) => ({
                                    value: String(year),
                                    label: String(year),
                                }))}
                            />
                        )}
                        {data.totals.matches > 0 && (
                            <>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    loading={downloading}
                                    onClick={download}
                                >
                                    Download CSV
                                </Button>
                                <Button
                                    variant="brand"
                                    size="sm"
                                    disabled={report.isPlaceholderData}
                                    onClick={() => window.print()}
                                >
                                    Save as PDF
                                </Button>
                            </>
                        )}
                    </div>
                )}
            </div>

            {refusal ? (
                <div className={styles.calm}>
                    <Icon icon="mdi:lock-outline" width={28} height={28} aria-hidden="true" />
                    <p>{refusal.message}</p>
                    {features.of("report").canUpgrade && (
                        <Button
                            variant="brand"
                            size="sm"
                            onClick={() => features.openUpgrade("report")}
                        >
                            See Pro
                        </Button>
                    )}
                </div>
            ) : report.isError ? (
                <div className={styles.calm} role="alert">
                    <p>{getMatchDiaryErrorMessage(report.error)}</p>
                    <Button variant="outline" size="sm" onClick={() => void report.refetch()}>
                        Try again
                    </Button>
                </div>
            ) : !data ? (
                <div className={styles.loading} aria-busy="true" aria-label="Loading your report">
                    <Skeleton width="60%" height={36} radius="var(--radius-md)" />
                    <Skeleton height={120} radius="var(--radius-lg)" />
                    <Skeleton height={220} radius="var(--radius-lg)" />
                </div>
            ) : data.totals.matches === 0 ? (
                <div className={styles.calm}>
                    <p>No matches logged in {data.season}.</p>
                </div>
            ) : (
                <div
                    className={report.isPlaceholderData ? styles.stale : undefined}
                    aria-busy={report.isPlaceholderData}
                >
                    <SeasonReportDocument report={data} />
                </div>
            )}
        </div>
    )
}
