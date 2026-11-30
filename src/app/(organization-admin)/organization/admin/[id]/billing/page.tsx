import type { Metadata } from "next"
import BillingPage from "@/features/plans/components/BillingPage/BillingPage"

export const metadata: Metadata = {
  title: "Billing · Goatza",
}

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function OrganizationBillingRoute({ params }: PageProps) {
  const { id } = await params
  return <BillingPage account={{ kind: "organization", orgId: id }} />
}
