"use client"

import { useEffect } from "react"

import { OverlayPresence } from "@/shared/components/ui/Overlay"

import { useBoostSheetStore } from "../../store/boostSheet.store"
import BoostSheet from "./BoostSheet"

/**
 * Draws the Boost sheet while one is asked for (`openBoostSheet`). Mounted once
 * per signed-in shell, beside UpgradeSheetGate: AuthGuard, and PublicShell's
 * signed-in branch. Renders nothing, and reads nothing but the store, until
 * then. Keyed by the target, so a second request starts a fresh sheet.
 */
export default function BoostSheetGate() {
  const request = useBoostSheetStore((s) => s.request)
  const close = useBoostSheetStore((s) => s.close)

  // The shell going away (a sign-out, another route group) takes the sheet
  // with it.
  useEffect(() => close, [close])

  // The presence keeps the sheet mounted while it slides away; its scroll
  // lock and history entry go after the exit.
  return (
    <OverlayPresence>
      {request && (
        <BoostSheet
          key={`${request.targetType}:${request.targetId}`}
          request={request}
          onClose={close}
        />
      )}
    </OverlayPresence>
  )
}
