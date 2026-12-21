"use client"

/**
 * The log form itself. See MatchEntrySheet for the shell around it.
 *
 * Two parts. The quick section is what nine players in ten fill in: the day, the
 * team, the opponent, the score, my goals and my assists. Everything else is
 * under "More details", closed until somebody opens it, and then open the next
 * time too.
 *
 * NOTHING TYPED HERE IS LOST. A draft is kept while typing (DraftKeeper), and a
 * save that gets no answer goes into the outbox on this phone and is sent later,
 * under the same `client_ref`, so it can never be logged twice. Only a save the
 * server REFUSED keeps the sheet open, with the server's own sentence.
 */

import { useEffect, useRef, useState, type RefObject } from "react"
import {
    Controller,
    FormProvider,
    useForm,
    useWatch,
    type Resolver,
    type SubmitErrorHandler,
    type SubmitHandler,
} from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useQueryClient } from "@tanstack/react-query"
import { Icon } from "@iconify/react"

import { useUserCareer } from "@/features/career/hooks/useCareerQueries"
import type { Sport, UserSport } from "@/features/profile/services/sports.api"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import {
    BackdropTransition,
    SheetTransition,
    useOverlayExiting,
} from "@/shared/components/ui/Overlay"
import Portal from "@/shared/components/ui/Portal/Portal"
import Select from "@/shared/components/ui/Select/Select"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { useFocusedFieldVisible } from "@/shared/hooks/useFocusedFieldVisible"
import { useAuthStore } from "@/store/auth.store"

import { newClientRef } from "../../clientRef"
import {
    matchDiaryKeys,
    useCreateMatch,
    useMatchStatFields,
    useUpdateMatch,
} from "../../hooks/useMatchDiary"
import { useMatchFeatures } from "../../hooks/useMatchFeatures"
import {
    fetchMatchApi,
    getMatchDiaryErrorMessage,
    isNoAnswer,
    toCreateMatchPayload,
    toUpdateMatchPayload,
    type MatchPhotoPayload,
} from "../../services/matches.api"
import { readDetailsOpen, writeDetailsOpen } from "../../store/detailsOpen"
import { useMatchShareStore } from "../../store/matchShare.store"
import { NEW_MATCH, clearDraft, readDraft } from "../../store/matchDraft"
import { useMatchOutboxStore, type MatchOutboxItem } from "../../store/matchOutbox.store"
import {
    DEFAULT_MATCH_FORMAT,
    DEFAULT_MATCH_TYPE,
    GOALS_AND_ASSISTS_OVER_SCORE_MESSAGE,
    GOALS_OVER_SCORE_MESSAGE,
    emptyMatchEntryForm,
    isScoreSet,
    makeMatchEntryFormSchema,
    matchEntryToForm,
    myAssistsOf,
    myGoalsOf,
    todayIso,
    upcomingMatchToForm,
    type MatchEntry,
    type MatchEntryFormValues,
    type MatchResult,
    type MatchStatField,
    type MatchStatFieldList,
    type MatchStatus,
    type UpcomingMatch,
} from "../../types"
import DateField from "./DateField"
import { NO_SPORT_HINTS, type DiaryHints } from "./diaryHints"
import DraftKeeper from "./DraftKeeper"
import { Field, FieldError } from "./fields"
import {
    PLAYED_ONLY_BLANK,
    assistsFieldOf,
    goalsFieldOf,
    sameFormValues,
    splitStats,
    statCaps,
    teamChoices,
} from "./formLogic"
import MatchUpField, { MATCH_UP_FIELD } from "./MatchUpField"
import MoreDetails from "./MoreDetails"
import StatRows from "./StatRows"
import { useMatchPhotos } from "./useMatchPhotos"
import styles from "./MatchEntrySheet.module.css"

/** Won / Drawn / Lost, for a sport that keeps no score. `na` is "not set". */
const RESULT_CHOICES: { value: MatchResult; label: string }[] = [
    { value: "win", label: "Won" },
    { value: "draw", label: "Drawn" },
    { value: "loss", label: "Lost" },
]

/** The note under the quick stats that says why their + stopped (one sheet at a time). */
const STAT_LIMIT_NOTE_ID = "match-stat-limit-note"

/** Top of the form down, so a failed save goes to the FIRST problem. */
const QUICK_FIELDS = [
    "date",
    "kickoff_time",
    "sport",
    "career_entry",
    "team_name",
    "opponent_name",
    "team_score",
    "opponent_score",
    "team_penalties",
    "opponent_penalties",
    "result",
] as const satisfies readonly (keyof MatchEntryFormValues)[]

