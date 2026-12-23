/**
 * Match diary — types + response schemas.
 *
 * The response schemas mirror `matches/serializers/`. They guard the SHAPE of
 * what the API returns (so a backend change surfaces here, loudly, instead of
 * as `undefined` deep inside a component) — they are not a second copy of the
 * server's business rules.
 *
 * The FORM schema at the bottom is different in kind: it re-states the server's
 * rules on purpose, so a player is told a fixture cannot carry a result before
 * a round trip. The server still enforces all of it — this only moves the
 * message earlier.
 *
 * `visibility` IS NOT IN ANY SCHEMA HERE, and must not be added. The column
 * exists server-side so the diary can open up to followers later without a
 * migration, but v1 never sends it and the write serializers do not accept it.
 * Adding it here would be the first step towards a client that thinks it can
 * publish a diary somebody logged believing it was private.
 */

import { z } from "zod"

// ── Enums (mirror the model's TextChoices) ────────────────────

export const MATCH_STATUSES = ["scheduled", "played"] as const

export type MatchStatus = (typeof MATCH_STATUSES)[number]

export const DEFAULT_MATCH_STATUS: MatchStatus = "played"

export const MATCH_TYPES = [
    "league",
    "tournament",
    "friendly",
    "school_college",
    "practice",
    "other",
] as const

export type MatchType = (typeof MATCH_TYPES)[number]

// "friendly", like the backend's model default: most matches a young player
// logs are friendlies, and a diary full of "Other" says nothing. The "last
// match type" hint still takes over once the player has logged one.
export const DEFAULT_MATCH_TYPE: MatchType = "friendly"

export const MATCH_RESULTS = ["win", "loss", "draw", "na"] as const

export type MatchResult = (typeof MATCH_RESULTS)[number]

export const DEFAULT_MATCH_RESULT: MatchResult = "na"

/** How many a side. The server's default is eleven. */
export const MATCH_FORMATS = ["eleven", "seven", "five", "other"] as const

export type MatchFormat = (typeof MATCH_FORMATS)[number]

export const DEFAULT_MATCH_FORMAT: MatchFormat = "eleven"

/** "" is "not said". */
export const VENUE_TYPES = ["home", "away", "neutral"] as const

export type VenueType = (typeof VENUE_TYPES)[number]

export const APPEARANCES = ["started", "sub"] as const

export type Appearance = (typeof APPEARANCES)[number]

export const GOAL_METHODS = [
    "right_foot",
    "left_foot",
    "header",
    "penalty",
    "free_kick",
    "other",
] as const

export type GoalMethod = (typeof GOAL_METHODS)[number]

/** What stood out, best first, as the server works it out (`rules.highlights_of`). */
export const MATCH_HIGHLIGHTS = [
    "hat_trick",
    "player_of_match",
    "clean_sheet",
    "captain",
    "penalty_win",
] as const

export type MatchHighlight = (typeof MATCH_HIGHLIGHTS)[number]

export const STAT_VALUE_TYPES = ["integer", "decimal"] as const

export type StatValueType = (typeof STAT_VALUE_TYPES)[number]

// ── Server limits, mirrored ───────────────────────────────────

/** Server rule: the `opponent_name` column width. */
export const MAX_OPPONENT_NAME_LENGTH = 150

/**
 * NOT a mirrored server rule — `MatchEntry.notes` is a TextField with no
 * length limit at all. This is a UI guardrail: a diary note is a couple of
 * lines about a game, and an input that will silently accept a pasted novel is
 * a worse experience than one that says when to stop. Raise it freely; nothing
 * server-side will disagree.
 */
export const MAX_NOTES_LENGTH = 2000

/** Server rule: the `match_entry_valid_self_rating` check constraint. */
export const SELF_RATING_MIN = 1
export const SELF_RATING_MAX = 5

/** Server rules: `rules.MAX_SCORE` and `rules.MAX_PENALTIES`. */
export const MAX_SCORE = 99
export const MAX_PENALTIES = 30

/** Server rule: the last minute a goal detail may name. */
export const MAX_GOAL_MINUTE = 130

/** The column widths of the team, competition and venue names. */
export const MAX_TEAM_NAME_LENGTH = 150
export const MAX_COMPETITION_LENGTH = 120
export const MAX_VENUE_LENGTH = 150
export const MAX_VIDEO_URL_LENGTH = 500

/** The server's own sentences, so the form and a refusal read the same. */
export const SCORE_REQUIRED_MESSAGE =
    "Add the score — your team's goals and the other team's."
export const GOALS_OVER_SCORE_MESSAGE =
    "Your goals can't be more than your team's score."
export const GOALS_AND_ASSISTS_OVER_SCORE_MESSAGE =
    "Your goals and assists together can't be more than your team's score."

/** Server rule: `MatchListAPIView.DEFAULT_PAGE_SIZE`. */
export const MATCH_PAGE_SIZE = 20

/** Server rule: `MatchService.MAX_STAT_VALUE` (DecimalField(8, 2)). */
export const MAX_STAT_VALUE = 999999.99

/**
 * How many fixtures the diary asks for. Server rule: `MAX_UPCOMING_LIMIT`, which
 * is as close to "every upcoming fixture" as that route goes. The page and the
 * profile share one cache key, so they share one number too.
 */
export const UPCOMING_LIMIT = 50

/** Server rule: `summary_selectors.FORM_LENGTH` — how long `form` can be. */
export const FORM_LENGTH = 10

// ── Shared scalars ────────────────────────────────────────────

/**
 * A DRF DecimalField as it arrives on the wire.
 *
 * DRF's COERCE_DECIMAL_TO_STRING is on by default, so these land as strings
 * ("2.00") rather than numbers. Accepting BOTH and normalizing to a number
 * means flipping that setting server-side does not silently break every stat
 * on the page. Formatting for display is `formatStatValue` in the meta module,
 * which needs the `value_type` to know whether to show decimals at all.
 */
const decimalNumber = z
    .union([z.string(), z.number()])
    .transform((value) => Number(value))
    .refine((value) => Number.isFinite(value), "Expected a number")

// ── Nested summaries ──────────────────────────────────────────

