"use client"

/**
 * Everything past the fifteen-second part: where it was played, what kind of
 * match, how long the player was on, the rest of their stats, a note, photos, a
 * video and how each goal went in. All of it optional.
 *
 * A fixture shows only what a fixture can have.
 */

import { useState } from "react"
import { Icon } from "@iconify/react"
import { Controller, useFormContext, useWatch } from "react-hook-form"

import type { SportPosition } from "@/features/profile/services/sports.api"
import Select from "@/shared/components/ui/Select/Select"
import { blurActiveInput } from "@/shared/hooks/keepFocus"

import type { MatchFeatures } from "../../hooks/useMatchFeatures"
import { MATCH_FORMAT_LABELS, MATCH_TYPE_LABELS, VENUE_TYPE_LABELS } from "../../matchDiaryMeta"
import {
    MATCH_TYPES,
    MAX_COMPETITION_LENGTH,
    MAX_NOTES_LENGTH,
    MAX_VENUE_LENGTH,
    MAX_VIDEO_URL_LENGTH,
    SELF_RATING_MAX,
    VENUE_TYPES,
    type Appearance,
    type MatchEntryFormValues,
    type MatchFormat,
    type MatchStatField,
} from "../../types"
import { ChipGroup, Field, SuggestionChips, SwitchRow } from "./fields"
import { minutesFor } from "./formLogic"
import GoalDetailsField from "./GoalDetailsField"
import LockedFeatureRow from "./LockedFeatureRow"
import MatchPhotosField from "./MatchPhotosField"
import StatRows from "./StatRows"
import type { MatchPhotos } from "./useMatchPhotos"
import styles from "./MatchEntrySheet.module.css"

const VENUE_OPTIONS = VENUE_TYPES.map((value) => ({ value, label: VENUE_TYPE_LABELS[value] }))
const FORMAT_OPTIONS = (["eleven", "seven", "five"] as const).map((value) => ({
    value,
    label: MATCH_FORMAT_LABELS[value],
}))
const OTHER_FORMAT = { value: "other" as const, label: MATCH_FORMAT_LABELS.other }
const APPEARANCE_OPTIONS: { value: Appearance; label: string }[] = [
    { value: "started", label: "Started" },
    { value: "sub", label: "Came on" },
]
const RATINGS = Array.from({ length: SELF_RATING_MAX }, (_, index) => index + 1)

/** More goals than this and the rows stop being worth anybody's time. */
const MAX_GOAL_ROWS = 15

