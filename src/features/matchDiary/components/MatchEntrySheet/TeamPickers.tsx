"use client"

/**
 * The two sheets the match-up block opens: "Your team" and "Opponent". They
 * pick the same values the form always had (career_entry / team_name and
 * opponent_name); only the way of picking is new.
 *
 * Built from the pieces the shared Select uses for its phone sheet: the
 * overlay transitions, a counted scroll lock, Esc and the back gesture close
 * it, and focus goes back to the name button that opened it. It sits at
 * --z-select-panel, over the log sheet, like the Sport and Position selects.
 *
 * Nothing here is a <form>: React sends a portal's events up the COMPONENT
 * tree, so a submit in here would also submit the match. Enter is handled on
 * the input instead.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react"
import { Icon } from "@iconify/react"
import { useFormContext, useWatch } from "react-hook-form"

import {
    BackdropTransition,
    OverlayPresence,
    SheetTransition,
} from "@/shared/components/ui/Overlay"
import Portal from "@/shared/components/ui/Portal/Portal"
import { blurActiveInput, keepFocusProps } from "@/shared/hooks/keepFocus"
import { useBackToClose } from "@/shared/hooks/useBackToClose"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import { useVisualViewport } from "@/shared/hooks/useVisualViewport"

import {
    MAX_OPPONENT_NAME_LENGTH,
    MAX_TEAM_NAME_LENGTH,
    type MatchEntryFormValues,
} from "../../types"
import TeamCrest from "../TeamCrest/TeamCrest"
import type { TeamChoice } from "./diaryHints"
import styles from "./MatchEntrySheet.module.css"

const SET = { shouldDirty: true, shouldValidate: true } as const

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Open / close for one picker, and the button it hands focus back to. One
 * history entry while it is up, so the phone's back gesture closes the picker
 * and not the match being logged under it. The caller owns the button's ref:
 * an object that carries a ref cannot be read during render (React Compiler).
 */
export function usePicker(buttonRef: RefObject<HTMLButtonElement | null>) {
    const [open, setOpen] = useState(false)
    const { requestClose } = useBackToClose(() => setOpen(false), { enabled: open })

    const close = useCallback(() => {
        requestClose()
        buttonRef.current?.focus({ preventScroll: true })
    }, [buttonRef, requestClose])

    return { open, show: () => setOpen(true), close }
}

/**
 * Held for as long as the sheet is mounted, so the lock lets go when it has
 * finished sliding away. The visible area is what the backdrop is sized from:
 * with the keyboard up, the input and the first rows stay above the keys.
 */
function SheetChrome() {
    useBodyScrollLock()
    useVisualViewport()
    return null
}

function PickerSheet({
    open,
    title,
    onClose,
    children,
}: {
    open: boolean
    title: string
    onClose: () => void
    children: ReactNode
}) {
    // Esc closes the picker and NOTHING else. On the document, in the capture
    // phase, so it runs before the log sheet's own Esc (on the window) would
    // ask whether to throw the whole match away.
    useEffect(() => {
        if (!open) return
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return
            event.stopPropagation()
            event.preventDefault()
            onClose()
        }
        document.addEventListener("keydown", onKeyDown, true)
        return () => document.removeEventListener("keydown", onKeyDown, true)
    }, [open, onClose])

    return (
        <OverlayPresence>
            {open && (
                <Portal>
                    <SheetChrome />
                    <BackdropTransition
                        className={styles.pickerBackdrop}
                        onClick={(event) => {
                            if (event.target === event.currentTarget) onClose()
                        }}
                    >
                        <SheetTransition
                            modalFrom={640}
                            className={styles.pickerSheet}
                            role="dialog"
                            aria-modal="true"
                            aria-label={title}
                        >
                            <div className={styles.pickerHeader}>
                                <span className={styles.pickerSpacer} />
                                <h2 className={styles.pickerTitle}>{title}</h2>
                                <button
                                    type="button"
                                    className={styles.pickerClose}
                                    onClick={onClose}
                                    aria-label="Close"
                                >
                                    <Icon icon="mdi:close" width={20} height={20} />
                                </button>
                            </div>
                            {children}
                        </SheetTransition>
                    </BackdropTransition>
                </Portal>
            )}
        </OverlayPresence>
    )
}

