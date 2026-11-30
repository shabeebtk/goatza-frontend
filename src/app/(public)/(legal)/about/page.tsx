/**
 * About Goatza — /about
 *
 * One of the pages a payment provider checks before it activates a seller.
 * "about" is a username a person could otherwise hold: it is reserved on the
 * backend, in shared/constants/username and in app/[username] RESERVED.
 */

import type { Metadata } from "next"

import { siteOrigin } from "@/features/profile/services/publicProfile.api"

import AboutView, { ABOUT_TITLE } from "../AboutView"

const DESCRIPTION =
  "Goatza is a sports network: players show their career and highlights and apply to trials; clubs and academies run trials, squads and their page."

export function generateMetadata(): Metadata {
  const origin = siteOrigin()

  return {
    title: ABOUT_TITLE,
    description: DESCRIPTION,
    robots: { index: true, follow: true },
    alternates: { canonical: `${origin}/about` },
    openGraph: {
      type: "website",
      title: ABOUT_TITLE,
      description: DESCRIPTION,
      url: `${origin}/about`,
      siteName: "Goatza",
    },
  }
}

export default function AboutPage() {
  return <AboutView />
}