const DETAIL_FIELDS = [
    "stats",
    "competition_name",
    "venue",
    "minutes_played",
    "self_rating",
    "notes",
    "video_url",
    "goals",
] as const satisfies readonly (keyof MatchEntryFormValues)[]

/**
 * Where an error is shown, when it isn't under its own name. The names and the
 * score are all in the match-up card, and the names are typed inside a picker
 * that is closed by then: so a failed save goes to the card, never to an input
 * that isn't on screen.
 */
const SHOWN_UNDER: Partial<Record<keyof MatchEntryFormValues, string>> = {
    career_entry: MATCH_UP_FIELD,
    team_name: MATCH_UP_FIELD,
    opponent_name: MATCH_UP_FIELD,
    team_score: MATCH_UP_FIELD,
    opponent_score: MATCH_UP_FIELD,
    opponent_penalties: "team_penalties",
}

/** The heading, for the loading shell and the form alike. Follows the status. */
export const sheetTitle = ({
    isEdit,
    openedAsFixture,
    status,
}: {
    isEdit: boolean
    openedAsFixture: boolean
    status: MatchStatus
}): string => {
    if (!isEdit) return "Log a match"
    if (!openedAsFixture) return "Edit match"
    return status === "played" ? "Add result" : "Edit fixture"
}

const photoPayload = (entry: MatchEntry | null): MatchPhotoPayload[] =>
    (entry?.photos ?? []).map(({ url, public_id }) => ({ url, public_id }))

const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false