/** One tappable row: a crest, the name, a check on the current one. */
function PickerRow({
    name,
    side,
    selected,
    onPick,
}: {
    name: string
    side: "mine" | "opponent"
    selected: boolean
    onPick: () => void
}) {
    return (
        <button
            type="button"
            className={styles.pickerRow}
            aria-pressed={selected}
            title={name}
            // Tapped while the keyboard is up: the input keeps focus until the
            // pick is made, so the sheet does not jump under the finger.
            {...keepFocusProps}
            onClick={onPick}
        >
            <TeamCrest name={name} side={side} size="sm" />
            <span className={styles.pickerRowName}>{name}</span>
            {selected && (
                <Icon
                    icon="mdi:check"
                    width={18}
                    height={18}
                    className={styles.pickerCheck}
                    aria-hidden="true"
                />
            )}
        </button>
    )
}

/** "Use 'Kerala Blasters Youth'": the typed name, as typed. */
function UseTypedRow({ typed, onUse }: { typed: string; onUse: () => void }) {
    return (
        <button
            type="button"
            className={`${styles.pickerRow} ${styles.pickerUse}`}
            {...keepFocusProps}
            onClick={onUse}
        >
            <Icon icon="mdi:plus" width={18} height={18} aria-hidden="true" />
            <span className={styles.pickerRowName}>Use &lsquo;{typed}&rsquo;</span>
        </button>
    )
}

function ClearRow({ label, onClear }: { label: string; onClear: () => void }) {
    return (
        <button
            type="button"
            className={`${styles.pickerRow} ${styles.pickerClear}`}
            {...keepFocusProps}
            onClick={onClear}
        >
            <Icon icon="mdi:close-circle-outline" width={18} height={18} aria-hidden="true" />
            <span className={styles.pickerRowName}>{label}</span>
        </button>
    )
}

/**
 * The name being typed, and whether it has been typed in yet. The input starts
 * with the current name so a typo can be fixed, but the list is only narrowed
 * once the player types: opening the sheet must show every choice.
 */
function useTyped(start: string) {
    const [typed, setTyped] = useState(start)
    const [edited, setEdited] = useState(false)
    return {
        typed,
        query: edited ? typed.trim().toLowerCase() : "",
        edited,
        onChange: (value: string) => {
            setTyped(value)
            setEdited(true)
        },
    }
}

// ── Your team ─────────────────────────────────────────────────

function TeamPickerBody({ teams, close }: { teams: TeamChoice[]; close: () => void }) {
    const { control, setValue } = useFormContext<MatchEntryFormValues>()
    const careerEntry = useWatch({ control, name: "career_entry" })
    const teamName = useWatch({ control, name: "team_name" })
    const input = useTyped(careerEntry ? "" : teamName)

    const shown = teams.filter((team) => !input.query || team.name.toLowerCase().includes(input.query))
    const clubs = shown.filter((team) => team.careerEntry)
    const recent = shown.filter((team) => !team.careerEntry)
    const typed = input.typed.trim()
    const exact = teams.find((team) => sameName(team.name, typed))

    const isCurrent = (team: TeamChoice) =>
        team.careerEntry
            ? team.careerEntry === careerEntry
            : !careerEntry && sameName(team.name, teamName)

    const done = () => {
        blurActiveInput()
        close()
    }

    /** ONE of the two, always: a club from the career, or a typed name. */
    const choose = (team: TeamChoice | null) => {
        setValue("career_entry", team?.careerEntry ?? "", SET)
        setValue("team_name", team && !team.careerEntry ? team.name : "", SET)
        done()
    }

    const pickTyped = () => {
        if (!typed) return
        // Typing a team is saying it isn't the linked club.
        setValue("career_entry", "", SET)
        setValue("team_name", typed, SET)
        done()
    }

    return (
        <>
            <div className={styles.pickerInputRow}>
                <input
                    className={styles.input}
                    placeholder="Type a team name"
                    aria-label="Type a team name"
                    maxLength={MAX_TEAM_NAME_LENGTH}
                    autoComplete="off"
                    enterKeyHint="done"
                    value={input.typed}
                    onChange={(event) => input.onChange(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key !== "Enter") return
                        event.preventDefault()
                        if (exact) choose(exact)
                        else pickTyped()
                    }}
                />
            </div>
            <div className={styles.pickerList} onScroll={blurActiveInput}>
                {input.edited && typed && !exact && (
                    <UseTypedRow typed={typed} onUse={pickTyped} />
                )}

                {clubs.length > 0 && (
                    <section aria-label="Your clubs">
                        <h3 className={styles.pickerSection}>Your clubs</h3>
                        {clubs.map((team) => (
                            <PickerRow
                                key={team.careerEntry}
                                name={team.name}
                                side="mine"
                                selected={isCurrent(team)}
                                onPick={() => choose(team)}
                            />
                        ))}
                    </section>
                )}

                {recent.length > 0 && (
                    <section aria-label="Recent teams">
                        <h3 className={styles.pickerSection}>Recent teams</h3>
                        {recent.map((team) => (
                            <PickerRow
                                key={team.name}
                                name={team.name}
                                side="mine"
                                selected={isCurrent(team)}
                                onPick={() => choose(team)}
                            />
                        ))}
                    </section>
                )}

                {teams.length === 0 && (
                    <p className={styles.pickerHint}>
                        Add your clubs to your career to pick them here
                    </p>
                )}

                {(careerEntry || teamName.trim()) && (
                    <ClearRow label="No team" onClear={() => choose(null)} />
                )}
            </div>
        </>
    )
}

