// ─────────────────────────────────────────────────────────────
// One of the person's receipts, printable
// ─────────────────────────────────────────────────────────────

import type { Metadata } from "next"
import ReceiptPage from "@/features/plans/components/ReceiptPage/ReceiptPage"

export const metadata: Metadata = {
  title: "Receipt · Goatza",
}

interface PageProps {
  params: Promise<{ paymentId: string }>
}

export default async function ReceiptRoute({ params }: PageProps) {
  const { paymentId } = await params
  return <ReceiptPage account={{ kind: "person" }} paymentId={paymentId} />
}
