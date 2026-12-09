"use client"

/**
 * "Session · 12:34 · Resume": the session in progress, from anywhere in the
 * app. Mounted in AppShell. Shown only for the signed-in user's own session,
 * while acting as themselves, and never on /training/live or another focused
 * page. Above the tab dock on a phone (the upload pill lives at the top there,
 * so the two never meet); under the nav from 768px, dropping below the upload
 * pill while that one shows.
 */

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Icon } from "@iconify/react"

import { isFocusedRoute } from "@/shared/components/layout/focusedRoutes"
import { useAuthStore } from "@/store/auth.store"

import { useNow } from "../../hooks/useNow"
import { useMyLiveSession } from "../../store/liveSession.store"
import { restRemainingMs } from "../../store/liveSessionLogic"
import { formatClock } from "../../utils/format"
import styles from "./LiveSessionPill.module.css"

export default function LiveSessionPill() {
    const pathname = usePathname() ?? ""
    const isPerson = useAuthStore((s) => s.actorType === "user")
    const session = useMyLiveSession()
    const hidden = !session || !isPerson || pathname.startsWith("/training/live") || isFocusedRoute(pathname)
    const now = useNow(1000, !hidden)

    if (hidden || !session) return null

    const elapsed = formatClock((now - session.startedAt) / 1000)
    const rest = session.rest ? restRemainingMs(session.rest, now) : 0

    return (
        <div className={styles.bar}>
            <Link
                href="/training/live"
                className={styles.pill}
                aria-label={`Training session in progress, ${elapsed}. Resume`}
            >
                <span className={styles.dot} aria-hidden="true" />
                <span className={styles.label}>Session · {elapsed}</span>
                {rest > 0 && (
                    <span className={styles.rest}>
                        <Icon icon="mdi:timer-sand" width={14} height={14} aria-hidden="true" />
                        Rest {formatClock(rest / 1000)}
                    </span>
                )}
                <span className={styles.resume}>Resume</span>
            </Link>
        </div>
    )
}
