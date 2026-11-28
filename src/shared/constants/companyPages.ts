/**
 * The public pages about the business: who runs Goatza, how to reach them, and
 * the two payment policies a payment provider checks for.
 *
 * Client-safe, so the landing and pricing footers can link them. The policy
 * documents' text is read on the server by shared/services/policies.ts.
 *
 * NONE OF THESE IS PART OF THE CONSENT-VERSIONED LEGAL SET (features/legal,
 * shared/services/legal.ts). Changing them never asks anybody to accept
 * anything again, so they must never be added to LEGAL_SLUGS or
 * LEGAL_DOCUMENTS.
 *
 * Routes and usernames: a username is [a-z0-9_] only, so a hyphenated segment
 * (/refund-policy, /shipping-policy) can never be somebody's profile and needs
 * no reserving. "about" and "contact" can, and are reserved on both sides
 * (app/[username] RESERVED, shared/constants/username and the backend's
 * RESERVED_USERNAMES).
 */

export const COMPANY_PAGES = {
  about: { href: "/about", label: "About" },
  contact: { href: "/contact", label: "Contact" },
  refund: { href: "/refund-policy", label: "Payments & cancellation" },
  shipping: { href: "/shipping-policy", label: "Shipping & delivery" },
} as const
