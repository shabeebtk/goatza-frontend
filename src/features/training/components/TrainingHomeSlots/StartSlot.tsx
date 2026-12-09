"use client"

/**
 * The home's start row: "Start empty session" and "Log a past session", or,
 * while this user has a session going, "Resume session · 12:34".
 */

import { Icon } from "@iconify/react"

import { Button } from "@/shared/components/ui"

import { useNow } from "../../hooks/useNow"
import { useStartSession } from "../../hooks/useStartSession"
import { useMyLiveSession } from "../../store/liveSession.store"
import { formatClock } from "../../utils/format"
import styles from "./TrainingHomeSlots.module.css"

export default function StartSlot() {
    const session = useMyLiveSession()
    const now = useNow(1000, Boolean(session))
    const start = useStartSession()

    if (session) {
        return (
            <div className={styles.start}>
                <Button
                    as="a"
                    href="/training/live"
                    fullWidth
                    size="lg"
                    leftIcon={<Icon icon="mdi:play-circle" width={22} height={22} />}
                >
                    Resume session · {formatClock((now - session.startedAt) / 1000)}
                </Button>
            </div>
        )
    }

    return (
        <div className={styles.start}>
            <Button
                fullWidth
                size="lg"
                leftIcon={<Icon icon="mdi:play" width={22} height={22} />}
                onClick={start.startEmpty}
            >
                Start empty session
            </Button>
            <Button
                as="a"
                href="/training/log"
                variant="outline"
                fullWidth
                size="lg"
                leftIcon={<Icon icon="mdi:calendar-edit" width={20} height={20} />}
            >
                Log a past session
            </Button>
            {start.dialog}
        </div>
    )
}
