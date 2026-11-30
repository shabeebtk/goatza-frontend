import { Suspense } from "react"
import type { Metadata } from "next"
import BoostsPage from "@/features/boosts/components/BoostsPage/BoostsPage"

export const metadata: Metadata = {
  title: "Boosts · Goatza",
}

interface PageProps {
  params: Promise<{ id: string }>
}

/** The club's boosts. Any member may open it; stopping one is for billing.manage. */
export default async function OrganizationBoostsRoute({ params }: PageProps) {
  const { id } = await params
  return (
    <Suspense fallback={null}>
      <BoostsPage account={{ kind: "organization", orgId: id }} />
    </Suspense>
  )
}