export default function MoreDetails({
    scored,
    positions,
    competitions,
    moreStats,
    myGoals,
    photos,
    features,
    hadVideo,
    hadGoals,
    disabled,
}: {
    /** The sport keeps a goals score: football's formats and minutes apply. */
    scored: boolean
    positions: SportPosition[]
    competitions: string[]
    moreStats: MatchStatField[]
    myGoals: number
    photos: MatchPhotos
    features: MatchFeatures
    /** Already saved with one: still the player's to change or remove. */
    hadVideo: boolean
    hadGoals: boolean
    disabled: boolean
}) {
    const {
        control,
        getValues,
        register,
        setValue,
        formState: { errors },
    } = useFormContext<MatchEntryFormValues>()
    const [
        status,
        venueType,
        matchFormat,
        competition,
        appearance,
        isCaptain,
        isPlayerOfMatch,
        rating,
        notes,
        videoUrl,
    ] = useWatch({
        control,
        name: [
            "status",
            "venue_type",
            "match_format",
            "competition_name",
            "appearance",
            "is_captain",
            "is_player_of_match",
            "self_rating",
            "notes",
            "video_url",
        ],
    })
    const isFixture = status === "scheduled"

    const filledMoreStats = useWatch({ control, name: "stats" }).some(
        (stat) =>
            stat.value.trim() !== "" &&
            moreStats.some((field) => field.id === stat.stat_field_id)
    )
    const [showStats, setShowStats] = useState(filledMoreStats)

    /**
     * Started and the format say how long the player was most likely on. Only a
     * blank, or the last guess, is filled in: a number somebody typed is theirs.
     */
    const guessMinutes = (next: { appearance: Appearance | ""; format: MatchFormat }) => {
        if (!scored) return
        const minutes = getValues("minutes_played").trim()
        const lastGuess = minutesFor(getValues("appearance"), getValues("match_format"))
        if (minutes && minutes !== lastGuess) return
        setValue("minutes_played", minutesFor(next.appearance, next.format), {
            shouldDirty: true,
            shouldValidate: true,
        })
    }

    const videoLocked = features.of("video").locked && !hadVideo
    const goalsLocked = features.of("goals").locked && !hadGoals

    return (
        <>
            <Field label="Home or away" name="venue_type" optional>
                <ChipGroup
                    label="Home or away"
                    options={VENUE_OPTIONS}
                    value={venueType}
                    clearable
                    disabled={disabled}
                    onChange={(next) => setValue("venue_type", next, { shouldDirty: true })}
                />
            </Field>

            {scored && (
                <Field label="Format" name="match_format">
                    <ChipGroup
                        label="Format"
                        options={
                            matchFormat === "other"
                                ? [...FORMAT_OPTIONS, OTHER_FORMAT]
                                : FORMAT_OPTIONS
                        }
                        value={matchFormat}
                        disabled={disabled}
                        onChange={(next) => {
                            const format = next || "eleven"
                            guessMinutes({ appearance: getValues("appearance"), format })
                            setValue("match_format", format, { shouldDirty: true })
                        }}
                    />
                </Field>
            )}

            <Field
                label="Match type"
                name="match_type"
                htmlFor="match-type"
                error={errors.match_type?.message}
            >
                <Controller
                    name="match_type"
                    control={control}
                    render={({ field }) => (
                        <Select
                            id="match-type"
                            aria-label="Match type"
                            sheetTitle="Match type"
                            searchable={false}
                            disabled={disabled}
                            value={field.value}
                            onChange={field.onChange}
                            onBlur={field.onBlur}
                            options={MATCH_TYPES.map((type) => ({
                                value: type,
                                label: MATCH_TYPE_LABELS[type],
                            }))}
                        />
                    )}
                />
            </Field>

            <Field
                label="Competition"
                name="competition_name"
                htmlFor="match-competition"
                optional
                error={errors.competition_name?.message}
            >
                <input
                    id="match-competition"
                    className={styles.input}
                    placeholder="District League"
                    maxLength={MAX_COMPETITION_LENGTH}
                    autoComplete="off"
                    disabled={disabled}
                    {...register("competition_name")}
                />
                <SuggestionChips
                    names={competitions}
                    typed={competition}
                    disabled={disabled}
                    onPick={(name) => {
                        setValue("competition_name", name, {
                            shouldDirty: true,
                            shouldValidate: true,
                        })
                        blurActiveInput()
                    }}
                />
            </Field>

            <Field
                label="Venue"
                name="venue"
                htmlFor="match-venue"
                optional
                error={errors.venue?.message}
            >
                <input
                    id="match-venue"
                    className={styles.input}
                    placeholder="Where was it?"
                    maxLength={MAX_VENUE_LENGTH}
                    autoComplete="off"
                    disabled={disabled}
                    {...register("venue")}
                />
            </Field>

            {!isFixture && (
                <div className={styles.row2}>
                    {scored && (
                        <Field label="Did you start?" name="appearance" optional>
                            <ChipGroup
                                label="Did you start?"
                                options={APPEARANCE_OPTIONS}
                                value={appearance}
                                clearable
                                disabled={disabled}
                                onChange={(next) => {
                                    guessMinutes({
                                        appearance: next,
                                        format: getValues("match_format"),
                                    })
                                    setValue("appearance", next, { shouldDirty: true })
                                }}
                            />
                        </Field>
                    )}
                    <Field
                        label="Minutes played"
                        name="minutes_played"
                        htmlFor="match-minutes"
                        optional
                        error={errors.minutes_played?.message}
                    >
                        <input
                            id="match-minutes"
                            className={styles.input}
                            type="text"
                            inputMode="numeric"
                            autoComplete="off"
                            disabled={disabled}
                            {...register("minutes_played")}
                        />
                    </Field>
                </div>
            )}

            {positions.length > 0 && (
                <Field
                    label="Position"
                    name="position"
                    htmlFor="match-position"
                    error={errors.position?.message}
                >
                    <Controller
                        name="position"
                        control={control}
                        render={({ field }) => (
                            <Select
                                id="match-position"
                                aria-label="Position"
                                sheetTitle="Position"
                                disabled={disabled}
                                value={field.value}
                                onChange={field.onChange}
                                onBlur={field.onBlur}
                                options={[
                                    { value: "", label: "Not set" },
                                    ...positions.map((option) => ({
                                        value: option.id,
                                        label: option.name,
                                    })),
                                ]}
                            />
                        )}
                    />
                </Field>
            )}

            {!isFixture && (
                <>
                    <div className={styles.switches}>
                        <SwitchRow
                            label="Captain"
                            icon="mdi:alpha-c-circle"
                            checked={isCaptain}
                            disabled={disabled}
                            onChange={(next) =>
                                setValue("is_captain", next, { shouldDirty: true })
                            }
                        />
                        <SwitchRow
                            label="Player of the match"
                            icon="mdi:star-circle"
                            checked={isPlayerOfMatch}
                            disabled={disabled}
                            onChange={(next) =>
                                setValue("is_player_of_match", next, { shouldDirty: true })
                            }
                        />
                    </div>

                    {/* Never pre-selected: a default rating is a number the
                        player did not give. */}
                    <Field
                        label="Your rating"
                        name="self_rating"
                        optional
                        error={errors.self_rating?.message}
                    >
                        <div
                            className={styles.ratingRow}
                            role="radiogroup"
                            aria-label="Rate your match out of 5"
                        >
                            {RATINGS.map((mark) => {
                                const filled = rating !== null && mark <= rating
                                return (
                                    <button
                                        key={mark}
                                        type="button"
                                        role="radio"
                                        aria-checked={rating === mark}
                                        aria-label={`${mark} out of ${SELF_RATING_MAX}`}
                                        className={`${styles.ratingBtn} ${
                                            filled ? styles.ratingBtnOn : ""
                                        }`}
                                        disabled={disabled}
                                        // The current mark again clears it.
                                        onClick={() =>
                                            setValue("self_rating", rating === mark ? null : mark, {
                                                shouldDirty: true,
                                                shouldValidate: true,
                                            })
                                        }
                                    >
                                        <Icon
                                            icon={filled ? "mdi:star" : "mdi:star-outline"}
                                            width={26}
                                            height={26}
                                        />
                                    </button>
                                )
                            })}
                        </div>
                    </Field>

                    {moreStats.length > 0 && (
                        <div className={styles.statsBlock}>
                            <div className={styles.statsHeader}>
                                <h3 className={styles.statsTitle}>More stats</h3>
                                <span className={styles.statsHint}>
                                    Leave blank if you didn&apos;t count
                                </span>
                            </div>
                            {showStats && <StatRows fields={moreStats} disabled={disabled} />}
                            <button
                                type="button"
                                className={styles.moreStatsBtn}
                                aria-expanded={showStats}
                                disabled={disabled}
                                onClick={() => setShowStats(!showStats)}
                            >
                                <Icon
                                    icon={showStats ? "mdi:chevron-up" : "mdi:plus"}
                                    width={15}
                                    height={15}
                                    aria-hidden="true"
                                />
                                {showStats ? "Fewer stats" : `Add more (${moreStats.length})`}
                            </button>
                        </div>
                    )}
                </>
            )}

            <Field
                label="Note"
                name="notes"
                htmlFor="match-notes"
                optional
                error={errors.notes?.message}
                hint={`${notes.length}/${MAX_NOTES_LENGTH}`}
            >
                <textarea
                    id="match-notes"
                    className={`${styles.input} ${styles.textarea}`}
                    rows={3}
                    maxLength={MAX_NOTES_LENGTH}
                    placeholder={
                        isFixture
                            ? "Anything to remember for the day"
                            : "What went well, and where to focus next time"
                    }
                    disabled={disabled}
                    {...register("notes")}
                />
            </Field>

            {!isFixture && (
                <>
                    <MatchPhotosField photos={photos} features={features} disabled={disabled} />

                    {videoLocked ? (
                        <LockedFeatureRow which="video" label="Video link" features={features} />
                    ) : (
                        <Field
                            label="Video link"
                            name="video_url"
                            htmlFor="match-video"
                            optional
                            error={errors.video_url?.message}
                            hint={
                                videoUrl.trim()
                                    ? undefined
                                    : "A YouTube, Instagram or Google Drive link that others can open."
                            }
                        >
                            <input
                                id="match-video"
                                className={styles.input}
                                type="url"
                                inputMode="url"
                                autoCapitalize="none"
                                autoComplete="off"
                                placeholder="https://"
                                maxLength={MAX_VIDEO_URL_LENGTH}
                                disabled={disabled}
                                {...register("video_url")}
                            />
                        </Field>
                    )}

                    {myGoals > 0 &&
                        (goalsLocked ? (
                            <LockedFeatureRow
                                which="goals"
                                label="How you scored"
                                features={features}
                            />
                        ) : (
                            <GoalDetailsField
                                count={Math.min(myGoals, MAX_GOAL_ROWS)}
                                disabled={disabled}
                            />
                        ))}
                </>
            )}
        </>
    )
}
