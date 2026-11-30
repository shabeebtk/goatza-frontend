/**
 * Shipping & delivery — /shipping-policy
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

const SLUG = "shipping-policy" as const
const DESCRIPTION =
  "Goatza is an online service and nothing physical is shipped. Pro is on your account as soon as the payment succeeds."

export function generateMetadata(): Metadata {
  const document = getPolicyDocument(SLUG)
  const origin = siteOrigin()

  return {
    title: `${document.title} · Goatza`,
    description: DESCRIPTION,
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

export default function ShippingPolicyPage() {
  return <PolicyDocumentView slug={SLUG} />
}
