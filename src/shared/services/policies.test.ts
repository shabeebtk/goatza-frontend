/**
 * The payment policies: every placeholder is filled, and they stay out of the
 * consent-versioned legal set.
 *
 * The placeholder check reads the RAW files, so a {{name}} added to the
 * markdown without a value here fails a test rather than a build (the loader
 * throws on it) or, worse, a page.
 */

import fs from "node:fs"

import matter from "gray-matter"
import { describe, expect, it } from "vitest"

import { BUSINESS } from "@/config/business"
import { validateUsernameFormat } from "@/shared/constants/username"

import { LEGAL_DOCUMENTS } from "./legal"
import {
  fillPlaceholders,
  getPolicyDocument,
  POLICY_DOCUMENTS,
  POLICY_PLACEHOLDERS,
  policyFilePath,
  type PolicySlug,
} from "./policies"

const SLUGS = Object.keys(POLICY_DOCUMENTS) as PolicySlug[]

const placeholdersIn = (text: string) =>
  [...text.matchAll(/\{\{\s*([A-Za-z]+)\s*\}\}/g)].map((match) => match[1])

describe("policy documents", () => {
  it("are the two pages a payment provider checks for", () => {
    expect(SLUGS.sort()).toEqual(["refund-policy", "shipping-policy"])
  })

  it("are not part of the consent-versioned legal set", () => {
    // Editing these must never ask anybody to accept anything again.
    const legalKeys: string[] = Object.keys(LEGAL_DOCUMENTS)
    const legalFiles: string[] = Object.values(LEGAL_DOCUMENTS)

    for (const slug of SLUGS) {
      expect(legalKeys).not.toContain(slug)
      expect(legalFiles).not.toContain(POLICY_DOCUMENTS[slug])
    }
  })

  it.each(SLUGS)("%s can never be somebody's username", (slug) => {
    // A username is [a-z0-9_]: the hyphen is why the route needs no reserving.
    expect(slug).toContain("-")
    expect(validateUsernameFormat(slug)).not.toBeNull()
  })

  it.each(SLUGS)("%s uses only placeholders the loader knows", (slug) => {
    const raw = fs.readFileSync(policyFilePath(slug), "utf8")
    const used = placeholdersIn(matter(raw).content)

    expect(used.length).toBeGreaterThan(0)
    for (const name of used) {
      expect(Object.keys(POLICY_PLACEHOLDERS)).toContain(name)
    }
  })

  it.each(SLUGS)("%s has every placeholder filled, and no {{ survives", (slug) => {
    const document = getPolicyDocument(slug)

    expect(document.content).not.toContain("{{")
    expect(document.content).not.toContain("}}")
    expect(document.content).toContain(BUSINESS.supportEmail)
    expect(document.content).toContain(BUSINESS.supportPhone)
  })

  it.each(SLUGS)("%s has a title, an updated date and a body", (slug) => {
    const document = getPolicyDocument(slug)

    expect(document.title).not.toBe("")
    expect(document.updated).toBe("2026-11-26")
    expect(document.content.trim().length).toBeGreaterThan(200)
  })

  it("titles the pages the way the footers link them", () => {
    expect(getPolicyDocument("refund-policy").title).toBe("Payments & cancellation")
    expect(getPolicyDocument("shipping-policy").title).toBe("Shipping & delivery")
  })
})

describe("fillPlaceholders", () => {
  it("fills every value from the business details", () => {
    for (const value of Object.values(POLICY_PLACEHOLDERS)) {
      expect(value.trim()).not.toBe("")
    }
    expect(fillPlaceholders("{{brand}} · {{ location }}")).toBe(
      `${BUSINESS.brand} · ${BUSINESS.location}`,
    )
  })

  it("throws on a placeholder it does not know, rather than printing it", () => {
    expect(() => fillPlaceholders("Write to {{supportEmial}}")).toThrow(/supportEmial/)
  })
})
