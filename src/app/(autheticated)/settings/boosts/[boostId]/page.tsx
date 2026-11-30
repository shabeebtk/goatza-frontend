import type { Metadata } from "next"
import BoostResultsPage from "@/features/boosts/components/BoostResultsPage/BoostResultsPage"

export const metadata: Metadata = {
  title: "Boost results · Goatza",
}

interface PageProps {
  params: Promise<{ boostId: string }>
}

/** One of the person's boosts. The server's boost_ended / boost_stopped link. */
export default async function BoostResultsRoute({ params }: PageProps) {
  const { boostId } = await params
  return <BoostResultsPage account={{ kind: "person" }} boostId={boostId} />
}
