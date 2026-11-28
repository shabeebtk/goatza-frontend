/**
 * Renders one legal document: header, body, and links to the other policies.
 *
 * COLOCATED with the route group rather than living in `src/features/legal/`,
 * which is the usual home for real code. There is no feature here — no hooks,
 * no api calls, no state, nothing a second caller could reuse — only the markup
 * that goes with `layout.module.css`. Splitting the two across folders would
 * mean the component and the stylesheet that defines its prose could drift
 * apart for no benefit.
 *
 * The page itself is DocumentArticle, shared with the payment policies and the
 * About and Contact pages. What is legal-specific is here: the version line.
 *
 * A server component with no interactivity, so the four pages ship no
 * JavaScript of their own and read correctly with JS disabled.
 */

import {
  formatLegalDate,
  getLegalDocument,
  stripDocumentHeading,
  type LegalSlug,
} from "@/shared/services/legal"

import DocumentArticle, { MarkdownBody, otherDocuments } from "./DocumentArticle"
import styles from "./layout.module.css"

export default function LegalDocumentView({ slug }: { slug: LegalSlug }) {
  const document = getLegalDocument(slug)

  return (
    <DocumentArticle
      title={document.title}
      meta={
        <>
          Version {document.version}
          <span className={styles.metaDivider} aria-hidden="true">
            ·
          </span>
          Last updated{" "}
          <time dateTime={document.lastUpdated}>
            {formatLegalDate(document.lastUpdated)}
          </time>
        </>
      }
      links={otherDocuments(`/${slug}`)}
    >
      <MarkdownBody content={stripDocumentHeading(document.content)} />
    </DocumentArticle>
  )
}