export default function MatchEntryForm({
    entry,
    fixture,
    startPlayed,
    queued,
    sports,
    mySports,
    hints,
    closeSheet,
    interceptBackRef,
}: {
    entry: MatchEntry | null
    fixture: UpcomingMatch | null
    startPlayed: boolean
    /** This same match, still waiting on the phone: newer than `entry`. */
    queued: MatchOutboxItem | null
    sports: Sport[]
    mySports: UserSport[]
    hints: DiaryHints
    /** Close through the sheet's history entry. Never unmount it directly. */
    closeSheet: () => void
    interceptBackRef: RefObject<(() => boolean) | null>
}) {
    const toast = useToast()
    const qc = useQueryClient()
    const exiting = useOverlayExiting()
    const features = useMatchFeatures()
    const userId = useAuthStore((s) => s.user?.id ?? "")

    const existingId =
        entry?.id ?? fixture?.id ?? (queued?.kind === "update" ? queued.id : null)
    const isEdit = existingId !== null
    /** True when the sheet was OPENED on a fixture, not when it now shows one. */
    const openedAsFixture = entry ? entry.status === "scheduled" : fixture !== null

    // ── Defaults ──────────────────────────────────────────────

    // The player's own sports; the whole catalog only for somebody who has not
    // added any yet, so the form is usable rather than stuck.
    const sportOptions = mySports.length
        ? mySports.map((userSport) => userSport.sport)
        : sports.map((sport) => ({ id: sport.id, name: sport.name }))

    /**
     * The player's main position for a sport, as an ID. A NAME match on purpose:
     * `UserSport` records names, and only the master catalog has the ids.
     */
    const positionIdFor = (sportId: string): string => {
        const positions = mySports.find((item) => item.sport.id === sportId)?.positions
        const name = positions?.find((p) => p.is_primary)?.position ?? positions?.[0]?.position
        if (!name) return ""
        return (
            sports
                .find((sport) => sport.id === sportId)
                ?.positions.find((position) => position.name === name)?.id ?? ""
        )
    }

    /** What the last match in this sport says about the next one. */
    const sportDefaults = (sportId: string) => {
        const recent = hints.bySport[sportId] ?? NO_SPORT_HINTS
        const team = recent.teams[0]
        return {
            match_type: recent.matchType ?? DEFAULT_MATCH_TYPE,
            match_format: recent.matchFormat ?? DEFAULT_MATCH_FORMAT,
            position: positionIdFor(sportId),
            career_entry: team?.careerEntry ?? "",
            team_name: team && !team.careerEntry ? team.name : "",
        }
    }

    /** Worked out once: these are what the form is measured against. */
    const [{ clean, opening, initial, draft, target }] = useState(() => {
        const primarySportId =
            mySports.find((userSport) => userSport.is_primary)?.sport.id ??
            mySports[0]?.sport.id ??
            sports[0]?.id ??
            ""

        const saved = queued
            ? queued.form
            : entry
                ? matchEntryToForm(entry)
                : fixture
                    ? upcomingMatchToForm(fixture)
                    : emptyMatchEntryForm({
                        date: todayIso(),
                        sport: primarySportId,
                        ...sportDefaults(primarySportId),
                    })

        const draftTarget = queued?.id ?? existingId ?? NEW_MATCH
        const kept = readDraft(userId, draftTarget, saved)
        const status = startPlayed ? "played" : saved.status
        // Defaults, not edits, so they are not in `clean`: closing without touching
        // anything asks nothing. A fixture scheduled without a position gets the
        // player's main one, as a new log does. A played match with none, and a
        // match waiting on this phone, are what the player said.
        const defaults: MatchEntryFormValues = {
            ...saved,
            status,
            position:
                saved.position ||
                (openedAsFixture && !queued ? positionIdFor(saved.sport) : ""),
        }
        return {
            clean: saved,
            /** What the sheet shows before anybody has typed. */
            opening: defaults,
            initial: kept
                ? { ...kept.values, status: startPlayed ? "played" : kept.values.status }
                : defaults,
            draft: kept,
            target: draftTarget,
        }
    })

    const [clientRef, setClientRef] = useState(() =>
        isEdit
            ? null
            : queued?.kind === "create"
                ? queued.id
                : (draft?.clientRef ?? newClientRef())
    )
    const [restored, setRestored] = useState(draft !== null)

    // ── Form ──────────────────────────────────────────────────

    /**
     * The rules depend on the sport being logged (does it keep a score, which
     * stat is Goals), so the schema is built when it is asked, from the catalog
     * that is cached for the sport in the form.
     */
    const resolver: Resolver<MatchEntryFormValues> = (values, context, options) => {
        const catalog = qc.getQueryData<MatchStatFieldList>(
            matchDiaryKeys.statFields(values.sport)
        )
        const schema = makeMatchEntryFormSchema({
            isExistingFixture: isEdit,
            scoreRequired: catalog?.score_required,
            goalsFieldId: goalsFieldOf(catalog?.results)?.id,
            assistsFieldId: assistsFieldOf(catalog?.results)?.id,
        })
        return (zodResolver(schema) as Resolver<MatchEntryFormValues>)(values, context, options)
    }

    const form = useForm<MatchEntryFormValues>({
        resolver,
        defaultValues: initial,
        // The sheet scrolls and focuses by itself, so custom controls and plain
        // inputs behave the same way.
        shouldFocusError: false,
    })
    const {
        register,
        control,
        handleSubmit,
        getValues,
        setValue,
        formState: { errors, isSubmitting },
    } = form

    const [
        status,
        sportId,
        date,
        result,
        careerEntryId,
        teamName,
        teamScore,
        opponentScore,
        stats,
    ] = useWatch({
        control,
        name: [
            "status",
            "sport",
            "date",
            "result",
            "career_entry",
            "team_name",
            "team_score",
            "opponent_score",
            "stats",
        ],
    })

    const isFixture = status === "scheduled"
    const title = sheetTitle({ isEdit, openedAsFixture, status })

    // ── Data the form renders from ────────────────────────────

    const statFieldsQuery = useMatchStatFields(sportId)
    const catalog = statFieldsQuery.data?.results
    // Until the catalog says otherwise, a match has a score.
    const scored = statFieldsQuery.data?.score_required ?? true
    const { quick: quickStats, more: moreStats } = splitStats(catalog ?? [], scored)
    const goalsField = goalsFieldOf(catalog)
    const assistsField = assistsFieldOf(catalog)
    const myGoals = myGoalsOf({ stats }, goalsField?.id)
    const myAssists = myAssistsOf({ stats }, assistsField?.id)
    // Goals and Assists share the team's score only when the sport has both.
    const hasBoth = Boolean(goalsField && assistsField)

    const scoreSet = isScoreSet({ team_score: teamScore, opponent_score: opponentScore })
    const goalsOverScore = scoreSet && myGoals > Number(teamScore)
    // One message, never both: the goals rule first, as on the server.
    const goalsAndAssistsOverScore =
        scoreSet && hasBoth && !goalsOverScore && myGoals + myAssists > Number(teamScore)
    const caps = statCaps({
        teamScore: scored && scoreSet ? Number(teamScore) : null,
        goals: myGoals,
        assists: myAssists,
        hasBoth,
    })
    const capFor = (field: MatchStatField): number | undefined =>
        field.id === goalsField?.id
            ? caps.goals
            : field.id === assistsField?.id
                ? caps.assists
                : undefined
    // "That's all 3 of your team's goals." once the + buttons have used them up.
    const statsUsed = myGoals + (hasBoth ? myAssists : 0)
    const usedAllGoals =
        scored && scoreSet && Number(teamScore) >= 1 && statsUsed === Number(teamScore)
    const needsScore = !isFixture && scored && !scoreSet

    const careerQuery = useUserCareer(userId)
    const stints = careerQuery.data?.results ?? []
    const teams = teamChoices((hints.bySport[sportId] ?? NO_SPORT_HINTS).teams, stints, {
        sportId,
        date,
    })
    // A club this match is already linked to is always on offer, however old.
    if (careerEntryId && !teams.some((team) => team.careerEntry === careerEntryId)) {
        const linked = [entry?.career_entry, fixture?.career_entry, ...stints].find(
            (stint) => stint?.id === careerEntryId
        )
        if (linked) teams.unshift({ careerEntry: careerEntryId, name: linked.organization_name })
    }
    const teamLabel = careerEntryId
        ? (teams.find((team) => team.careerEntry === careerEntryId)?.name ?? "")
        : teamName.trim()

    /**
     * Stats the player logged that the catalog no longer lists, because an admin
     * retired one. The server refuses an inactive field by name, so they are
     * dropped on save, and this is what lets the sheet say so.
     */
    const retiredStats = catalog
        ? stats.filter(
            (stat) =>
                stat.value.trim() && !catalog.some((field) => field.id === stat.stat_field_id)
        )
        : []

    // ── Photos ────────────────────────────────────────────────

    const [savedPhotos] = useState(() => photoPayload(entry))
    const [openingPhotos] = useState(() => queued?.payload.photos ?? savedPhotos)
    const photos = useMatchPhotos({
        saved: savedPhotos,
        clean: openingPhotos,
        start: draft?.photos ?? openingPhotos,
        limit: features.photoLimit,
    })

    // ── Local UI state ────────────────────────────────────────

    const [detailsOpen, setDetailsOpen] = useState(
        () => readDetailsOpen() || (isEdit && !openedAsFixture)
    )
    const [confirmingClose, setConfirmingClose] = useState(false)
    const [waitingForPhotos, setWaitingForPhotos] = useState(false)
    /** The server's own words, kept on screen: a toast is gone in four seconds. */
    const [submitError, setSubmitError] = useState<string | null>(null)

    const sheetRef = useRef<HTMLDivElement | null>(null)
    const bodyRef = useRef<HTMLDivElement | null>(null)
    /** Saved or discarded: the draft is gone and must not be written again. */
    const doneRef = useRef(false)

    // The keyboard shrinks the sheet but not the body's scroll offset, so the
    // field just tapped can end up under the footer: keep it in view.
    useFocusedFieldVisible(bodyRef)

    // Focus goes to the DIALOG, not into a field: the fast path is mostly taps,
    // and a focused input would open the keyboard over it.
    useEffect(() => {
        sheetRef.current?.focus({ preventScroll: true })
    }, [])

    const createMatch = useCreateMatch()
    const updateMatch = useUpdateMatch()
    const saving = isSubmitting || createMatch.isPending || updateMatch.isPending

    // ── Closing ───────────────────────────────────────────────

    const dropDraft = () => {
        doneRef.current = true
        clearDraft(userId, target)
    }

    /**
     * Whether closing would throw anything away. Compared by value rather than
     * asked of the form, because "Add result" opens it already changed, and a
     * restored draft IS what there is to lose.
     */
    const hasUnsavedChanges = () => {
        if (photos.touched) return true
        const values = getValues()
        // The last one is "Add result" switched back to Upcoming.
        return ![clean, opening, { ...opening, status: clean.status }].some((untouched) =>
            sameFormValues(values, untouched)
        )
    }

    const leave = () => {
        dropDraft()
        closeSheet()
    }

    const requestClose = () => {
        if (saving) return
        if (hasUnsavedChanges()) setConfirmingClose(true)
        else leave()
    }

    // A back press gets the same answer as the X. Mid-save there is nothing to
    // go back to, so it is refused and the sheet stays.
    useEffect(() => {
        interceptBackRef.current = () => {
            if (saving) return true
            if (!hasUnsavedChanges()) {
                dropDraft()
                return false
            }
            setConfirmingClose(true)
            return true
        }
        return () => {
            interceptBackRef.current = null
        }
    })

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return
            // The confirm answers its own Esc: the sheet underneath stays. And
            // a sheet already sliding away has nothing left to ask.
            if (confirmingClose || exiting) return
            event.stopPropagation()
            requestClose()
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    })

    // ── Field handlers ────────────────────────────────────────

    const setAll = (values: Partial<MatchEntryFormValues>) => {
        for (const [name, value] of Object.entries(values)) {
            setValue(name as keyof MatchEntryFormValues, value as never, { shouldDirty: true })
        }
    }

    const setMode = (next: MatchStatus) => {
        setValue("status", next, { shouldDirty: true })
        // A fixture can't have any of these: the server refuses it, and so does
        // the database. Cleared here, so nobody fails on a field they can't see.
        if (next === "scheduled") setAll({ ...PLAYED_ONLY_BLANK, goals: [], stats: [] })
        form.clearErrors()
        setSubmitError(null)
    }

    const changeSport = (next: string) => {
        // Position, stats, team and score all belong to the OLD sport.
        setAll({
            ...PLAYED_ONLY_BLANK,
            goals: [],
            stats: [],
            ...sportDefaults(next),
            sport: next,
        })
    }

    const toggleDetails = () => {
        writeDetailsOpen(!detailsOpen)
        setDetailsOpen(!detailsOpen)
    }

    const startAgain = () => {
        clearDraft(userId, target)
        form.reset(opening)
        photos.reset(openingPhotos)
        // A different match from here on, so it needs an id of its own.
        if (clientRef && queued?.kind !== "create") setClientRef(newClientRef())
        setRestored(false)
        setSubmitError(null)
    }

    // ── Submit ────────────────────────────────────────────────

    const goTo = (name: string) => {
        // Wrapped because this runs around react-hook-form's submit promise: a
        // throw there would leave the whole form disabled. Scrolling somewhere
        // nice is never worth that.
        try {
            const node = bodyRef.current?.querySelector<HTMLElement>(`[data-field="${name}"]`)
            node?.scrollIntoView?.({ block: "center", behavior: "smooth" })
            node?.querySelector<HTMLElement>("input, textarea, button")?.focus({
                preventScroll: true,
            })
        } catch {
            // The inline error is already on screen; only the scroll is lost.
        }
    }

    const onInvalid: SubmitErrorHandler<MatchEntryFormValues> = (formErrors) => {
        const quick = QUICK_FIELDS.find((name) => name in formErrors)
        // "My goals" over the score is said in the quick section; a bad number in
        // one of the other stats is under More details.
        const name =
            quick ??
            ("stats" in formErrors && !Array.isArray(formErrors.stats)
                ? "stats"
                : DETAIL_FIELDS.find((field) => field in formErrors))
        if (!name) return

        if (!quick && (name !== "stats" || Array.isArray(formErrors.stats))) {
            setDetailsOpen(true)
        }
        // A frame later, so the details are there to scroll to.
        requestAnimationFrame(() => goTo(SHOWN_UNDER[name] ?? name))
    }

    /**
     * The photo list to send, or undefined to leave the saved ones alone.
     *
     * A write replaces the whole set. So when this sheet was opened on something
     * that doesn't say which photos the entry already has (a fixture from the
     * strip), they are asked for first; if that fails, the new ones are left
     * out rather than written over the old.
     */
    const settlePhotos = async () => {
        setWaitingForPhotos(photos.uploading)
        const settled = await photos.settle()
        setWaitingForPhotos(false)

        const queuedPhotos = queued?.payload.photos !== undefined
        if (!settled.changed && !queuedPhotos) return { list: undefined, lost: settled.failed > 0 }

        const known = !existingId || entry !== null || queuedPhotos
        if (known) return { list: settled.photos, lost: settled.failed > 0 }
        try {
            const current = await fetchMatchApi(existingId)
            return {
                list: [...photoPayload(current), ...settled.photos],
                lost: settled.failed > 0,
            }
        } catch {
            return { list: undefined, lost: true }
        }
    }

    const savedMessage = (values: MatchEntryFormValues): string => {
        if (!isEdit) return values.status === "scheduled" ? "Fixture added" : "Match logged"
        return openedAsFixture && values.status === "played" ? "Match logged" : "Match updated"
    }

    const onSubmit: SubmitHandler<MatchEntryFormValues> = async (values) => {
        setSubmitError(null)

        const { list, lost } = await settlePhotos()
        // Only filtered once the catalog has loaded, or a slow request would
        // wipe the stats it was late for.
        const sendable = catalog
            ? {
                ...values,
                stats: values.stats.filter((stat) =>
                    catalog.some((field) => field.id === stat.stat_field_id)
                ),
            }
            : values
        const extras = { goalsFieldId: goalsField?.id, photos: list }
        const outbox = useMatchOutboxStore.getState()

        const keepOnPhone = () => {
            outbox.add(
                existingId
                    ? {
                        kind: "update",
                        id: existingId,
                        userId,
                        form: sendable,
                        payload: toUpdateMatchPayload(sendable, extras),
                    }
                    : {
                        kind: "create",
                        id: clientRef ?? newClientRef(),
                        userId,
                        form: sendable,
                        payload: toCreateMatchPayload(sendable, {
                            ...extras,
                            clientRef: clientRef ?? undefined,
                        }),
                    }
            )
            toast.show({
                // Two parts: a toast's title is one line, and a phone cuts a long one.
                title: "Saved on your phone",
                message: lost
                    ? "It'll send when you're back online. A photo didn't upload: add it later from Edit."
                    : "It'll send when you're back online.",
                variant: "info",
            })
            leave()
        }

        if (isOffline()) {
            keepOnPhone()
            return
        }

        let stored: MatchEntry
        try {
            if (existingId) {
                stored = await updateMatch.mutateAsync({
                    matchId: existingId,
                    payload: toUpdateMatchPayload(sendable, extras),
                })
            } else {
                stored = await createMatch.mutateAsync(
                    toCreateMatchPayload(sendable, {
                        ...extras,
                        clientRef: clientRef ?? undefined,
                    })
                )
            }
        } catch (err) {
            if (isNoAnswer(err)) keepOnPhone()
            else setSubmitError(getMatchDiaryErrorMessage(err))
            return
        }

        if (queued) outbox.remove(queued.id)
        toast.show({
            ...(lost
                ? {
                    title: "Match saved",
                    message: "A photo didn't upload. You can add it from Edit.",
                    variant: "warning" as const,
                }
                : { title: savedMessage(sendable), variant: "success" as const }),
            // On the toast, so it is there the moment the match is in.
            ...(stored.status === "played"
                ? {
                    action: {
                        label: "Share it",
                        onClick: () =>
                            useMatchShareStore.getState().open({
                                kind: "match",
                                matchId: stored.id,
                                date: stored.date,
                            }),
                    },
                }
                : {}),
        })
        leave()
    }

    // ── Render ────────────────────────────────────────────────

    const submitLabel = !isEdit
        ? isFixture
            ? "Add fixture"
            : "Save match"
        : openedAsFixture && !isFixture
            ? "Save result"
            : "Save changes"

    return (
        <Portal>
            <BackdropTransition
                className={styles.backdrop}
                onClick={(event) => {
                    if (event.target === event.currentTarget) requestClose()
                }}
            >
                <SheetTransition
                    modalFrom={768}
                    ref={sheetRef}
                    tabIndex={-1}
                    className={styles.sheet}
                    role="dialog"
                    aria-modal="true"
                    aria-label={title}
                >
                    <div className={styles.header}>
                        <h2 className={styles.headerTitle}>{title}</h2>
                        <button
                            type="button"
                            className={styles.closeBtn}
                            onClick={requestClose}
                            disabled={saving}
                            aria-label="Close"
                        >
                            <Icon icon="mdi:close" width={20} height={20} />
                        </button>
                    </div>

                    {/* For a screen reader. Always here, and empty until there is
                        something to say: a live region only announces a change. */}
                    <span className="sr-only" aria-live="polite">
                        {photos.uploading ? "Uploading photo…" : ""}
                    </span>

                    <FormProvider {...form}>
                        <DraftKeeper
                            userId={userId}
                            target={target}
                            clientRef={clientRef}
                            clean={opening}
                            photos={photos.uploaded}
                            photosTouched={photos.touched}
                            doneRef={doneRef}
                        />
                        <form
                            className={styles.form}
                            onSubmit={(event) => void handleSubmit(onSubmit, onInvalid)(event)}
                            noValidate
                        >
                            <div className={styles.body} ref={bodyRef}>
                                {restored && (
                                    <div className={styles.restored} role="status">
                                        <span>We kept what you typed last time.</span>
                                        <button
                                            type="button"
                                            className={styles.linkBtn}
                                            onClick={startAgain}
                                            disabled={saving}
                                        >
                                            Start again
                                        </button>
                                    </div>
                                )}

                                {!isEdit && (
                                    <div
                                        className={styles.segmented}
                                        role="radiogroup"
                                        aria-label="What is this?"
                                    >
                                        {(
                                            [
                                                { value: "played", label: "Played" },
                                                { value: "scheduled", label: "Upcoming" },
                                            ] as const
                                        ).map((mode) => (
                                            <button
                                                key={mode.value}
                                                type="button"
                                                role="radio"
                                                aria-checked={status === mode.value}
                                                className={`${styles.segment} ${
                                                    status === mode.value
                                                        ? styles.segmentActive
                                                        : ""
                                                }`}
                                                disabled={saving}
                                                onClick={() => setMode(mode.value)}
                                            >
                                                {mode.label}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {openedAsFixture && isFixture && (
                                    <button
                                        type="button"
                                        className={styles.promoteBtn}
                                        onClick={() => setMode("played")}
                                        disabled={saving}
                                    >
                                        <Icon
                                            icon="mdi:clipboard-check-outline"
                                            width={18}
                                            height={18}
                                            aria-hidden="true"
                                        />
                                        Add result
                                    </button>
                                )}

                                {openedAsFixture && !isFixture && (
                                    <button
                                        type="button"
                                        className={styles.undoBtn}
                                        onClick={() => setMode("scheduled")}
                                        disabled={saving}
                                    >
                                        Not played yet — keep it scheduled
                                    </button>
                                )}

                                <DateField disabled={saving} />

                                {/* Only matters for something that has not
                                    happened yet. */}
                                {isFixture && (
                                    <Field
                                        label="Kick-off"
                                        name="kickoff_time"
                                        htmlFor="match-kickoff"
                                        optional
                                        error={errors.kickoff_time?.message}
                                    >
                                        <input
                                            id="match-kickoff"
                                            type="time"
                                            className={`${styles.input} ${styles.dateInput}`}
                                            disabled={saving}
                                            {...register("kickoff_time")}
                                        />
                                    </Field>
                                )}

                                {/* Hidden for a one-sport player, which is most
                                    of them: a select with one option is a tap
                                    with one possible answer. */}
                                {sportOptions.length > 1 && (
                                    <Field
                                        label="Sport"
                                        name="sport"
                                        htmlFor="match-sport"
                                        error={errors.sport?.message}
                                    >
                                        <Controller
                                            name="sport"
                                            control={control}
                                            render={({ field }) => (
                                                <Select
                                                    id="match-sport"
                                                    value={field.value}
                                                    disabled={saving}
                                                    onChange={changeSport}
                                                    onBlur={field.onBlur}
                                                    aria-label="Sport"
                                                    sheetTitle="Sport"
                                                    placeholder="Pick a sport"
                                                    options={sportOptions.map((sport) => ({
                                                        value: sport.id,
                                                        label: sport.name,
                                                    }))}
                                                />
                                            )}
                                        />
                                    </Field>
                                )}

                                <MatchUpField
                                    teams={teams}
                                    teamLabel={teamLabel}
                                    opponents={hints.opponents}
                                    isFixture={isFixture}
                                    scored={scored}
                                    disabled={saving}
                                />

                                {!isFixture && !scored && (
                                    <Field
                                        label="Result"
                                        name="result"
                                        optional
                                        error={errors.result?.message}
                                    >
                                        <div
                                            className={styles.resultGroup}
                                            role="radiogroup"
                                            aria-label="Result"
                                        >
                                            {RESULT_CHOICES.map((choice) => (
                                                <button
                                                    key={choice.value}
                                                    type="button"
                                                    role="radio"
                                                    aria-checked={result === choice.value}
                                                    data-tone={choice.value}
                                                    className={`${styles.resultBtn} ${
                                                        result === choice.value
                                                            ? styles.resultBtnActive
                                                            : ""
                                                    }`}
                                                    disabled={saving}
                                                    onClick={() =>
                                                        setValue(
                                                            "result",
                                                            result === choice.value
                                                                ? "na"
                                                                : choice.value,
                                                            { shouldDirty: true }
                                                        )
                                                    }
                                                >
                                                    {choice.label}
                                                </button>
                                            ))}
                                        </div>
                                    </Field>
                                )}

                                {!isFixture && (
                                    <div className={styles.quickStats} data-field="stats">
                                        {statFieldsQuery.isLoading &&
                                            [0, 1].map((index) => (
                                                <span
                                                    key={index}
                                                    className={styles.statSkeleton}
                                                    aria-hidden="true"
                                                />
                                            ))}
                                        {statFieldsQuery.isError && (
                                            <p className={styles.statsEmpty}>
                                                Couldn&apos;t load the stats for this sport. You
                                                can still log the match.
                                            </p>
                                        )}
                                        <StatRows
                                            key={sportId}
                                            fields={quickStats}
                                            labelFor={(field) =>
                                                scored
                                                    ? `My ${field.name.toLowerCase()}`
                                                    : field.name
                                            }
                                            disabled={saving}
                                            maxFor={capFor}
                                            limitNoteId={usedAllGoals ? STAT_LIMIT_NOTE_ID : undefined}
                                        />
                                        {goalsOverScore ? (
                                            <FieldError>{GOALS_OVER_SCORE_MESSAGE}</FieldError>
                                        ) : goalsAndAssistsOverScore ? (
                                            <FieldError>{GOALS_AND_ASSISTS_OVER_SCORE_MESSAGE}</FieldError>
                                        ) : (
                                            usedAllGoals && (
                                                <p
                                                    id={STAT_LIMIT_NOTE_ID}
                                                    className={styles.statLimitNote}
                                                >
                                                    {Number(teamScore) === 1
                                                        ? "That's your team's only goal."
                                                        : `That's all ${Number(teamScore)} of your team's goals.`}
                                                </p>
                                            )
                                        )}
                                    </div>
                                )}

                                {retiredStats.length > 0 && (
                                    <p className={styles.statsEmpty}>
                                        {retiredStats.length === 1
                                            ? "One stat you logged is no longer recorded for this sport and will be dropped when you save."
                                            : `${retiredStats.length} stats you logged are no longer recorded for this sport and will be dropped when you save.`}
                                    </p>
                                )}

                                <button
                                    type="button"
                                    className={styles.detailsToggle}
                                    aria-expanded={detailsOpen}
                                    aria-controls="match-more-details"
                                    onClick={toggleDetails}
                                >
                                    More details
                                    <Icon
                                        icon="mdi:chevron-down"
                                        width={20}
                                        height={20}
                                        aria-hidden="true"
                                    />
                                </button>

                                {detailsOpen && (
                                    <div id="match-more-details" className={styles.details}>
                                        <MoreDetails
                                            key={sportId}
                                            scored={scored}
                                            positions={
                                                sports.find((sport) => sport.id === sportId)
                                                    ?.positions ?? []
                                            }
                                            competitions={hints.competitions}
                                            moreStats={moreStats}
                                            myGoals={myGoals}
                                            photos={photos}
                                            features={features}
                                            hadVideo={clean.video_url !== ""}
                                            hadGoals={clean.goals.length > 0}
                                            disabled={saving}
                                        />
                                    </div>
                                )}
                            </div>

                            <div className={styles.footer}>
                                {submitError && (
                                    <p className={styles.submitError} role="alert">
                                        <Icon
                                            icon="mdi:alert-circle-outline"
                                            width={15}
                                            height={15}
                                            aria-hidden="true"
                                        />
                                        {submitError}
                                    </p>
                                )}
                                {needsScore && (
                                    <p id="match-save-hint" className={styles.saveHint}>
                                        Add the score to save
                                    </p>
                                )}
                                <button
                                    type="submit"
                                    className={styles.saveBtn}
                                    disabled={saving || needsScore}
                                    aria-describedby={needsScore ? "match-save-hint" : undefined}
                                >
                                    {saving ? (
                                        <>
                                            <span
                                                className={styles.miniSpinner}
                                                aria-hidden="true"
                                            />
                                            {waitingForPhotos ? "Finishing the photos…" : "Saving…"}
                                        </>
                                    ) : (
                                        submitLabel
                                    )}
                                </button>
                            </div>
                        </form>
                    </FormProvider>
                </SheetTransition>
            </BackdropTransition>

            {/* A form filled in on a bus is not something to throw away on a
                mis-tapped backdrop. */}
            <ConfirmDialog
                open={confirmingClose}
                title="Discard this match?"
                message="You'll lose what you've filled in."
                confirmLabel="Discard"
                cancelLabel="Keep editing"
                tone="danger"
                onConfirm={() => {
                    setConfirmingClose(false)
                    leave()
                }}
                onCancel={() => setConfirmingClose(false)}
            />
        </Portal>
    )
}
