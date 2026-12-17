"use client"

import { useEffect } from "react"

import { OverlayPresence } from "@/shared/components/ui/Overlay"

import { useUpgradeSheetStore } from "../../store/upgradeSheet.store"
import UpgradeSheet from "./UpgradeSheet"

/**
 * Decides whether the upgrade sheet is up. Mounted once per signed-in shell:
 * AuthGuard, beside the legal gate, and PublicShell's signed-in branch, which has
 * no AuthGuard. Never both at once.
 *
 * Renders nothing, and reads nothing but the store, until there is a refusal.
 */
export default function UpgradeSheetGate() {
  const payload = useUpgradeSheetStore((s) => s.payload)
  const close = useUpgradeSheetStore((s) => s.close)

  // The shell going away (a sign-out, another route group) takes the sheet with
  // it. Left in the store, the next person to sign in on this device would meet
  // the last one's refusal.
  useEffect(() => close, [close])

  // The presence keeps the sheet mounted while it slides away; its scroll
  // lock and history entry go after the exit.
  return (
    <OverlayPresence>
      {payload && <UpgradeSheet payload={payload} onClose={close} />}
    </OverlayPresence>
  )
}
