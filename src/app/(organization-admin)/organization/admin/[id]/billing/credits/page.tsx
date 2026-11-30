import type { Metadata } from "next"
import WalletPage from "@/features/plans/credits/components/WalletPage/WalletPage"

export const metadata: Metadata = {
  title: "Credits · Goatza",
}

interface PageProps {
  params: Promise<{ id: string }>
}

/** The club's wallet. Any member may open it; buying is for billing.manage. */
export default async function OrganizationCreditsRoute({ params }: PageProps) {
  const { id } = await params
  return <WalletPage account={{ kind: "organization", orgId: id }} />
}
