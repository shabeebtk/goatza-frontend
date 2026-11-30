/**
 * Contact — /contact
 *
 * One of the pages a payment provider checks before it activates a seller.
 * "contact" is a username a person could otherwise hold: it is reserved on the
 * backend, in shared/constants/username and in app/[username] RESERVED.
 */

import type { Metadata } from "next"

import { siteOrigin } from "@/features/profile/services/publicProfile.api"

import ContactView from "../ContactView"

const TITLE = "Contact · Goatza"
const DESCRIPTION =
  "How to reach Goatza: email and phone for account, payment and app questions."

export function generateMetadata(): Metadata {
  const origin = siteOrigin()

  return {
    title: TITLE,
    description: DESCRIPTION,
    robots: { index: true, follow: true },
    alternates: { canonical: `${origin}/contact` },
    openGraph: {
      type: "website",
      title: TITLE,
      description: DESCRIPTION,
      url: `${origin}/contact`,
      siteName: "Goatza",
    },
  }
}

export default function ContactPage() {
  return <ContactView />
}
