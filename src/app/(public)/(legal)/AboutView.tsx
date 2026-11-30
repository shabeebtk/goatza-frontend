/**
 * /about: what Goatza is and who runs it, in the document page's styles.
 *
 * Only what is true today: no numbers, no claims. Who runs it comes from
 * config/business.ts (operatedBy), the one place those details live.
 */

import Link from "next/link"

import { LEGAL_LABELS } from "@/features/legal/constants"
import { BUSINESS, operatedBy } from "@/config/business"
import { COMPANY_PAGES } from "@/shared/constants/companyPages"

import DocumentArticle from "./DocumentArticle"
import styles from "./layout.module.css"

export const ABOUT_TITLE = `About ${BUSINESS.brand}`

export default function AboutView() {
  return (
    <DocumentArticle
      title={ABOUT_TITLE}
      links={[
        COMPANY_PAGES.contact,
        { href: "/terms", label: LEGAL_LABELS.terms },
        { href: "/privacy", label: LEGAL_LABELS.privacy },
      ]}
      linksLabel="More from Goatza"
    >
      <div className={styles.prose}>
        <p>
          {BUSINESS.brand} is a sports network. Players show their career and highlights,
          and apply to trials. Clubs and academies run their trials, their squads and
          their page.
        </p>
        <p>
          {BUSINESS.brand} is free to use. Players and clubs can choose an optional Pro
          plan: see <Link href="/pricing">the plans and prices</Link>.
        </p>
        <p>{operatedBy()}</p>
      </div>
    </DocumentArticle>
  )
}
