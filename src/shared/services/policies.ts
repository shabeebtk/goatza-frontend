/**
 * The payment policies (Payments & cancellation, Shipping & delivery), read off
 * disk.
 *
 * SERVER ONLY, like legal.ts: node's fs, so a client import is a build error.
 *
 * ── Not legal documents ──────────────────────────────────────────
 *
 * Modelled on legal.ts, minus the two things that make those four special:
 * there is no version constant and nothing here is tied to the consent gate.
 * These pages say how paying works, and editing them must never ask anybody to
 * accept anything again. Keep them out of LEGAL_DOCUMENTS.
 *
 * ── Placeholders ─────────────────────────────────────────────────
 *
 * The files write {{supportEmail}} and friends instead of the details
 * themselves, so config/business.ts stays the one place they live. An unknown
 * placeholder throws: this runs at build time, and a red build beats a live page
 * that prints "{{supportEmial}}" to a payment provider's reviewer.
 */

import fs from "node:fs"
import path from "node:path"

import matter from "gray-matter"

import { BUSINESS, operatedBy } from "@/config/business"

/**
 * Route segment → file, the same split legal.ts makes. The segments are
 * hyphenated, so they can never collide with a username ([a-z0-9_]).
 */
export const POLICY_DOCUMENTS = {
  "refund-policy": "payments-cancellation",
  "shipping-policy": "shipping-delivery",
} as const

export type PolicySlug = keyof typeof POLICY_DOCUMENTS

export type PolicyDocument = {
  title: string
  /** ISO date, from the frontmatter's `updated`. */
  updated: string
  /** The body with every placeholder filled. */
  content: string
}

/** What each {{name}} becomes. */
export const POLICY_PLACEHOLDERS: Record<string, string> = {
  brand: BUSINESS.brand,
  supportEmail: BUSINESS.supportEmail,
  supportPhone: BUSINESS.supportPhone,
  location: BUSINESS.location,
  operatedBy: operatedBy(),
}

const CONTENT_DIR = path.join(process.cwd(), "src", "content", "policies")

export function policyFilePath(slug: PolicySlug): string {
  return path.join(CONTENT_DIR, `${POLICY_DOCUMENTS[slug]}.md`)
}

/** Replaces every {{name}}. Throws on a name it does not know. */
export function fillPlaceholders(
  text: string,
  values: Record<string, string> = POLICY_PLACEHOLDERS,
): string {
  return text.replace(/\{\{\s*([A-Za-z]+)\s*\}\}/g, (match, name: string) => {
    const value = values[name]
    if (value === undefined) {
      throw new Error(`Unknown placeholder ${match} in a policy document`)
    }
    return value
  })
}

/** One policy, parsed and filled. Throws if the file or its frontmatter is incomplete. */
export function getPolicyDocument(slug: PolicySlug): PolicyDocument {
  const file = policyFilePath(slug)
  const { data, content } = matter(fs.readFileSync(file, "utf8"))

  const title = typeof data.title === "string" ? data.title : ""
  const updated = typeof data.updated === "string" ? data.updated : ""

  if (!title || !updated) {
    throw new Error(
      `Policy document "${slug}" is missing frontmatter (title/updated) in ${file}`,
    )
  }

  return { title, updated, content: fillPlaceholders(content) }
}
