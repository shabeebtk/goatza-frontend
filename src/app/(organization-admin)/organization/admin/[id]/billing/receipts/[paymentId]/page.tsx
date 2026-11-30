import type { Metadata } from "next"
import ReceiptPage from "@/features/plans/components/ReceiptPage/ReceiptPage"

export const metadata: Metadata = {
  title: "Receipt · Goatza",
}

interface PageProps {
  params: Promise<{ id: string; paymentId: string }>
}

export default async function OrganizationReceiptRoute({ params }: PageProps) {
  const { id, paymentId } = await params
  return <ReceiptPage account={{ kind: "organization", orgId: id }} paymentId={paymentId} />
}
