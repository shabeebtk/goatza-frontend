"use client"

import { useState } from "react"
import { Icon } from "@iconify/react"

import { Button } from "@/shared/components/ui"
import { OverlayPresence } from "@/shared/components/ui/Overlay"
import TrainingShareSheet from "./TrainingShareSheet"

/** "Share" plus the sheet it opens. Only for a session the server has (the card is read from it). */
export default function ShareSessionButton({
    sessionId,
    localDate,
    variant = "outline",
    fullWidth = true,
}: {
    sessionId: string
    localDate: string
    variant?: "primary" | "outline"
    fullWidth?: boolean
}) {
    const [open, setOpen] = useState(false)
    return (
        <>
            <Button
                variant={variant}
                fullWidth={fullWidth}
                leftIcon={<Icon icon="mdi:share-variant-outline" width={20} height={20} />}
                onClick={() => setOpen(true)}
            >
                Share
            </Button>
            <OverlayPresence>
                {open && <TrainingShareSheet sessionId={sessionId} localDate={localDate} onClose={() => setOpen(false)} />}
            </OverlayPresence>
        </>
    )
}
