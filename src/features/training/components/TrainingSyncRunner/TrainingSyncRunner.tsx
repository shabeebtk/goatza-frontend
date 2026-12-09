"use client"

/**
 * Sends sessions saved on this phone. Mounted once in AppShell; renders
 * nothing. It flushes the outbox:
 * - once auth has settled with a user (and again when the user changes);
 * - when the phone comes back online, and when the app comes back on screen;
 * - every 60 s while this user has pending items.
 * One flush at a time (outboxSync's lock). Sessions that went up in the
 * background say so with "Session synced".
 */

import { useEffect, useRef } from "react"
import { useQueryClient } from "@tanstack/react-query"

import { useToast } from "@/shared/components/ui/Toast/Toast"
import { useAuthStore } from "@/store/auth.store"

import { useMyOutbox } from "../../store/outbox.store"
import { flushOutbox } from "../../store/outboxSync"

const POLL_MS = 60_000

export default function TrainingSyncRunner() {
    const qc = useQueryClient()
    const { show } = useToast()
    const userId = useAuthStore((s) => (s.isLoading ? null : s.user?.id ?? null))
    const { pending } = useMyOutbox()
    const hasPending = pending.length > 0

    const flushRef = useRef<() => void>(() => undefined)
    useEffect(() => {
        flushRef.current = () => {
            void flushOutbox(qc).then((saved) => {
                if (saved > 0) {
                    show({
                        title: saved === 1 ? "Session synced" : `${saved} sessions synced`,
                        variant: "success",
                    })
                }
            })
        }
    }, [qc, show])

    useEffect(() => {
        if (!userId) return
        flushRef.current()
        const onOnline = () => flushRef.current()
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
