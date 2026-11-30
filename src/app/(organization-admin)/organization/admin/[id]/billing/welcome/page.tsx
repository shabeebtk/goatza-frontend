import type { Metadata } from "next"
import BillingResultScreen from "@/features/plans/components/BillingResult/BillingResultScreen"

export const metadata: Metadata = {
  title: "Payment · Goatza",
}

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ status?: string; reason?: string }>
}

export default async function OrganizationBillingWelcomeRoute({ params, searchParams }: PageProps) {
  const [{ id }, { status, reason }] = await Promise.all([params, searchParams])
  return (
    <BillingResultScreen
      account={{ kind: "organization", orgId: id }}
      failed={status === "failed"}
      reason={typeof reason === "string" ? reason : ""}
    />
  )
}
