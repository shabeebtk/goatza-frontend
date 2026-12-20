"use client"

/**
 * Sends the matches saved on this phone. Mounted once in AppShell, beside
 * TrainingSyncRunner; renders nothing. It runs when auth has settled with a
 * user (the next app open), when the phone comes back online, when the app
 * comes back on screen, and every minute while something is waiting.
 */

import { useEffect, useRef } from "react"
import { useQueryClient } from "@tanstack/react-query"

import { useToast } from "@/shared/components/ui/Toast/Toast"
import { useAuthStore } from "@/store/auth.store"

import { useMyMatchOutbox } from "../../store/matchOutbox.store"
import { flushMatchOutbox } from "../../store/matchOutboxSync"

const POLL_MS = 60_000

export default function MatchSyncRunner() {
    const qc = useQueryClient()
    const { show } = useToast()
    const userId = useAuthStore((s) => (s.isLoading ? null : s.user?.id ?? null))
    const { pending } = useMyMatchOutbox()
    const hasPending = pending.length > 0

    const flushRef = useRef<(force?: boolean) => void>(() => undefined)
    useEffect(() => {
        flushRef.current = (force = false) => {
            void flushMatchOutbox(qc, { force }).then((saved) => {
                if (saved > 0) {
                    show({
                        title: saved === 1 ? "Match sent" : `${saved} matches sent`,
                        message: "Your diary is up to date.",
                        variant: "success",
                    })
                }
            })
        }
    }, [qc, show])

    useEffect(() => {
        if (!userId) return
        flushRef.current(true)
        const onOnline = () => flushRef.current(true)
        const onVisible = () => {
            if (document.visibilityState === "visible") flushRef.current()
        }
        window.addEventListener("online", onOnline)
        document.addEventListener("visibilitychange", onVisible)
        return () => {
            window.removeEventListener("online", onOnline)
            document.removeEventListener("visibilitychange", onVisible)
        }
    }, [userId])

    useEffect(() => {
        if (!userId || !hasPending) return
        const id = window.setInterval(() => flushRef.current(), POLL_MS)
        return () => window.clearInterval(id)
    }, [userId, hasPending])

    return null
}
