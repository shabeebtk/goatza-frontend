/**
 * /pricing: the plans, for players and for clubs.
 *
 * In `(public)` because it is meant to be found and shared, and listed in
 * PublicShell's CONTENT_FIRST_ROUTES so it never waits behind a profile skeleton.
 * "pricing" is reserved as a username on both sides (app/[username] RESERVED,
 * shared/constants/username and the backend's RESERVED_USERNAMES).
 *
 * The plans are read on the server and cached for five minutes. `?for=` is read
 * here too, so a link to the club plans is the club plans in the HTML and not a
 * flash of the player ones.
 */

import type { Metadata } from "next"

import PricingPage from "@/features/plans/components/PricingPage/PricingPage"
import { audienceFromParam } from "@/features/plans/format"
import { fetchPublicPlans } from "@/features/plans/services/publicPlans.api"
import { siteOrigin } from "@/features/profile/services/publicProfile.api"

const TITLE = "Goatza Pro — pricing"
const DESCRIPTION =
  "Player Pro and Club Pro: what each plan includes, what it costs, and what stays free for everyone on Goatza."

export async function generateMetadata(): Promise<Metadata> {
  const origin = siteOrigin()
  const plans = await fetchPublicPlans()

  return {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: `${origin}/pricing` },
    // Only a page with plans on it is worth finding. No answer from the API reads
    // the same as plans not being open yet, here and on the page.
    robots: plans?.pricing_visible ? undefined : { index: false },
    openGraph: {
      type: "website",
      title: TITLE,
      description: DESCRIPTION,
      url: `${origin}/pricing`,
      siteName: "Goatza",
    },
  }
}

export default async function PricingRoute({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [plans, params] = await Promise.all([fetchPublicPlans(), searchParams])
  const asked = Array.isArray(params.for) ? params.for[0] : params.for

  return <PricingPage plans={plans} initialAudience={audienceFromParam(asked)} />
}
