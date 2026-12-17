"use client"

/**
 * /training/live: the session being trained. A focused screen that keeps the
 * screen awake. Minimize leaves it running (the pill brings it back); Finish
 * checks the ticks, then the finish step; Save lands on the done screen.
 *
 * Only the signed-in user's own session shows (the owner rule in
 * liveSession.store.ts). Without one: "No session in progress".
 */

import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Icon } from "@iconify/react"

import { Button } from "@/shared/components/ui"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { whenHistorySettled } from "@/shared/hooks/useBackToClose"
import { useScreenWakeLock } from "@/shared/hooks/useScreenWakeLock"
import { hasInAppHistory } from "@/shared/hooks/useSmartBack"
import { OverlayPresence } from "@/shared/components/ui/Overlay"

import { useNow } from "../../hooks/useNow"
import { usePrefill, useTrainingCatalog } from "../../hooks/useTraining"
import { useTrainingUnits } from "../../hooks/useTrainingUnits"
import { DEFAULT_CUES, unlockSounds, type CueSettings } from "../../sounds"
import { useLiveSessionStore, useMyLiveSession } from "../../store/liveSession.store"
import { LIVE_LIMITS, type LiveExercise } from "../../store/liveSessionLogic"
import type { ExerciseItem } from "../../types"
import { formatClock, plural } from "../../utils/format"
import { circuitBlocks } from "../../utils/routineItems"
import ExercisePicker from "../ExercisePicker/ExercisePicker"
import SessionDone from "../SessionDone/SessionDone"
import ShareSessionButton from "../TrainingShareSheet/ShareSessionButton"
import TrainingSheet from "../TrainingSheet/TrainingSheet"
import FinishStep, { type FinishResult } from "./FinishStep"
import LiveExerciseCard, { liveRowId } from "./LiveExerciseCard"
import { ExerciseOptionsSheet, HowToSheet, RenameSheet } from "./LiveSheets"
import RestBanner from "./RestBanner"
import styles from "./LiveSession.module.css"

type Ask = "none-ticked" | "some-unticked" | "discard" | null
type Sheet =
    | { kind: "menu" }
    | { kind: "rename" }
    | { kind: "picker" }
    | { kind: "howto"; exercise: LiveExercise }
    | { kind: "options"; exercise: LiveExercise }
    | null