export const matchSportSchema = z.object({
    id: z.string(),
    name: z.string(),
    icon_name: z.string(),
    icon_url: z.string(),
})

export type MatchSport = z.infer<typeof matchSportSchema>

export const matchPositionSchema = z.object({
    id: z.string(),
    name: z.string(),
})

export type MatchPosition = z.infer<typeof matchPositionSchema>

/**
 * The career stint a match hangs off — four fields, enough for a row to say
 * "during your spell at Riverside FC" without a second request. Null when the
 * player did not attach one, which is the common case.
 */
export const matchCareerEntrySchema = z.object({
    id: z.string(),
    title: z.string(),
    organization_name: z.string(),
    verification_status: z.string(),
    /** The club's page, or null for a club that isn't on Goatza. */
    organization: z
        .object({ id: z.string(), username: z.string() })
        .nullable()
        .default(null),
})

export type MatchCareerEntry = z.infer<typeof matchCareerEntrySchema>

// ── Stat catalog ──────────────────────────────────────────────

/**
 * One loggable stat for one sport. Admin-seeded, never client-written.
 *
 * `position_ids` is empty for a stat that applies to every position, which is
 * how most of them ship. NOTHING filters on it in v1 — the server sends the
 * links early so the form can start using them without a new endpoint.
 */
export const matchStatFieldSchema = z.object({
    id: z.string(),
    name: z.string(),
    /** "Goal" beside "Goals". "" when the catalog has none. */
    name_singular: z.string().default(""),
    short_label: z.string(),
    unit: z.string(),
    value_type: z.enum(STAT_VALUE_TYPES),
    /** The three the quick-add form shows before "add more". */
    is_primary: z.boolean(),
    order: z.number(),
    position_ids: z.array(z.string()),
})

export type MatchStatField = z.infer<typeof matchStatFieldSchema>

export const matchStatFieldListSchema = z.object({
    count: z.number(),
    /**
     * Whether a played match of this sport needs a score. False for a sport
     * that keeps no Goals stat (cricket): its player picks the result.
     */
    score_required: z.boolean().default(false),
    results: z.array(matchStatFieldSchema),
})

export type MatchStatFieldList = z.infer<typeof matchStatFieldListSchema>

// ── A logged stat ─────────────────────────────────────────────

/**
 * Flattened with its catalog row, because the diary row prints "G 2" and
 * should not have to reach two levels down for a two-character label.
 */
export const matchEntryStatSchema = z.object({
    stat_field_id: z.string(),
    name: z.string(),
    name_singular: z.string().default(""),
    short_label: z.string(),
    unit: z.string(),
    value_type: z.enum(STAT_VALUE_TYPES),
    /** The stats the form leads with, the rest behind "More stats". */
    is_primary: z.boolean(),
    value: decimalNumber,
})

export type MatchEntryStat = z.infer<typeof matchEntryStatSchema>

// ── Match entry ───────────────────────────────────────────────

export const matchPhotoSchema = z.object({
    id: z.string(),
    url: z.string(),
    /** Goes back with the list: a write replaces the whole set. */
    public_id: z.string(),
})

export type MatchPhoto = z.infer<typeof matchPhotoSchema>

export const matchGoalSchema = z.object({
    method: z.enum(GOAL_METHODS),
    method_label: z.string(),
    minute: z.number().nullable(),
})

export type MatchGoal = z.infer<typeof matchGoalSchema>

/** One of the last meetings with a fixture's opponent. */
export const headToHeadRowSchema = z.object({
    match_id: z.string(),
    date: z.string(),
    score_display: z.string().nullable(),
    result: z.enum(MATCH_RESULTS),
})

export type HeadToHeadRow = z.infer<typeof headToHeadRowSchema>

/** A highlight this build does not know yet is left out, never a parse error. */
const highlightsSchema = z
    .array(z.string())
    .default([])
    .transform((keys) =>
        keys.filter((key): key is MatchHighlight =>
            (MATCH_HIGHLIGHTS as readonly string[]).includes(key)
        )
    )

const venueTypeSchema = z.enum([...VENUE_TYPES, ""]).default("")
const matchFormatSchema = z.enum(MATCH_FORMATS).default(DEFAULT_MATCH_FORMAT)

export const matchEntrySchema = z.object({
    id: z.string(),
    /** The id the phone gave it before the server had one. */
    client_ref: z.string().nullable().default(null),

    sport: matchSportSchema,
    status: z.enum(MATCH_STATUSES),

    /** ISO date, `YYYY-MM-DD`. */
    date: z.string(),
    /** `HH:MM:SS`, or null when the player didn't set one. */
    kickoff_time: z.string().nullable(),

    timezone: z.string().default(""),

    opponent_name: z.string(),
    /** What the player typed. Blank when the team is a career club. */
    team_name: z.string().default(""),
    /** The team to SHOW: the career club's name, else `team_name`, else "". */
    team_display: z.string().default(""),
    match_type: z.enum(MATCH_TYPES),
    match_format: matchFormatSchema,
    venue_type: venueTypeSchema,
    competition_name: z.string().default(""),
    venue: z.string().default(""),

    team_score: z.number().nullable().default(null),
    opponent_score: z.number().nullable().default(null),
    decided_on_penalties: z.boolean().default(false),
    team_penalties: z.number().nullable().default(null),
    opponent_penalties: z.number().nullable().default(null),
    /** "3–1", "1–1 (4–3 pens)", or null: an old entry has no score. */
    score_display: z.string().nullable().default(null),
    result: z.enum(MATCH_RESULTS),
    highlights: highlightsSchema,

    minutes_played: z.number().nullable(),
    appearance: z.enum([...APPEARANCES, ""]).default(""),
    position: matchPositionSchema.nullable(),
    is_captain: z.boolean().default(false),
    is_player_of_match: z.boolean().default(false),
    self_rating: z.number().nullable(),
    notes: z.string(),

    career_entry: matchCareerEntrySchema.nullable(),

    /** The first photo. Blank string, not null, when there is none. */
    photo_url: z.string(),
    photos: z.array(matchPhotoSchema).default([]),
    video_url: z.string().default(""),
    /** How each goal went in. May be fewer than the Goals stat, or none. */
    goals: z.array(matchGoalSchema).default([]),

    stats: z.array(matchEntryStatSchema),

    created_at: z.string(),
    updated_at: z.string(),

    /** On the detail, create and update answers only: a fixture's last meetings. */
    head_to_head_preview: z.array(headToHeadRowSchema).default([]),
})

