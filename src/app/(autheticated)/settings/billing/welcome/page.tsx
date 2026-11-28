// ─────────────────────────────────────────────────────────────
// After checkout: the person's result screen (?status=failed&reason=…)
// ─────────────────────────────────────────────────────────────

import type { Metadata } from "next"
import BillingResultScreen from "@/features/plans/components/BillingResult/BillingResultScreen"

export const metadata: Metadata = {
  title: "Payment · Goatza",
}

interface PageProps {
  searchParams: Promise<{ status?: string; reason?: string }>
}

export default async function BillingWelcomeRoute({ searchParams }: PageProps) {
  const { status, reason } = await searchParams
  return (
    <BillingResultScreen
      account={{ kind: "person" }}
      failed={status === "failed"}
      reason={typeof reason === "string" ? reason : ""}
    />
  )
}
