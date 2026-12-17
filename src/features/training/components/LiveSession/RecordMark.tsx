"use client"

/**
 * The small trophy on a set's box when the value beats last time
 * (`recordFieldVsPrevious`). It pops in once when it appears (200 ms), and
 * simply appears with reduced motion. A hint while training, not a PB: the
 * done screen's "New bests" come from the server.
 */

import { Icon } from "@iconify/react"
import { LazyMotion, domAnimation, m, useReducedMotion, type Transition } from "motion/react"

import styles from "./LiveSession.module.css"

export const RECORD_LABEL = "Better than last time"

// Module constants, so a re-render of the row never restarts the pop.
const FROM = { scale: 0.4, opacity: 0 }
const POP = { scale: [0.4, 1.25, 1], opacity: 1 }
const POP_TRANSITION: Transition = { duration: 0.2, ease: "easeOut", times: [0, 0.6, 1] }
const STILL: Transition = { duration: 0 }

export default function RecordMark() {
    const reduced = useReducedMotion() === true
    return (
        <LazyMotion features={domAnimation}>
            <m.span
                className={styles.recordMark}
                role="img"
                aria-label={RECORD_LABEL}
                title={RECORD_LABEL}
                initial={reduced ? false : FROM}
                animate={POP}
                transition={reduced ? STILL : POP_TRANSITION}
            >
                <Icon icon="mdi:trophy" width={14} height={14} aria-hidden="true" />
            </m.span>
        </LazyMotion>
    )
}