export type MatchEntry = z.infer<typeof matchEntrySchema>

export const matchListSchema = z.object({
    /** Total matching entries, not the page length — drives pagination. */
    count: z.number(),
    limit: z.number(),
    offset: z.number(),
    results: z.array(matchEntrySchema),
})

export type MatchList = z.infer<typeof matchListSchema>

// ── Upcoming fixtures ─────────────────────────────────────────

/**
 * Deliberately lighter than a full entry: a scheduled match cannot have a
 * result, minutes, rating or stats, so returning them as a row of nulls would
 * only invite the UI to render empty chips. It does carry everything "Add
 * result" prefills. Only the photos are missing.
 *
 * `is_overdue` is the field the whole strip exists for — a fixture whose date
 * has passed and that was never logged.
 */
export const upcomingMatchSchema = z.object({
    id: z.string(),
    date: z.string(),
    kickoff_time: z.string().nullable(),
    timezone: z.string().default(""),
    opponent_name: z.string(),
    team_name: z.string().default(""),
    team_display: z.string().default(""),
    career_entry: matchCareerEntrySchema.nullable().default(null),
    match_type: z.enum(MATCH_TYPES),
    match_format: matchFormatSchema,
    venue_type: venueTypeSchema,
    competition_name: z.string().default(""),
    venue: z.string().default(""),
    notes: z.string().default(""),
    sport: matchSportSchema,
    position: matchPositionSchema.nullable(),
    is_overdue: z.boolean(),
    /** The last three played matches against this opponent, newest first. */
    head_to_head_preview: z.array(headToHeadRowSchema).default([]),
})

export type UpcomingMatch = z.infer<typeof upcomingMatchSchema>

export const upcomingMatchListSchema = z.object({
    count: z.number(),
    results: z.array(upcomingMatchSchema),
})

export type UpcomingMatchList = z.infer<typeof upcomingMatchListSchema>

// ── Summary ───────────────────────────────────────────────────

/**
 * One stat's season line.
 *
 * `zero_count` is how many of those matches logged it AS ZERO, which is a
 * different fact from never having logged it. Read off "Goals conceded" it is
 * the clean-sheet number — the backend deliberately knows nothing about clean
 * sheets, so this is where that meaning gets applied.
 */
export const matchSummaryStatSchema = z.object({
    stat_field_id: z.string(),
    name: z.string(),
    name_singular: z.string().default(""),
    short_label: z.string(),
    unit: z.string(),
    value_type: z.enum(STAT_VALUE_TYPES),
    total: decimalNumber,
    entries_count: z.number(),
    zero_count: z.number(),
})

export type MatchSummaryStat = z.infer<typeof matchSummaryStatSchema>

export const matchSummarySchema = z.object({
    total_matches: z.number(),
    wins: z.number(),
    losses: z.number(),
    draws: z.number(),
    minutes_total: z.number(),
    /** Null means nobody has rated a match — an empty state, not a zero. */
    average_rating: z.number().nullable(),
    /** Last 10 ratings, OLDEST FIRST, nulls kept so gaps render honestly. */
    form: z.array(z.number().nullable()),
    stats: z.array(matchSummaryStatSchema),
    clean_sheets: z.number().default(0),
    hat_tricks: z.number().default(0),
    captain_count: z.number().default(0),
    player_of_match_count: z.number().default(0),
    goals_for: z.number().default(0),
    goals_against: z.number().default(0),
    /** How many matches have a score: all the two totals above speak for. */
    scored_matches: z.number().default(0),
    /** The season it is now, a calendar year. */
    current_season: z.number().nullable().default(null),
})

export type MatchSummary = z.infer<typeof matchSummarySchema>

/**
 * The same block as somebody else sees it, on `/matches/summary/<username>`.
 * The streak rides along because that is what a visiting coach reads it for.
 */
export const playerMatchSummarySchema = matchSummarySchema.extend({
    username: z.string(),
    current_streak_weeks: z.number(),
    longest_streak_weeks: z.number(),
    is_owner: z.boolean(),
})

export type PlayerMatchSummary = z.infer<typeof playerMatchSummarySchema>

// ── Diary settings ────────────────────────────────────────────

export const matchDiarySettingsSchema = z.object({
    showcase_summary: z.boolean(),
    /** Derived server-side from match dates — never writable. */
    current_streak_weeks: z.number(),
    longest_streak_weeks: z.number(),
    last_logged_at: z.string().nullable(),
    /** Whether to offer "Show your season on your profile?" (the server's rule). */
    should_prompt_showcase: z.boolean().default(false),
    showcase_prompt_dismissed_at: z.string().nullable().default(null),
    updated_at: z.string(),
})

export type MatchDiarySettings = z.infer<typeof matchDiarySettingsSchema>

// ── List filters ──────────────────────────────────────────────

/**
 * What the filter row produces and the list query keys on. All three are
 * "unset means everything", and they drive SERVER params rather than filtering
 * a loaded page — the list is paginated, so filtering client-side would only
 * ever filter the pages already fetched.
 */
export type MatchListFilters = {
    status?: MatchStatus
    year?: number
    sportId?: string
}

// ── Form schema ───────────────────────────────────────────────

/** `<input type="date">` gives `YYYY-MM-DD`, which also sorts lexicographically. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** `<input type="time">` gives `HH:MM`; the API also accepts `HH:MM:SS`. */
const ISO_TIME = /^\d{2}:\d{2}(:\d{2})?$/

/** Digits and nothing else — a whole, non-negative number. */
const WHOLE_NUMBER = /^\d+$/

/**
 * Today as a LOCAL `YYYY-MM-DD`.
 *
 * Deliberately not `toISOString().slice(0, 10)`, which is UTC: east of
 * Greenwich that returns YESTERDAY for most of the evening, and a player
 * logging a match at 11pm would be told they cannot have played it yet. The
 * diary's dates are calendar days in the player's own week, so they are read
 * from the local clock.
 */
