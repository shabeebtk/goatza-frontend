"use client"

/**
 * "Session saved": where a finished session lands. A live session ends here,
 * and so does Stage 3's "Log a past session". The big numbers, the badges the
 * save earned, the program day it trained (ProgramDoneCard), the challenges it
 * counted towards (SessionChallenges), new bests, the week, a slot for
 * sharing, and (while the player keeps training off their profile) a small
 * card to turn it on.
 *
 * `saved` is the server's answer. Without one the session is safe on this
 * phone and will sync by itself; the numbers are then computed here.
 */

import { useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Icon } from "@iconify/react"

import { Button } from "@/shared/components/ui"
import BadgesEarnedCard from "@/features/badges/components/BadgesEarnedCard/BadgesEarnedCard"
import SessionChallenges from "@/features/badges/components/SessionChallenges/SessionChallenges"

import { useUpdateTrainingSettings } from "../../hooks/useTraining"
import { useTrainingUnits } from "../../hooks/useTrainingUnits"
import type { NewPB, SessionSaved, Stats } from "../../types"
import { formatDuration, formatHighlight, formatPbValue, formatRelativeDay } from "../../utils/format"
import { formatNumber } from "../../utils/units"
import WeekStreakCard from "../WeekStreakCard/WeekStreakCard"
import ProgramDoneCard from "./ProgramDoneCard"
import styles from "./SessionDone.module.css"

const PROFILE_CARD_KEY = "goatza:training:profile-card-dismissed"

const readDismissed = () => {
    try {
        return typeof window !== "undefined" && window.localStorage.getItem(PROFILE_CARD_KEY) === "1"
    } catch {
        return false
    }
}

export type LocalSummary = {
    name: string
    localDate: string
    durationSeconds: number
    stats: Stats
}

export default function SessionDone({
    saved,
    local,
    shareSlot,
    onDone,
}: {
    saved: SessionSaved | null
    local: LocalSummary | null
    /** Share: only passed once the server has the session (the card is read from it). */
    shareSlot?: ReactNode
    onDone?: () => void
}) {
    const router = useRouter()
    const { units, today, settings } = useTrainingUnits()
    const updateSettings = useUpdateTrainingSettings({ silent: true })
    const [dismissed, setDismissed] = useState(readDismissed)

    const session = saved?.session
    const name = session?.name ?? local?.name ?? "Training session"
    const localDate = session?.local_date ?? local?.localDate ?? today
    const duration = session?.duration_seconds ?? local?.durationSeconds ?? 0
    const stats = session?.stats ?? local?.stats
    const highlight = formatHighlight(stats?.highlight, units)
    const newPbs: NewPB[] = saved?.new_pbs ?? []
    // Only from the server's answer: an offline save shows no badge card (they
    // arrive with the sync, as a notification and as "New" on /badges).
    const newBadges = saved?.new_badges ?? []
    // The same: the challenges this save counted towards (none offline).
    const challenges = saved?.challenges ?? []

    const showProfileCard = Boolean(settings) && settings?.show_on_profile === false && !dismissed

    const dismiss = () => {
        setDismissed(true)
        try {
            window.localStorage.setItem(PROFILE_CARD_KEY, "1")
        } catch {
            // Private mode: it only stays hidden for this visit.
        }
    }

    return (
        <div className={styles.screen}>
            <div className={styles.body}>
                <div className={styles.hero}>
                    <span className={styles.check} aria-hidden="true">
                        <Icon icon={saved ? "mdi:check-bold" : "mdi:cellphone-check"} width={32} height={32} />
                    </span>
                    <h1 className={styles.title}>{saved ? "Session saved" : "Saved on this phone"}</h1>
                    <p className={styles.sub}>
                        {name} · {formatRelativeDay(localDate, today)}
                    </p>
                    {!saved && <p className={styles.note}>It will sync automatically.</p>}
                </div>

                <dl className={styles.numbers}>
                    <div className={styles.number}>
                        <dt>Time</dt>
                        <dd>{formatDuration(duration)}</dd>
                    </div>
                    <div className={styles.number}>
                        <dt>Sets</dt>
                        <dd>{formatNumber(stats?.sets ?? 0)}</dd>
                    </div>
                    {highlight && (
                        <div className={styles.number} data-wide="">
                            <dt>Highlight</dt>
                            <dd>{highlight}</dd>
                        </div>
                    )}
                </dl>

                {newBadges.length > 0 && <BadgesEarnedCard badges={newBadges} />}

                {saved?.program && <ProgramDoneCard program={saved.program} />}

                {challenges.length > 0 && <SessionChallenges challenges={challenges} />}

                {newPbs.length > 0 && (
                    <section className={styles.section} aria-labelledby="done-pbs">
                        <h2 id="done-pbs" className={styles.sectionTitle}>
                            <Icon icon="mdi:trophy" width={20} height={20} aria-hidden="true" /> New bests
                        </h2>
                        <ul className={styles.pbs}>
                            {newPbs.map((pb, i) => (
                                <li key={`${pb.exercise_id ?? pb.exercise_name}-${pb.metric}-${i}`} className={styles.pb}>
                                    <span className={styles.pbMain}>
                                        {pb.exercise_name} · {pb.label} · <strong>{formatPbValue(pb, units)}</strong>
                                    </span>
                                    {pb.previous != null && (
                                        <span className={styles.pbWas}>was {formatPbValue({ ...pb, value: pb.previous }, units)}</span>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                {saved && <WeekStreakCard streak={saved.streak} today={today} compact />}

                {shareSlot}

                {showProfileCard && (
                    <section className={styles.profileCard}>
                        <div className={styles.profileText}>
                            <p className={styles.profileTitle}>Show your training on your profile</p>
                            <p className={styles.profileSub}>Your week and totals, never your notes.</p>
                        </div>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={false}
                            aria-label="Show your training on your profile"
                            className={styles.switch}
                            disabled={updateSettings.isPending}
                            onClick={() => updateSettings.mutate({ show_on_profile: true })}
                        >
                            <span className={styles.knob} />
                        </button>
                        <button type="button" className={styles.notNow} onClick={dismiss}>
                            Not now
                        </button>
                    </section>
                )}
            </div>

            <footer className={styles.footer}>
                <Button fullWidth size="lg" onClick={() => (onDone ? onDone() : router.replace("/training"))}>
                    Done
                </Button>
            </footer>
        </div>
    )
}
