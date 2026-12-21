/**
 * A team's crest: a shield in the side's colour with its initials. The rules
 * (which letters, which colour) are in crest.ts.
 *
 * An inline SVG, not an iconify icon: it has to draw with no network (a phone
 * logging a match on a bus) and in tests. Decorative, so hidden from screen
 * readers: the team's name is always printed beside it.
 */

import { crestColour, crestInitials, type CrestSide } from "./crest"
import styles from "./TeamCrest.module.css"

/** The shield, in a 48 × 56 box: flat top, pointed bottom. */
const SHIELD = "M24 2.5 L44.5 8.5 V26 C44.5 39.5 36 49.5 24 53.5 C12 49.5 3.5 39.5 3.5 26 V8.5 Z"

/** A five-point star, centred on the shield's face, for a team not named yet. */
const STAR =
    "M24 16.5 L27.2 23.1 L34.4 24 L29.1 29 L30.5 36.1 L24 32.6 L17.5 36.1 L18.9 29 L13.6 24 L20.8 23.1 Z"

/**
 * Letters per size, in the box's own units. A small crest is about 24px tall,
 * so its letters are drawn relatively larger, or three of them are a smudge.
 */
const FONT_SIZE: Record<"lg" | "sm", Record<number, number>> = {
    lg: { 1: 20, 2: 17, 3: 14 },
    sm: { 1: 22, 2: 19, 3: 16 },
}

export default function TeamCrest({
    name,
    side,
    size = "lg",
    className,
}: {
    name: string
    side: CrestSide
    /** "lg" (about 56px) in the log sheet and on the match page; "sm" (about 24px) in Up next. */
    size?: "lg" | "sm"
    className?: string
}) {
    const initials = crestInitials(name)
    const classes = `${styles.crest} ${size === "sm" ? styles.sm : styles.lg} ${className ?? ""}`

    // An opponent nobody has named: an empty outline, so it reads as a gap to fill.
    if (!initials && side === "opponent") {
        return (
            <svg
                className={classes}
                viewBox="0 0 48 56"
                aria-hidden="true"
                focusable="false"
                data-crest="empty"
            >
                <path d={SHIELD} className={styles.emptyShield} />
                <text
                    x="24"
                    y="29"
                    className={styles.letters}
                    style={{ fontSize: FONT_SIZE[size][1], fill: "var(--color-text-muted)" }}
                >
                    ?
                </text>
            </svg>
        )
    }

    return (
        <svg
            className={classes}
            viewBox="0 0 48 56"
            aria-hidden="true"
            focusable="false"
            data-crest={side}
        >
            {/* A style, not the fill attribute: an SVG presentation attribute
                does not resolve var(--…), and the player's colour is a token. */}
            <path d={SHIELD} style={{ fill: crestColour(name, side) }} />
            {initials ? (
                <text
                    x="24"
                    y="29"
                    className={styles.letters}
                    style={{
                        fontSize: FONT_SIZE[size][Math.min(3, Array.from(initials).length) || 1],
                        // The brand green is light in the dark theme, where white
                        // would wash out: --color-on-brand is the pair the app
                        // already uses for text on that green. Opponent colours
                        // are dark enough for white in both themes.
                        fill: side === "mine" ? "var(--color-on-brand)" : "#FFFFFF",
                    }}
                >
                    {initials}
                </text>
            ) : (
                <path d={STAR} style={{ fill: "var(--color-on-brand)" }} />
            )}
        </svg>
    )
}
