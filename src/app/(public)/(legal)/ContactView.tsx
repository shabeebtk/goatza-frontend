/**
 * /contact: how to reach the people behind Goatza.
 *
 * The email and phone are the link text itself, so they can be read and copied
 * as well as tapped. Every detail comes from config/business.ts, the one place
 * those details live.
 */

import Link from "next/link"

import { LEGAL_LABELS } from "@/features/legal/constants"
import { BUSINESS } from "@/config/business"
import { COMPANY_PAGES } from "@/shared/constants/companyPages"

import DocumentArticle from "./DocumentArticle"
import styles from "./layout.module.css"

export const PAYMENT_QUESTION_NOTE =
  "For a payment question, include the email you signed up with and the payment ID from your receipt."

export default function ContactView() {
  // Shown only once it is filled in before launch (see config/business.ts).
  const seller = BUSINESS.sellerName.trim()

  return (
    <DocumentArticle
      title="Contact"
      links={[
        COMPANY_PAGES.about,
        COMPANY_PAGES.refund,
        COMPANY_PAGES.shipping,
        { href: "/terms", label: LEGAL_LABELS.terms },
        { href: "/privacy", label: LEGAL_LABELS.privacy },
      ]}
      linksLabel="About Goatza and our policies"
      // The body already has its own row for it.
      showReportLink={false}
    >
      <dl className={styles.details}>
        <div className={styles.detailRow}>
          <dt className={styles.detailLabel}>Email</dt>
          <dd className={styles.detailValue}>
            <a className={styles.detailLink} href={`mailto:${BUSINESS.supportEmail}`}>
              {BUSINESS.supportEmail}
            </a>
          </dd>
        </div>
        <div className={styles.detailRow}>
          <dt className={styles.detailLabel}>Phone</dt>
          <dd className={styles.detailValue}>
            <a className={styles.detailLink} href={`tel:${BUSINESS.supportPhoneE164}`}>
              {BUSINESS.supportPhone}
            </a>
          </dd>
        </div>
        {seller && (
          <div className={styles.detailRow}>
            <dt className={styles.detailLabel}>Operated by</dt>
            <dd className={styles.detailValue}>{seller}</dd>
          </div>
        )}
        <div className={styles.detailRow}>
          <dt className={styles.detailLabel}>Location</dt>
          <dd className={styles.detailValue}>{BUSINESS.location}</dd>
        </div>
        <div className={styles.detailRow}>
          <dt className={styles.detailLabel}>App issues</dt>
          <dd className={styles.detailValue}>
            <Link className={styles.detailLink} href="/report-problem">
              Report a problem
            </Link>
          </dd>
        </div>
      </dl>

      <div className={styles.prose}>
        <p>{PAYMENT_QUESTION_NOTE}</p>
      </div>
    </DocumentArticle>
  )
}