export function TeamPickerSheet({
    open,
    close,
    teams,
}: {
    open: boolean
    close: () => void
    /** From teamChoices(): career clubs (with careerEntry) and recent typed teams. */
    teams: TeamChoice[]
}) {
    return (
        <PickerSheet open={open} title="Your team" onClose={close}>
            <TeamPickerBody teams={teams} close={close} />
        </PickerSheet>
    )
}

// ── Opponent ──────────────────────────────────────────────────

function OpponentPickerBody({ names, close }: { names: string[]; close: () => void }) {
    const { control, setValue } = useFormContext<MatchEntryFormValues>()
    const opponent = useWatch({ control, name: "opponent_name" })
    const input = useTyped(opponent)
    const inputRef = useRef<HTMLInputElement | null>(null)

    // The one thing this sheet is for is typing a name, so the keyboard comes
    // up with it. The caret goes to the end, after the name already there.
    useEffect(() => {
        const node = inputRef.current
        if (!node) return
        node.focus({ preventScroll: true })
        node.setSelectionRange(node.value.length, node.value.length)
    }, [])

    const shown = names.filter((name) => !input.query || name.toLowerCase().includes(input.query))
    const typed = input.typed.trim()
    const exact = names.find((name) => sameName(name, typed))

    const set = (name: string) => {
        setValue("opponent_name", name, SET)
        blurActiveInput()
        close()
    }

    return (
        <>
            <div className={styles.pickerInputRow}>
                <input
                    ref={inputRef}
                    className={styles.input}
                    placeholder="Who did you play?"
                    aria-label="Who did you play?"
                    maxLength={MAX_OPPONENT_NAME_LENGTH}
                    autoComplete="off"
                    enterKeyHint="done"
                    value={input.typed}
                    onChange={(event) => input.onChange(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key !== "Enter") return
                        event.preventDefault()
                        // A name played before keeps the spelling it was saved
                        // with, so its matches stay together.
                        if (exact) set(exact)
                        else if (typed) set(typed)
                    }}
                />
            </div>
            <div className={styles.pickerList} onScroll={blurActiveInput}>
                {input.edited && typed && !exact && (
                    <UseTypedRow typed={typed} onUse={() => set(typed)} />
                )}

                {shown.length > 0 && (
                    <section aria-label="Recent opponents">
                        <h3 className={styles.pickerSection}>Recent opponents</h3>
                        {shown.map((name) => (
                            <PickerRow
                                key={name}
                                name={name}
                                side="opponent"
                                selected={sameName(name, opponent)}
                                onPick={() => set(name)}
                            />
                        ))}
                    </section>
                )}

                {opponent.trim() && <ClearRow label="Clear" onClear={() => set("")} />}
            </div>
        </>
    )
}

export function OpponentPickerSheet({
    open,
    close,
    names,
}: {
    open: boolean
    close: () => void
    /** Opponents played before, most recent first (hints.opponents). */
    names: string[]
}) {
    return (
        <PickerSheet open={open} title="Opponent" onClose={close}>
            <OpponentPickerBody names={names} close={close} />
        </PickerSheet>
    )
}
