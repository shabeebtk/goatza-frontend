"use client"

/** The one match / season share sheet, mounted in AppShell. See matchShare.store. */

import { OverlayPresence } from "@/shared/components/ui/Overlay"

import { useMatchShareStore } from "../../store/matchShare.store"
import MatchShareSheet from "./MatchShareSheet"

export default function MatchShareHost() {
    const target = useMatchShareStore((s) => s.target)
    const close = useMatchShareStore((s) => s.close)

    return (
        <OverlayPresence>
            {target && <MatchShareSheet target={target} onClose={close} />}
        </OverlayPresence>
    )
}
