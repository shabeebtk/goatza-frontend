// ─────────────────────────────────────────────────────────────
// Settings → Billing: the person's plan, payments and receipts
// ─────────────────────────────────────────────────────────────

import type { Metadata } from "next"
import BillingPage from "@/features/plans/components/BillingPage/BillingPage"

export const metadata: Metadata = {
  title: "Billing · Goatza",
}

export default function BillingRoute() {
  return <BillingPage account={{ kind: "person" }} />
}
