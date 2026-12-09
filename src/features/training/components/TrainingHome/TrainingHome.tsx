"use client"

/**
 * /training: the player's training home.
 *
 * One column; from 1024px the week card moves to a sticky 360px rail. Top to
 * bottom: the outbox banner (sessions waiting to sync), the setup card until
 * they've onboarded, the week + streak, the challenge card (while there is a
 * running challenge for them), the badges card, start or resume a session,
 * "Your program" (while following one), My routines, Goatza routines,
 * Programs (a rail, only while not following one), the library, Recent. The
 * challenge and badges cards follow the week card into the rail. With no
 * programs at all, neither program block shows.
 *
 * `/training/home` never creates a settings row, so a first visit costs
 * nothing; settings are read only once the player has set up (they exist then).
 */

import Link from "next/link"
import { useRouter } from "next/navigation"
import type { ReactNode } from "react"
import { Icon } from "@iconify/react"

import { BackHeader, Button } from "@/shared/components/ui"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import BadgesHomeCard from "@/features/badges/components/BadgesHomeCard/BadgesHomeCard"
import ChallengeHomeCard from "@/features/badges/components/ChallengeHomeCard/ChallengeHomeCard"

import {
    useTrainingCatalog,
    useTrainingHome,
    useTrainingSettings,
    useUpdateTrainingSettings,
} from "../../hooks/useTraining"
import { useTrainingUpgrade } from "../../hooks/useTrainingUpgrade"
import { DEFAULT_UNITS, type Units } from "../../types"
import { todayIn, trainingTimeZone } from "../../utils/localDate"
import { RetryState } from "../Controls/Controls"
import ProgramCard from "../ProgramCard/ProgramCard"
import ProgramHomeCard from "../ProgramCard/ProgramHomeCard"
import RoutineCard from "../RoutineCard/RoutineCard"
import SessionRow from "../SessionRow/SessionRow"
import WeekStreakCard from "../WeekStreakCard/WeekStreakCard"
import styles from "./TrainingHome.module.css"

