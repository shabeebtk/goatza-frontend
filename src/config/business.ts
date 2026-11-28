/**
 * Who runs Goatza and how to reach them.
 *
 * THIS IS THE ONE PLACE THESE DETAILS LIVE. The About, Contact, Payments &
 * cancellation and Shipping & delivery pages all read them from here (the two
 * policy documents through the {{placeholders}} in src/content/policies, filled
 * by shared/services/policies.ts), so changing the support email is one edit.
 *
 * The backend has matching env vars for receipts and emails:
 * BILLING_SELLER_NAME, BILLING_SUPPORT_EMAIL and BILLING_SUPPORT_PHONE. Change
 * both sides together, or a receipt names one address and the website another.
 */

export type BusinessDetails = {
  brand: string
  /** The legal name on the PAN. Empty means the pages say "Goatza" only. */
  sellerName: string
  supportEmail: string
  /** As people read it. */
  supportPhone: string
  /** For tel: links. */
  supportPhoneE164: string
  location: string
}

export const BUSINESS = {
  brand: "Goatza",
  // The legal name on the PAN; filled in before launch. Empty = say "Goatza" only.
  sellerName: "",
  supportEmail: "shabeebtk768@gmail.com",
  // Shown.
  supportPhone: "+91 88489 67775",
  // For tel: links.
  supportPhoneE164: "+918848967775",
  location: "Kerala, India",
} as const

/**
 * The one sentence that says who is behind the site.
 *
 * Takes the details as an argument (BUSINESS by default) so both shapes can be
 * tested while `sellerName` is still empty.
 */
export function operatedBy(
  details: Pick<BusinessDetails, "brand" | "sellerName" | "location"> = BUSINESS,
): string {
  const seller = details.sellerName.trim()

  return seller
    ? `${details.brand} is operated by ${seller}, ${details.location}.`
    : `${details.brand} is based in ${details.location}.`
}