export default function LiveSession() {
    useScreenWakeLock(true)
    const router = useRouter()
    const { show } = useToast()
    const session = useMyLiveSession()
    const store = useLiveSessionStore
    const { data: catalog } = useTrainingCatalog()
    const { units, settings } = useTrainingUnits()
    const cues: CueSettings = useMemo(
        () =>
            settings
                ? { sound: settings.sound, vibration: settings.vibration, voice_countdown: settings.voice_countdown }
                : DEFAULT_CUES,
        [settings]
    )
    const now = useNow(1000, Boolean(session))

    const [sheet, setSheet] = useState<Sheet>(null)
    const [ask, setAsk] = useState<Ask>(null)
    const [finishedAt, setFinishedAt] = useState<number | null>(null)
    const [done, setDone] = useState<FinishResult | null>(null)
    const [removing, setRemoving] = useState<LiveExercise | null>(null)
    // The Finish tap's time, frozen while the "not all ticked" question is open.
    const pendingFinish = useRef<number | null>(null)

    const exerciseIds = useMemo(
        () => [...new Set((session?.exercises ?? []).map((exercise) => exercise.exerciseId))],
        [session?.exercises]
    )
    const prefill = usePrefill(exerciseIds, { enabled: Boolean(session) })

    // After each tick the next-up row comes into view.
    const currentKey = session?.current?.setKey ?? null
    const firstPointer = useRef(true)
    useEffect(() => {
        if (!currentKey) return
        if (firstPointer.current) {
            firstPointer.current = false
            return
        }
        document.getElementById(liveRowId(currentKey))?.scrollIntoView({ block: "center", behavior: "smooth" })
    }, [currentKey])

    if (done) {
        return (
            <SessionDone
                saved={done.saved}
                local={done.local}
                shareSlot={
                    done.saved ? (
                        <ShareSessionButton sessionId={done.saved.session.id} localDate={done.saved.session.local_date} />
                    ) : undefined
                }
            />
        )
    }

    const minimize = () => {
        if (hasInAppHistory()) router.back()
        else router.push("/training")
    }

    if (!session) {
        return (
            <div className={styles.screen}>
                <header className={styles.topBar}>
                    <button type="button" className={styles.iconBtn} aria-label="Back" onClick={minimize}>
                        <Icon icon="mdi:arrow-left" width={24} height={24} />
                    </button>
                    <h1 className={styles.topTitle}>Training</h1>
                    <span className={styles.topSpacer} />
                </header>
                <div className={styles.empty}>
                    <Icon icon="mdi:timer-off-outline" width={36} height={36} aria-hidden="true" />
                    <p>No session in progress</p>
                    <Button
                        leftIcon={<Icon icon="mdi:play" width={20} height={20} />}
                        onClick={() => {
                            unlockSounds()
                            store.getState().startEmpty()
                        }}
                    >
                        Start empty session
                    </Button>
                </div>
            </div>
        )
    }

    if (finishedAt != null) {
        return (
            <FinishStep
                session={session}
                finishedAt={finishedAt}
                onBack={() => setFinishedAt(null)}
                onDone={(result) => {
                    setDone(result)
                    store.getState().clear()
                }}
            />
        )
    }

    const allSets = session.exercises.flatMap((exercise) => exercise.sets)
    const ticked = allSets.filter((set) => set.done).length
    const unticked = allSets.length - ticked

    const onFinish = () => {
        const at = Date.now()
        if (ticked === 0) {
            setAsk("none-ticked")
            return
        }
        if (unticked > 0) {
            pendingFinish.current = at
            setAsk("some-unticked")
            return
        }
        setFinishedAt(at)
    }

    const addPicked = (items: ExerciseItem[]) => {
        const result = store.getState().addExercises(items, settings?.rest_default_seconds ?? 60)
        if (result.message) show({ title: result.message, variant: "error" })
    }

    const elapsed = formatClock((now - session.startedAt) / 1000)

    return (
        <div className={styles.screen}>
            <header className={styles.topBar}>
                <button type="button" className={styles.iconBtn} aria-label="Minimize" onClick={minimize}>
                    <Icon icon="mdi:chevron-down" width={28} height={28} />
                </button>
                <div className={styles.topCentre}>
                    <p className={styles.topName}>{session.name}</p>
                    <p className={styles.clock} aria-label={`Elapsed ${elapsed}`}>
                        {elapsed}
                    </p>
                </div>
                <button type="button" className={styles.iconBtn} aria-label="Session options" onClick={() => setSheet({ kind: "menu" })}>
                    <Icon icon="mdi:dots-horizontal" width={24} height={24} />
                </button>
                <Button size="sm" onClick={onFinish}>
                    Finish
                </Button>
            </header>

            <div className={styles.body}>
                {session.exercises.length === 0 && (
                    <div className={styles.emptyInline}>
                        <p>Add the first exercise to start logging.</p>
                    </div>
                )}

                {circuitBlocks(session.exercises).map((block, index) => {
                    const cards = block.items.map((exercise) => (
                        <LiveExerciseCard
                            key={exercise.key}
                            exercise={exercise}
                            current={session.current}
                            timer={session.timer}
                            last={prefill.data?.items[exercise.exerciseId]?.last?.sets ?? null}
                            catalog={catalog}
                            units={units}
                            cues={cues}
                            onOpenHowTo={() => setSheet({ kind: "howto", exercise })}
                            onOpenOptions={() => setSheet({ kind: "options", exercise })}
                        />
                    ))
                    if (block.group == null) return cards
                    const rounds = Math.max(
                        ...block.items.map((exercise) => Math.ceil(exercise.sets.length / (exercise.perSide ? 2 : 1)))
                    )
                    return (
                        <section key={`circuit-${index}`} className={styles.circuit} aria-label={`Circuit, ${rounds} rounds`}>
                            <p className={styles.circuitLabel}>
                                <Icon icon="mdi:sync" width={16} height={16} aria-hidden="true" />
                                Circuit · {rounds} {plural(rounds, "round")}
                            </p>
                            {cards}
                        </section>
                    )
                })}

                <Button
                    variant="outline"
                    fullWidth
                    leftIcon={<Icon icon="mdi:plus" width={20} height={20} />}
                    disabled={session.exercises.length >= LIVE_LIMITS.exercises}
                    onClick={() => setSheet({ kind: "picker" })}
                >
                    Add exercise
                </Button>
            </div>

            <RestBanner rest={session.rest} cues={cues} />

            <OverlayPresence>
                {sheet?.kind === "menu" && (
                    <TrainingSheet title="Session" onClose={() => setSheet(null)}>
                        {(close) => (
                            <div className={styles.menu}>
                                <button
                                    type="button"
                                    className={styles.menuItem}
                                    onClick={() => {
                                        close()
                                        whenHistorySettled(() => setSheet({ kind: "rename" }))
                                    }}
                                >
                                    <Icon icon="mdi:pencil-outline" width={20} height={20} aria-hidden="true" />
                                    Rename
                                </button>
                                <button
                                    type="button"
                                    className={styles.menuItem}
                                    data-tone="danger"
                                    onClick={() => {
                                        close()
                                        whenHistorySettled(() => setAsk("discard"))
                                    }}
                                >
                                    <Icon icon="mdi:delete-outline" width={20} height={20} aria-hidden="true" />
                                    Discard session
                                </button>
                            </div>
                        )}
                    </TrainingSheet>
                )}
            </OverlayPresence>
            <OverlayPresence>
                {sheet?.kind === "rename" && <RenameSheet name={session.name} onClose={() => setSheet(null)} />}
            </OverlayPresence>
            <OverlayPresence>
                {sheet?.kind === "picker" && (
                    <ExercisePicker
                        room={LIVE_LIMITS.exercises - session.exercises.length}
                        max={LIVE_LIMITS.exercises}
                        onPick={addPicked}
                        onClose={() => setSheet(null)}
                    />
                )}
            </OverlayPresence>
            <OverlayPresence>
                {sheet?.kind === "howto" && (
                    <HowToSheet exerciseId={sheet.exercise.exerciseId} name={sheet.exercise.name} onClose={() => setSheet(null)} />
                )}
            </OverlayPresence>
            <OverlayPresence>
                {sheet?.kind === "options" && (
                    <ExerciseOptionsSheet
                        exercise={session.exercises.find((row) => row.key === sheet.exercise.key) ?? sheet.exercise}
                        onClose={() => setSheet(null)}
                        onRemove={() => {
                            const exercise = sheet.exercise
                            whenHistorySettled(() => setRemoving(exercise))
                        }}
                    />
                )}
            </OverlayPresence>

            <ConfirmDialog
                open={removing !== null}
                title={`Remove ${removing?.name ?? "this exercise"}?`}
                message="Its sets in this session go with it."
                confirmLabel="Remove"
                cancelLabel="Keep it"
                tone="danger"
                onConfirm={() => {
                    if (removing) store.getState().removeExercise(removing.key)
                    setRemoving(null)
                }}
                onCancel={() => setRemoving(null)}
            />

            <ConfirmDialog
                open={ask === "none-ticked"}
                title="Nothing to save yet"
                message="Tick at least one set to save this session."
                confirmLabel="Discard session"
                cancelLabel="Keep going"
                tone="danger"
                onConfirm={() => {
                    setAsk(null)
                    store.getState().discard()
                    router.replace("/training")
                }}
                onCancel={() => setAsk(null)}
            />

            <ConfirmDialog
                open={ask === "some-unticked"}
                title={`${unticked} ${plural(unticked, "set")} ${unticked === 1 ? "isn't" : "aren't"} ticked`}
                message="Only ticked sets are saved."
                confirmLabel="Finish"
                cancelLabel="Keep going"
                onConfirm={() => {
                    setAsk(null)
                    setFinishedAt(pendingFinish.current ?? Date.now())
                }}
                onCancel={() => setAsk(null)}
            />

            <ConfirmDialog
                open={ask === "discard"}
                title="Discard this session?"
                message="Nothing will be saved."
                confirmLabel="Discard"
                cancelLabel="Keep going"
                tone="danger"
                onConfirm={() => {
                    setAsk(null)
                    store.getState().discard()
                    router.replace("/training")
                }}
                onCancel={() => setAsk(null)}
            />
        </div>
    )
}