export default function TrainingHome({
    outboxSlot,
    startSlot,
}: {
    /** Stage 2: "{n} sessions waiting to sync". */
    outboxSlot?: ReactNode
    /** Stage 2: start, log a past session, or resume. */
    startSlot?: ReactNode
} = {}) {
    const router = useRouter()
    const { show } = useToast()
    const upgrade = useTrainingUpgrade()

    const homeQuery = useTrainingHome()
    const catalogQuery = useTrainingCatalog()
    const home = homeQuery.data
    const settingsQuery = useTrainingSettings({ enabled: Boolean(home?.onboarded) })
    const skipSetup = useUpdateTrainingSettings()

    const settings = settingsQuery.data
    const tz = trainingTimeZone(settings)
    const today = todayIn(tz)
    const units: Units = settings
        ? { units_weight: settings.units_weight, units_distance: settings.units_distance }
        : DEFAULT_UNITS

    const limits = catalogQuery.data?.limits.routines

    const onNewRoutine = () => {
        if (limits) {
            if (limits.limit !== null && limits.used >= limits.limit && limits.limit < limits.ceiling) {
                upgrade("routines")
                return
            }
            if (limits.used >= limits.ceiling) {
                show({ title: `You can have up to ${limits.ceiling} routines.`, variant: "info" })
                return
            }
        }
        router.push("/training/routines/new")
    }

    const header = (
        <div className={styles.headerRow}>
            <BackHeader title="Training" fallback="/home" />
            <div className={styles.headerActions}>
                <Link href="/training/history" className={styles.iconBtn} aria-label="History">
                    <Icon icon="mdi:history" width={22} height={22} />
                </Link>
                <Link href="/settings/training" className={styles.iconBtn} aria-label="Training settings">
                    <Icon icon="mdi:cog-outline" width={22} height={22} />
                </Link>
            </div>
        </div>
    )

    if (homeQuery.error && !home) {
        return (
            <div className={styles.page}>
                {header}
                <div className={styles.layout}>
                    <RetryState message="Couldn't load your training." onRetry={() => void homeQuery.refetch()} />
                </div>
            </div>
        )
    }

    if (!home) {
        return (
            <div className={`${styles.page} ${styles.withRail}`} aria-busy="true">
                {header}
                <div className={styles.layout}>
                    <div className={styles.content}>
                        <span className={styles.skeleton} data-size="week" />
                        <span className={styles.skeleton} data-size="row" />
                        <span className={styles.skeleton} data-size="row" />
                        <span className={styles.skeleton} data-size="row" />
                    </div>
                </div>
            </div>
        )
    }

    const week = <WeekStreakCard streak={home.streak} today={today} />
    // Its own query: an error there hides the card, never the home.
    const badges = <BadgesHomeCard />
    // From the home payload; null (none, or the server's read failed) draws nothing.
    const challenge = home.challenge ? <ChallengeHomeCard challenge={home.challenge} /> : null

    return (
        <div className={`${styles.page} ${styles.withRail}`}>
            {header}
            <div className={styles.layout}>
                <div className={styles.content}>
                    {outboxSlot}

                    {!home.onboarded && (
                        <section className={styles.setupCard}>
                            <Icon icon="mdi:arm-flex" width={28} height={28} className={styles.setupIcon} aria-hidden="true" />
                            <div className={styles.setupText}>
                                <h2 className={styles.setupTitle}>Set up your training</h2>
                                <p className={styles.setupBody}>
                                    Tell us your goals and where you train. We&apos;ll suggest routines that fit.
                                </p>
                                <div className={styles.setupActions}>
                                    <Button variant="brand" size="sm" as="a" href="/training/setup">
                                        Set up
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        loading={skipSetup.isPending}
                                        onClick={() => skipSetup.mutate({ onboarded: true })}
                                    >
                                        Skip
                                    </Button>
                                </div>
                            </div>
                        </section>
                    )}

                    <div className={styles.weekInline}>{week}</div>
                    {challenge && <div className={styles.weekInline}>{challenge}</div>}
                    <div className={styles.weekInline}>{badges}</div>

                    {startSlot}

                    {home.program && <ProgramHomeCard program={home.program} />}

                    <section className={styles.section} aria-labelledby="home-mine">
                        <div className={styles.sectionHead}>
                            <h2 className={styles.sectionTitle} id="home-mine">
                                My routines
                                {limits && (
                                    <span className={styles.count}>
                                        {limits.limit !== null ? `${limits.used} of ${limits.limit}` : limits.used}
                                    </span>
                                )}
                            </h2>
                            <Button variant="outline" size="sm" leftIcon={<Icon icon="mdi:plus" width={18} height={18} aria-hidden="true" />} onClick={onNewRoutine}>
                                New
                            </Button>
                        </div>
                        {home.mine.length > 0 ? (
                            <div className={styles.list}>
                                {home.mine.map((routine) => (
                                    <RoutineCard key={routine.id} routine={routine} />
                                ))}
                            </div>
                        ) : (
                            <p className={styles.empty}>
                                No routines yet. Build one from the library, or save a Goatza routine.
                            </p>
                        )}
                    </section>

                    {home.suggested.length > 0 && (
                        <section className={styles.section} aria-labelledby="home-goatza">
                            <div className={styles.sectionHead}>
                                <h2 className={styles.sectionTitle} id="home-goatza">
                                    Goatza routines
                                </h2>
                            </div>
                            <div className={styles.rail} role="list">
                                {home.suggested.map((routine) => (
                                    <div role="listitem" key={routine.id} className={styles.railItem}>
                                        <RoutineCard routine={routine} variant="rail" />
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}

                    {!home.program && home.programs_suggested.length > 0 && (
                        <section className={styles.section} aria-labelledby="home-programs">
                            <div className={styles.sectionHead}>
                                <h2 className={styles.sectionTitle} id="home-programs">
                                    Programs
                                </h2>
                                <Link href="/training/programs" className={styles.seeAll}>
                                    See all
                                </Link>
                            </div>
                            <div className={styles.rail} role="list">
                                {home.programs_suggested.map((program) => (
                                    <div role="listitem" key={program.id} className={styles.railItem}>
                                        <ProgramCard program={program} catalog={catalogQuery.data} variant="rail" />
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}

                    <Link href="/training/library" className={styles.libraryCard}>
                        <span className={styles.libraryIcon} aria-hidden="true">
                            <Icon icon="mdi:soccer-field" width={26} height={26} />
                        </span>
                        <span className={styles.libraryText}>
                            <span className={styles.libraryTitle}>Drills &amp; exercises</span>
                            <span className={styles.libraryBody}>Browse drills for your sport, or make your own.</span>
                        </span>
                        <Icon icon="mdi:chevron-right" width={22} height={22} className={styles.chevron} aria-hidden="true" />
                    </Link>

                    <section className={styles.section} aria-labelledby="home-recent">
                        <div className={styles.sectionHead}>
                            <h2 className={styles.sectionTitle} id="home-recent">
                                Recent
                            </h2>
                            {home.recent.length > 0 && (
                                <Link href="/training/history" className={styles.seeAll}>
                                    See all
                                </Link>
                            )}
                        </div>
                        {home.recent.length > 0 ? (
                            <div className={styles.rows}>
                                {home.recent.slice(0, 3).map((session) => (
                                    <SessionRow key={session.id} session={session} today={today} units={units} />
                                ))}
                            </div>
                        ) : (
                            <p className={styles.empty}>Your sessions will show here.</p>
                        )}
                    </section>
                </div>

                <aside className={styles.railColumn} aria-label="This week">
                    <div className={styles.railStack}>
                        {week}
                        {challenge}
                        {badges}
                    </div>
                </aside>
            </div>
        </div>
    )
}