export const todayIso = (): string => {
    const now = new Date()
    return [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, "0"),
        String(now.getDate()).padStart(2, "0"),
    ].join("-")
}

/** One stat as the form holds it — the value stays a string while being typed. */
export const matchStatFormSchema = z.object({
    stat_field_id: z.string().min(1),
    /**
     * "" means "not logged" and is dropped by `toCreateMatchPayload`.
     *
     * Whether decimals are allowed is NOT decided here: it depends on the
     * catalog row's `value_type`, which this schema has no access to. The form
     * holds that rule at the keystroke (see `sanitizeStatInput`), and the
     * server holds it for real. What is left here is the part that is true of
     * every stat whatever its type — a number, not negative, inside the
     * column's range.
     */
    value: z.string().superRefine((raw, ctx) => {
        const trimmed = raw.trim()
        if (!trimmed) return

        const parsed = Number(trimmed)

        if (!Number.isFinite(parsed)) {
            ctx.addIssue({ code: "custom", message: "Enter a number" })
            return
        }

        if (parsed < 0) {
            ctx.addIssue({ code: "custom", message: "Can't be negative" })
            return
        }

        if (parsed > MAX_STAT_VALUE) {
            ctx.addIssue({
                code: "custom",
                message: `Keep it under ${MAX_STAT_VALUE}`,
            })
        }
    }),
})

export type MatchStatFormValue = z.infer<typeof matchStatFormSchema>

/**
 * One side of a score as the form holds it: digits, or "" for "not set yet". A
 * string so a blank is a blank and never a zero nobody entered.
 */
const scoreField = (max: number) =>
    z
        .string()
        .refine(
            (raw) =>
                !raw.trim() ||
                (WHOLE_NUMBER.test(raw.trim()) && Number(raw.trim()) <= max),
            `Enter a number from 0 to ${max}`
        )

/** One goal's row: how it went in, and when. A row with no method is unsaid. */
export const matchGoalFormSchema = z.object({
    method: z.enum([...GOAL_METHODS, ""]),
    minute: z
        .string()
        .refine(
            (raw) =>
                !raw.trim() ||
                (WHOLE_NUMBER.test(raw.trim()) &&
                    Number(raw.trim()) >= 1 &&
                    Number(raw.trim()) <= MAX_GOAL_MINUTE),
            `Enter a minute from 1 to ${MAX_GOAL_MINUTE}`
        ),
})

export type MatchGoalFormValue = z.infer<typeof matchGoalFormSchema>

/**
 * A pasted video link as it is sent: "youtu.be/x" gets its https://, because
 * the server only takes https and a phone's address bar hides the scheme.
 */
