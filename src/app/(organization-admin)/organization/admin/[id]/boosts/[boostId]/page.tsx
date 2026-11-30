import type { Metadata } from "next"
import BoostResultsPage from "@/features/boosts/components/BoostResultsPage/BoostResultsPage"

export const metadata: Metadata = {
  title: "Boost results · Goatza",
}

interface PageProps {
  params: Promise<{ id: string; boostId: string }>
}

/** One of the club's boosts. The server's boost_ended / boost_stopped link for a club. */
export default async function OrganizationBoostResultsRoute({ params }: PageProps) {
  const { id, boostId } = await params
  return <BoostResultsPage account={{ kind: "organization", orgId: id }} boostId={boostId} />
}
