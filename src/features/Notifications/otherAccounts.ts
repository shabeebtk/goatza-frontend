/**
 * The unread counts of the accounts you are NOT acting as.
 *
 * Every account has its own inbox, and only the active one's count is on the
 * bell, so a club manager reading their personal feed used to learn about a new
 * applicant only by switching. `GET /notifications/unread/count` sends the rest
 * as `other_accounts`; these are the pure pieces that read it.
 */

import type { OtherAccountUnread } from "./services/notifications.api"

/** Unread by account, for a list of accounts that draws a badge on each. */
export type AccountUnread = {
  /** The person's own account. */
  personal: number
  /** By organization id. An org that is absent has none (or isn't known yet). */
  organizations: Record<string, number>
}

export function unreadByAccount(
  others: OtherAccountUnread[] | undefined
): AccountUnread {
  const result: AccountUnread = { personal: 0, organizations: {} }
  for (const account of others ?? []) {
    if (account.kind === "user") result.personal = account.unread
    else result.organizations[account.id] = account.unread
  }
  return result
}

/** At most this many lines in the notifications banner. */
export const MAX_OTHER_ACCOUNT_LINES = 3

/** The accounts worth a line: something unread, in the server's order. */
export function accountsWithUnread(
  others: OtherAccountUnread[] | undefined
): OtherAccountUnread[] {
  return (others ?? [])
    .filter((account) => account.unread > 0)
    .slice(0, MAX_OTHER_ACCOUNT_LINES)
}

/** "3 new on your personal account", "2 new for Kozhikode Football Academy". */
export function otherAccountSentence(account: OtherAccountUnread): string {
  const count = `${account.unread.toLocaleString()} new`
  return account.kind === "user"
    ? `${count} on your personal account`
    : `${count} for ${account.name}`
}
