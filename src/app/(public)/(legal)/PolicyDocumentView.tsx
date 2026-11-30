/**
 * Renders one payment policy (/refund-policy, /shipping-policy).
 *
 * The same page as LegalDocumentView, minus the version: these are not part of
 * the consent-versioned set (see shared/services/policies.ts), so the meta line
 * is only when the text last changed.
 */

import { formatLegalDate } from "@/shared/services/legal"
import { getPolicyDocument, type PolicySlug } from "@/shared/services/policies"

import DocumentArticle, { MarkdownBody, otherDocuments } from "./DocumentArticle"

export default function PolicyDocumentView({ slug }: { slug: PolicySlug }) {
  const document = getPolicyDocument(slug)

  return (
    <DocumentArticle
      title={document.title}
      meta={
        <>
          Last updated{" "}
          <time dateTime={document.updated}>{formatLegalDate(document.updated)}</time>
        </>
      }
      links={otherDocuments(`/${slug}`)}
    >
      <MarkdownBody content={document.content} />
    </DocumentArticle>
  )
}