export const normalizeVideoUrl = (raw: string): string => {
    const url = raw.trim()
    if (!url) return ""
    if (/^http:\/\//i.test(url)) return url.replace(/^http:/i, "https:")
    if (/^[a-z][a-z\d+.-]*:/i.test(url)) return url
    return `https://${url}`
}

const isHttpsUrl = (url: string): boolean => {
    try {
        const parsed = new URL(url)
        return parsed.protocol === "https:" && parsed.hostname.includes(".")
    } catch {
        return false
    }
}

/**
 * The add/edit form's SHAPE.
 *
 * Empty strings rather than `undefined` for the optional fields, so
 * react-hook-form has a stable controlled value for every input.
 * `toCreateMatchPayload` in the api module is what turns this into a body.
 *
 * Photos are not in here: they upload while the player types, so
 * `useMatchPhotos` owns them and hands the finished list over at save.
 *
 * The cross-field rules live in `makeMatchEntryFormSchema` below, because they
 * need to know what is being logged.
 */
const matchEntryFormBaseSchema = z.object({
    sport: z.string().min(1, "Pick a sport"),

    status: z.enum(MATCH_STATUSES),

    date: z
        .string()
        .min(1, "Add the match date")
        .regex(ISO_DATE, "Enter a valid date"),
    /** "" means no kick-off time was set. */
    kickoff_time: z.union([z.string().regex(ISO_TIME, "Enter a valid time"), z.literal("")]),

    /**
     * The team is EITHER a career club (`career_entry`, its id) OR typed
     * (`team_name`). The picker keeps one of them blank; both blank is "not said".
     */
    career_entry: z.string(),
    team_name: z
        .string()
        .max(MAX_TEAM_NAME_LENGTH, `Keep the team under ${MAX_TEAM_NAME_LENGTH} characters`),

    opponent_name: z
        .string()
        .max(
            MAX_OPPONENT_NAME_LENGTH,
            `Keep the opponent under ${MAX_OPPONENT_NAME_LENGTH} characters`
        ),

    team_score: scoreField(MAX_SCORE),
    opponent_score: scoreField(MAX_SCORE),
    decided_on_penalties: z.boolean(),
    team_penalties: scoreField(MAX_PENALTIES),
    opponent_penalties: scoreField(MAX_PENALTIES),

    /** Only used by a sport with no score (cricket). Otherwise the score decides. */
    result: z.enum(MATCH_RESULTS),

    match_type: z.enum(MATCH_TYPES),
    match_format: z.enum(MATCH_FORMATS),
    venue_type: z.enum([...VENUE_TYPES, ""]),
    competition_name: z
        .string()
        .max(
            MAX_COMPETITION_LENGTH,
            `Keep the competition under ${MAX_COMPETITION_LENGTH} characters`
        ),
    venue: z
        .string()
        .max(MAX_VENUE_LENGTH, `Keep the venue under ${MAX_VENUE_LENGTH} characters`),

    appearance: z.enum([...APPEARANCES, ""]),
    /**
     * Kept as a string so an emptied number input is "" and not NaN. "" means
     * "not recorded"; the server takes null for that.
     */
    minutes_played: z
        .string()
        .refine(
            (raw) => !raw.trim() || WHOLE_NUMBER.test(raw.trim()),
            "Minutes played has to be a whole number, and not negative"
        ),

    /** A position id, or "" for none. */
    position: z.string(),
    is_captain: z.boolean(),
    is_player_of_match: z.boolean(),

    /** null when unrated — a rating widget has a genuine "not set". */
    self_rating: z
        .number()
        .int("Your rating has to be a whole number")
        .min(SELF_RATING_MIN, `Rate the match from ${SELF_RATING_MIN} to ${SELF_RATING_MAX}`)
        .max(SELF_RATING_MAX, `Rate the match from ${SELF_RATING_MIN} to ${SELF_RATING_MAX}`)
        .nullable(),

    notes: z
        .string()
        .max(
            MAX_NOTES_LENGTH,
            `Keep your notes under ${MAX_NOTES_LENGTH} characters`
        ),

    video_url: z
        .string()
        .max(MAX_VIDEO_URL_LENGTH, "The video link is too long")
        .refine((raw) => {
            const url = normalizeVideoUrl(raw)
            return !url || isHttpsUrl(url)
        }, "Add a full video link that starts with https://"),

    /** One row per goal, in order. Rows past "My goals" are never sent. */
    goals: z.array(matchGoalFormSchema),

    stats: z.array(matchStatFormSchema),
})

export type MatchEntryFormValues = z.infer<typeof matchEntryFormBaseSchema>

/** One of the player's own stats as typed, or 0 (none, blank or not a number). */
export const myStatOf = (
    values: Pick<MatchEntryFormValues, "stats">,
    fieldId: string | undefined
): number => {
    if (!fieldId) return 0
    const raw = values.stats.find((stat) => stat.stat_field_id === fieldId)?.value
    const value = Number(raw?.trim() || 0)
    return Number.isFinite(value) ? value : 0
}

/** The player's own goals as typed, or 0. `goalsFieldId` is the sport's Goals stat. */
export const myGoalsOf = (
    values: Pick<MatchEntryFormValues, "stats">,
    goalsFieldId: string | undefined
): number => myStatOf(values, goalsFieldId)

/** The player's own assists as typed, or 0. `assistsFieldId` is the sport's Assists stat. */
export const myAssistsOf = (
    values: Pick<MatchEntryFormValues, "stats">,
    assistsFieldId: string | undefined
): number => myStatOf(values, assistsFieldId)

/** Both sides of the score are filled in with whole numbers. */
export const isScoreSet = (
    values: Pick<MatchEntryFormValues, "team_score" | "opponent_score">
): boolean =>
    WHOLE_NUMBER.test(values.team_score.trim()) &&
    WHOLE_NUMBER.test(values.opponent_score.trim())

/**
 * The result a score gives, or null while the score is not complete. The server
 * works it out the same way (`rules.result_of`) and its answer is the one that
 * is kept; this is the live pill.
 */
export const resultFromScore = (
    values: Pick<
        MatchEntryFormValues,
        | "team_score"
        | "opponent_score"
        | "decided_on_penalties"
        | "team_penalties"
        | "opponent_penalties"
    >
): MatchResult | null => {
    if (!isScoreSet(values)) return null
    let team = Number(values.team_score)
    let opponent = Number(values.opponent_score)
    if (team === opponent && values.decided_on_penalties) {
        if (!values.team_penalties.trim() || !values.opponent_penalties.trim()) return "draw"
        team = Number(values.team_penalties)
        opponent = Number(values.opponent_penalties)
    }
    return team > opponent ? "win" : team < opponent ? "loss" : "draw"
}

export type MatchEntryFormContext = {
    /**
     * True when the form was opened on a fixture that ALREADY EXISTS.
     *
     * This exists for one case, and it is the case the whole feature is built
     * around: an OVERDUE fixture. Its date is in the past by definition — that
     * is what makes it overdue — so the "a fixture cannot be in the past" rule
     * would refuse to save the very rows the diary keeps asking the player to
     * come back and log. The rule is a guardrail for somebody SCHEDULING a
     * match, and it is only applied there.
     */
    isExistingFixture?: boolean
    /** The sport's `score_required`. Until its catalog has loaded, yes. */
    scoreRequired?: boolean
    /** The sport's Goals stat, for "my goals ≤ the team's". */
    goalsFieldId?: string
    /**
     * The sport's Assists stat. With goalsFieldId it adds "my goals + assists ≤
     * the team's" (the server's GOALS_AND_ASSISTS_OVER_SCORE): one player can't
     * score and assist the same goal. Only a sport with both stats gets it.
     */
    assistsFieldId?: string
}

/**
 * The add/edit form's rules.
 *
 * Two kinds of rule live here and it is worth knowing which is which.
 *
 * MIRRORED FROM THE SERVER — a SCHEDULED match cannot carry a result, minutes,
 * a rating or stats (`MatchService._assert_scheduled_is_blank`), and a PLAYED
 * one needs its score, whose shootout needs a level score and a winner
 * (`_settle_score`). Re-stating them here only moves the message earlier.
 *
 * NOT A SERVER RULE — the two date checks. The API will happily accept a match
 * played next Tuesday; these are the client saying "you probably meant the
 * other mode", and they name the mode in the message rather than just refusing.
 * Nothing breaks server-side if they are ever relaxed.
 */
export const makeMatchEntryFormSchema = (
    context: MatchEntryFormContext = {}
) =>
    matchEntryFormBaseSchema.superRefine((values, ctx) => {
        const issue = (path: keyof MatchEntryFormValues, message: string) =>
            ctx.addIssue({ code: "custom", path: [path], message })

        const today = todayIso()
        // A malformed date already has its own message; comparing it as a
        // string would only stack a second, more confusing one on top.
        const dateIsUsable = ISO_DATE.test(values.date)

        if (values.status !== "scheduled") {
            if (dateIsUsable && values.date > today) {
                issue(
                    "date",
                    "That's in the future — switch to Upcoming to add it as a fixture"
                )
            }

            if (context.scoreRequired === false) return

            if (!isScoreSet(values)) {
                issue("team_score", SCORE_REQUIRED_MESSAGE)
                return
            }

            const level = Number(values.team_score) === Number(values.opponent_score)
            if (level && values.decided_on_penalties) {
                const team = values.team_penalties.trim()
                const opponent = values.opponent_penalties.trim()
                if (!team || !opponent) {
                    issue("team_penalties", "Add the penalty score for both teams.")
                } else if (Number(team) === Number(opponent)) {
                    issue(
                        "team_penalties",
                        "A penalty shootout has a winner — the two penalty scores can't be the same."
                    )
                }
            }

            const teamScore = Number(values.team_score)
            const goals = myGoalsOf(values, context.goalsFieldId)
            if (goals > teamScore) {
                issue("stats", GOALS_OVER_SCORE_MESSAGE)
            } else if (
                context.goalsFieldId &&
                context.assistsFieldId &&
                goals + myAssistsOf(values, context.assistsFieldId) > teamScore
            ) {
                // After the goals rule, so a goals-only problem keeps its own sentence.
                issue("stats", GOALS_AND_ASSISTS_OVER_SCORE_MESSAGE)
            }
            return
        }

        if (
            dateIsUsable &&
            !context.isExistingFixture &&
            values.date < today
        ) {
            issue(
                "date",
                "That's in the past — switch to Played to log a match you've played"
            )
        }

        if (values.result !== "na") {
            issue("result", "A scheduled match has no result yet")
        }

        if (values.team_score.trim() || values.opponent_score.trim()) {
            issue("team_score", "Add the score once you've played this match")
        }

        if (values.minutes_played.trim()) {
            issue("minutes_played", "Add minutes once you've played this match")
        }

        if (values.self_rating !== null) {
            issue("self_rating", "Rate the match once you've played it")
        }

        if (values.stats.some((stat) => stat.value.trim())) {
            issue("stats", "Add stats once you've played this match")
        }
    })

/** The rules as they apply to a NEW entry. */
export const matchEntryFormSchema = makeMatchEntryFormSchema()

/** A blank form — also the shape `reset()` takes when logging a new match. */
export const emptyMatchEntryForm = (
    overrides: Partial<MatchEntryFormValues> = {}
): MatchEntryFormValues => ({
    sport: "",
    status: DEFAULT_MATCH_STATUS,
    date: "",
    kickoff_time: "",
    career_entry: "",
    team_name: "",
    opponent_name: "",
    team_score: "",
    opponent_score: "",
    decided_on_penalties: false,
    team_penalties: "",
    opponent_penalties: "",
    result: DEFAULT_MATCH_RESULT,
    match_type: DEFAULT_MATCH_TYPE,
    match_format: DEFAULT_MATCH_FORMAT,
    venue_type: "",
    competition_name: "",
    venue: "",
    appearance: "",
    minutes_played: "",
    position: "",
    is_captain: false,
    is_player_of_match: false,
    self_rating: null,
    notes: "",
    video_url: "",
    goals: [],
    stats: [],
    ...overrides,
})

const numberToField = (value: number | null): string =>
    value === null ? "" : String(value)

/**
 * Fill the form from an existing entry, for the edit flow — including the
 * promote-a-fixture flow, where the form opens on a SCHEDULED entry and the
 * player flips it to played in the same submission.
 */
export const matchEntryToForm = (entry: MatchEntry): MatchEntryFormValues => ({
    sport: entry.sport.id,
    status: entry.status,
    date: entry.date,
    // The API sends HH:MM:SS; <input type="time"> wants HH:MM.
    kickoff_time: entry.kickoff_time ? entry.kickoff_time.slice(0, 5) : "",
    career_entry: entry.career_entry?.id ?? "",
    team_name: entry.career_entry ? "" : entry.team_name,
    opponent_name: entry.opponent_name,
    team_score: numberToField(entry.team_score),
    opponent_score: numberToField(entry.opponent_score),
    decided_on_penalties: entry.decided_on_penalties,
    team_penalties: numberToField(entry.team_penalties),
    opponent_penalties: numberToField(entry.opponent_penalties),
    result: entry.result,
    match_type: entry.match_type,
    match_format: entry.match_format,
    venue_type: entry.venue_type,
    competition_name: entry.competition_name,
    venue: entry.venue,
    appearance: entry.appearance,
    minutes_played: numberToField(entry.minutes_played),
    position: entry.position?.id ?? "",
    is_captain: entry.is_captain,
    is_player_of_match: entry.is_player_of_match,
    self_rating: entry.self_rating,
    notes: entry.notes,
    video_url: entry.video_url,
    goals: entry.goals.map((goal) => ({
        method: goal.method,
        minute: numberToField(goal.minute),
    })),
    stats: entry.stats.map((stat) => ({
        stat_field_id: stat.stat_field_id,
        value: String(stat.value),
    })),
})

/**
 * Fill the form from an "Up next" fixture: date, team, opponent, competition,
 * format and venue, which is everything "Add result" prefills.
 *
 * Everything a fixture CAN'T have — score, result, minutes, rating, stats — is
 * blank here because it is blank server-side too, so those are safe to send.
 * Its photos are the one thing this shape does not know; see the sheet's save.
 */
export const upcomingMatchToForm = (
    fixture: UpcomingMatch
): MatchEntryFormValues =>
    emptyMatchEntryForm({
        sport: fixture.sport.id,
        status: "scheduled",
        date: fixture.date,
        kickoff_time: fixture.kickoff_time
            ? fixture.kickoff_time.slice(0, 5)
            : "",
        career_entry: fixture.career_entry?.id ?? "",
        team_name: fixture.career_entry ? "" : fixture.team_name,
        opponent_name: fixture.opponent_name,
        match_type: fixture.match_type,
        match_format: fixture.match_format,
        venue_type: fixture.venue_type,
        competition_name: fixture.competition_name,
        venue: fixture.venue,
        position: fixture.position?.id ?? "",
        notes: fixture.notes,
    })

// ── Advanced stats (Pro: person.match_stats) ──────────────────

/**
 * `GET /matches/insights`. The owner's alone, and never a 403: without
 * person.match_stats the answer is `locked` with the match count and NOTHING
 * else, for the teaser. `season` is a year or "all".
 */
export const MATCH_STATS_FEATURE = "person.match_stats"

const insightSeasonSchema = z.union([z.number(), z.literal("all")])

export const matchInsightBestSchema = z.object({
    value: decimalNumber,
    match_id: z.string(),
    /** `YYYY-MM-DD`. */
    date: z.string(),
    opponent_name: z.string(),
})

export type MatchInsightBest = z.infer<typeof matchInsightBestSchema>

export const matchInsightStatSchema = z.object({
    field_id: z.string(),
    name: z.string(),
    name_singular: z.string().default(""),
    short_label: z.string(),
    unit: z.string(),
    value_type: z.enum(STAT_VALUE_TYPES),
    total: decimalNumber,
    /** Over every match in scope. Null only when there are none. */
    per_match: z.number().nullable(),
    /** Integer stats over the matches WITH minutes; null otherwise. */
    per_90: z.number().nullable(),
    best: matchInsightBestSchema.nullable(),
})

export type MatchInsightStat = z.infer<typeof matchInsightStatSchema>

const matchInsightsLockedSchema = z.object({
    locked: z.literal(true),
    sport_id: z.string().nullable(),
    season: insightSeasonSchema,
    matches: z.number(),
})

/**
 * How many of a row's matches have a score; read it through `scoreTotal`. An
 * older server doesn't say, and then no total is claimed.
 */
const scoredMatches = z.number().default(0)

/** W-D-L and goals of one bucket ("Home", "7-a-side"). */
const insightSplitSchema = z.object({
    label: z.string(),
    matches: z.number(),
    wins: z.number(),
    draws: z.number(),
    losses: z.number(),
    goals_for: z.number(),
    goals_against: z.number(),
    scored_matches: scoredMatches,
})

export type MatchInsightSplit = z.infer<typeof insightSplitSchema>

const matchInsightOpponentSchema = z.object({
    opponent_name: z.string(),
    matches: z.number(),
    wins: z.number(),
    draws: z.number(),
    losses: z.number(),
    goals_for: z.number(),
    goals_against: z.number(),
    scored_matches: scoredMatches,
    my_goals: z.number(),
    my_assists: z.number(),
    /** `YYYY-MM-DD`. */
    last_played: z.string(),
})

export type MatchInsightOpponent = z.infer<typeof matchInsightOpponentSchema>

const seasonSideSchema = z.object({
    season: z.number(),
    matches: z.number(),
    wins: z.number(),
    draws: z.number(),
    losses: z.number(),
    goals_for: z.number(),
    goals_against: z.number(),
    scored_matches: scoredMatches,
    minutes: z.number(),
    goals: z.number(),
    assists: z.number(),
    goals_per_90: z.number().nullable(),
    assists_per_90: z.number().nullable(),
    average_rating: z.number().nullable(),
    win_pct: z.number().nullable(),
})

export type MatchSeasonSide = z.infer<typeof seasonSideSchema>

const seasonCompareSchema = z.object({
    season: z.number(),
    previous_season: z.number(),
    /** Null when that season has no matches. */
    this: seasonSideSchema.nullable(),
    last: seasonSideSchema.nullable(),
})

export type MatchSeasonCompare = z.infer<typeof seasonCompareSchema>

const matchInsightsUnlockedSchema = z.object({
    locked: z.literal(false),
    sport_id: z.string().nullable(),
    season: insightSeasonSchema,
    matches: z.number(),
    minutes_total: z.number(),
    matches_with_minutes: z.number(),
    per_stat: z.array(matchInsightStatSchema),
    rating: z.object({
        average: z.number().nullable(),
        /** The last ten RATED matches, oldest first. */
        trend: z.array(
            z.object({ match_id: z.string(), date: z.string(), rating: z.number() })
        ),
    }),
    by_month: z.array(
        z.object({
            /** `YYYY-MM`. */
            month: z.string(),
            matches: z.number(),
            wins: z.number(),
            draws: z.number(),
            losses: z.number(),
            minutes: z.number(),
        })
    ),
    by_match_type: z.array(
        z.object({
            match_type: z.string(),
            label: z.string(),
            matches: z.number(),
            wins: z.number(),
            draws: z.number(),
            losses: z.number(),
        })
    ),
    by_format: z
        .array(insightSplitSchema.extend({ match_format: z.string() }))
        .default([]),
    by_venue_type: z
        .array(insightSplitSchema.extend({ venue_type: z.string() }))
        .default([]),
    /** Most played first. */
    head_to_head: z.array(matchInsightOpponentSchema).default([]),
    season_compare: seasonCompareSchema.nullable().default(null),
    /** How the goals with details went in, most first. */
    goals_by_method: z
        .array(z.object({ method: z.string(), label: z.string(), goals: z.number() }))
        .default([]),
    previous: z
        .object({
            season: z.number(),
            matches: z.number(),
            per_stat: z.array(
                z.object({ field_id: z.string(), per_match: z.number().nullable() })
            ),
        })
        .nullable(),
})

export const matchInsightsSchema = z.discriminatedUnion("locked", [
    matchInsightsLockedSchema,
    matchInsightsUnlockedSchema,
])

// ── Season report and share cards ─────────────────────────────

const playerBlockSchema = z.object({
    name: z.string(),
    username: z.string().nullable(),
    photo_url: z.string().nullable(),
    position: z.string().nullable(),
})

/** One match as the report and the season card print it. */
export const matchRowSchema = z.object({
    match_id: z.string(),
    date: z.string(),
    team: z.string(),
    opponent_name: z.string(),
    competition_name: z.string(),
    match_type: z.string(),
    match_type_label: z.string(),
    score_display: z.string().nullable(),
    result: z.enum(MATCH_RESULTS),
    minutes_played: z.number().nullable(),
    goals: z.number(),
    assists: z.number(),
    self_rating: z.number().nullable(),
    highlights: highlightsSchema,
})

export type MatchRow = z.infer<typeof matchRowSchema>

const seasonTotalsSchema = z.object({
    matches: z.number(),
    wins: z.number(),
    draws: z.number(),
    losses: z.number(),
    minutes: z.number(),
    goals: z.number(),
    assists: z.number(),
    goals_for: z.number(),
    goals_against: z.number(),
    scored_matches: scoredMatches,
    average_rating: z.number().nullable(),
})

export type SeasonTotals = z.infer<typeof seasonTotalsSchema>

const seasonHighlightsSchema = z.object({
    hat_tricks: z.number(),
    clean_sheets: z.number(),
    player_of_match: z.number(),
    captain: z.number(),
    penalty_wins: z.number(),
})

export type SeasonHighlights = z.infer<typeof seasonHighlightsSchema>

/** `GET /matches/report`: one calendar year, ready to print (Pro: person.match_report). */
export const seasonReportSchema = z.object({
    season: z.number(),
    player: playerBlockSchema,
    teams: z.array(z.string()),
    totals: seasonTotalsSchema,
    stats: z.array(
        z.object({
            field_id: z.string(),
            name: z.string(),
            name_singular: z.string().default(""),
            unit: z.string(),
            value_type: z.enum(STAT_VALUE_TYPES),
            total: z.number(),
            per_90: z.number().nullable(),
        })
    ),
    highlights: seasonHighlightsSchema,
    best_matches: z.array(matchRowSchema),
    by_month: z.array(seasonTotalsSchema.extend({ month: z.string() })),
    matches: z.array(matchRowSchema),
    /** Every year with a played match, newest first: the picker. */
    seasons: z.array(z.number()).default([]),
})

export type SeasonReport = z.infer<typeof seasonReportSchema>

/** What the plan lets a card look like. The route obeys it; the sheet only shows it. */
const cardDesignsSchema = z.object({
    allowed: z.array(z.string()),
    all: z.array(z.string()),
    can_hide_mark: z.boolean(),
})

export const matchCardSchema = matchRowSchema.extend({
    match_format: z.string(),
    match_format_label: z.string(),
    venue_type: z.string(),
    team_score: z.number().nullable(),
    opponent_score: z.number().nullable(),
    decided_on_penalties: z.boolean(),
    team_penalties: z.number().nullable(),
    opponent_penalties: z.number().nullable(),
    player: playerBlockSchema,
    designs: cardDesignsSchema,
})

export type MatchCardData = z.infer<typeof matchCardSchema>

export const seasonCardSchema = z.object({
    season: z.number(),
    player: playerBlockSchema,
    totals: seasonTotalsSchema,
    highlights: seasonHighlightsSchema,
    best_match: matchRowSchema.nullable(),
    designs: cardDesignsSchema,
})

export type SeasonCardData = z.infer<typeof seasonCardSchema>

// ── The player card (GET /matches/card/player) ────────────────

/** The looks, in the order the share sheet offers them. Free keeps the first. */
export const PLAYER_CARD_DESIGNS = ["ultimate", "black", "milestone", "scout", "retro"] as const
export type PlayerCardDesign = (typeof PLAYER_CARD_DESIGNS)[number]

/** By matches played: 1 starter, 5 bronze, 10 silver, 15 gold, 30 green. None → null. */
export const PLAYER_CARD_TIERS = ["starter", "bronze", "silver", "gold", "green"] as const
export type PlayerCardTier = (typeof PLAYER_CARD_TIERS)[number]

export const PLAYER_MILESTONE_KINDS = ["hat_trick", "potm", "badge"] as const
export type PlayerMilestoneKind = (typeof PLAYER_MILESTONE_KINDS)[number]

const playerCardMilestoneSchema = z.object({
    /** "match:<uuid>:hat_trick" | "match:<uuid>:potm" | "badge:<uuid>": the sheet sends it back. */
    id: z.string(),
    kind: z.enum(PLAYER_MILESTONE_KINDS),
    title: z.string(),
    date: z.string(),
    /** The match, for the match kinds. */
    match: matchRowSchema.nullable(),
    /** The badge, for a badge. */
    badge: z.object({ name: z.string(), tier: z.string(), icon: z.string() }).nullable(),
})

export type PlayerCardMilestone = z.infer<typeof playerCardMilestoneSchema>

export const playerCardSchema = z.object({
    season: z.number(),
    /**
     * A minor's photo, age group, birth year and measurements come back null
     * (`is_limited_view`): the card is an image anybody can be sent.
     */
    player: playerBlockSchema.extend({
        /** "FWD", "MID", "DEF", "GK", "LW", "STR"…; null with no position. */
        position_short: z.string().nullable(),
        /** A Goalkeeper or a Defender: clean sheets count for them. */
        keeps_clean_sheets: z.boolean(),
        age_group: z.string().nullable(),
        birth_year: z.number().nullable(),
        height_cm: z.number().nullable(),
        weight_kg: z.number().nullable(),
        city: z.string().nullable(),
        /** Upper case, "IN". */
        country_code: z.string().nullable(),
        /** The current club; `initials` by crestInitials' rule (the server's twin). */
        club: z.object({ name: z.string(), initials: z.string() }).nullable(),
        /** Their public Sports CV opens for anyone: the QR may point there. */
        cv_public: z.boolean(),
        is_limited_view: z.boolean(),
    }),
    totals: seasonTotalsSchema,
    highlights: seasonHighlightsSchema,
    badges_earned: z.number(),
    rating: z.object({
        /** Over the rated matches, one decimal. */
        average: z.number().nullable(),
        rated_matches: z.number(),
        /** average × 20, once 3 matches are rated; null draws "NEW". */
        number: z.number().nullable(),
    }),
    tier: z.enum(PLAYER_CARD_TIERS).nullable(),
    tier_label: z.string().nullable(),
    /** The stat Goatza Black leads with; "matches" when everything else is 0. */
    headline: z.object({
        key: z.enum(["goals", "assists", "clean_sheets", "matches"]),
        value: z.number(),
        label: z.string(),
    }),
    /** This season's moments, newest first, at most 10. */
    milestones: z.array(playerCardMilestoneSchema),
    /** The one `?milestone=` named, else the newest, else null. */
    milestone: playerCardMilestoneSchema.nullable(),
    designs: cardDesignsSchema,
})

export type PlayerCardData = z.infer<typeof playerCardSchema>

export type MatchInsights = z.infer<typeof matchInsightsSchema>
export type MatchInsightsUnlocked = z.infer<typeof matchInsightsUnlockedSchema>
