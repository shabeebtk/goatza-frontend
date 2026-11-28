/**
 * Payments & cancellation — /refund-policy
 *
 * One of the pages a payment provider checks before it activates a seller.
 * Static, read off disk at build time like /terms, but NOT a legal document:
 * no version, no consent tie (see shared/services/policies.ts).
 *
 * The segment has a hyphen, which a username ([a-z0-9_]) can never have, so it
 * cannot collide with a profile and needs no entry in app/[username] RESERVED.
 */

import type { Metadata } from "next"

import { siteOrigin } from "@/features/profile/services/publicProfile.api"
import { getPolicyDocument } from "@/shared/services/policies"

import PolicyDocumentView from "../PolicyDocumentView"

const SLUG = "refund-policy" as const
const DESCRIPTION =
  "How paying for Goatza Pro works: renewals, cancelling anytime, refunds for a double or late charge, and failed renewals."

export function generateMetadata(): Metadata {
  const document = getPolicyDocument(SLUG)
  const origin = siteOrigin()

  return {
    title: `${document.title} · Goatza`,
    description: DESCRIPTION,
    // Indexable, like the legal documents: a payment provider and a customer
    // both expect to find it.
    robots: { index: true, follow: true },
    alternates: { canonical: `${origin}/${SLUG}` },
    openGraph: {
      type: "article",
      title: `${document.title} · Goatza`,
      description: DESCRIPTION,
      url: `${origin}/${SLUG}`,
      siteName: "Goatza",
    },
  }
}

export default function RefundPolicyPage() {
  return <PolicyDocumentView slug={SLUG} />
}
