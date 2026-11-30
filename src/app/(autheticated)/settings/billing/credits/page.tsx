// ─────────────────────────────────────────────────────────────
// Settings → Billing → Credits: the person's wallet
// ─────────────────────────────────────────────────────────────

import type { Metadata } from "next"
import WalletPage from "@/features/plans/credits/components/WalletPage/WalletPage"

export const metadata: Metadata = {
  title: "Credits · Goatza",
}

export default function CreditsRoute() {
  return <WalletPage account={{ kind: "person" }} />
}
