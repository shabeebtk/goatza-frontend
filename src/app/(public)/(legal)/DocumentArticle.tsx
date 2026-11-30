/**
 * The page every document in this route group is drawn in: a title, an
 * optional meta line, the body, and a footer of links to the other pages.
 *
 * LegalDocumentView (the four consent-versioned documents), PolicyDocumentView
 * (the two payment policies), AboutView and ContactView all render through it,
 * so the six documents and the two company pages cannot drift apart in layout.
 *
 * Colocated with layout.module.css for the reason LegalDocumentView gives: no
 * hooks, no api calls, no state, only the markup that goes with that
 * stylesheet. A server component; these pages ship no JavaScript of their own.
 */

import type { ReactNode } from "react"
import Link from "next/link"
import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"

import { LEGAL_LABELS } from "@/features/legal/constants"
import { COMPANY_PAGES } from "@/shared/constants/companyPages"

import styles from "./layout.module.css"

export type DocumentLink = { href: string; label: string }

/**
 * Every document page, in the order a footer lists them: the two that gate the
 * product, the two that explain how it is run, then the two about paying.
 */
export const DOCUMENT_NAV: DocumentLink[] = [
  { href: "/terms", label: LEGAL_LABELS.terms },
  { href: "/privacy", label: LEGAL_LABELS.privacy },
  { href: "/guidelines", label: LEGAL_LABELS.guidelines },
  { href: "/safety", label: LEGAL_LABELS.safety },
  { href: COMPANY_PAGES.refund.href, label: COMPANY_PAGES.refund.label },
  { href: COMPANY_PAGES.shipping.href, label: COMPANY_PAGES.shipping.label },
]

/** DOCUMENT_NAV without the page being read. */
export function otherDocuments(currentHref: string): DocumentLink[] {
  return DOCUMENT_NAV.filter((entry) => entry.href !== currentHref)
}

/** A markdown body in the prose styles. */
export function MarkdownBody({ content }: { content: string }) {
  return (
    <div className={styles.prose}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          // The one element that cannot reflow. It scrolls inside its own
          // box so a wide retention table never makes the whole page
          // scroll sideways on a phone.
          table: ({ children, ...props }) => (
            <div className={styles.tableWrap}>
              <table {...props}>{children}</table>
            </div>
          ),
        }}
      >
        {content}
      </Markdown>
    </div>
  )
}

export default function DocumentArticle({
  title,
  meta,
  links,
  linksLabel = "The rest of our policies",
  showReportLink = true,
  children,
}: {
  title: string
  /** The small line under the title (version, last updated). */
  meta?: ReactNode
  links: DocumentLink[]
  linksLabel?: string
  /** Off on a page whose body already points at /report-problem. */
  showReportLink?: boolean
  children: ReactNode
}) {
  return (
    <article className={styles.container}>
      <header className={styles.header}>
        <h1 className={styles.title}>{title}</h1>
        {meta && <p className={styles.meta}>{meta}</p>}
      </header>

      {children}

      <footer className={styles.footer}>
        <p className={styles.footerLabel}>{linksLabel}</p>
        <ul className={styles.footerLinks}>
          {links.map((entry) => (
            <li key={entry.href}>
              <Link className={styles.footerLink} href={entry.href}>
                {entry.label}
              </Link>
            </li>
          ))}
        </ul>

        {/* The other place a logged-out person already lands. Not a policy, so
            not a chip — a quiet line under them. Someone reading Terms because
            something went wrong is one of the few people who will ever need
            this, and they have no session to report from. */}
        {showReportLink && (
          <p className={styles.footerNote}>
            Something on Goatza broken?{" "}
            <Link className={styles.footerNoteLink} href="/report-problem">
              Report a problem
            </Link>
          </p>
        )}
      </footer>
    </article>
  )
}
