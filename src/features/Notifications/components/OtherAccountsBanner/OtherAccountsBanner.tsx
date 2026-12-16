"use client"

import { Icon } from "@iconify/react"
import { useSwitchAccount } from "@/shared/hooks/useSwitchAccount"
import { useUnreadCount } from "../../hooks/useNotificationQueries"
import { accountsWithUnread, otherAccountSentence } from "../../otherAccounts"
import type { OtherAccountUnread } from "../../services/notifications.api"
import styles from "./OtherAccountsBanner.module.css"

/**
 * "2 new for Kozhikode Football Academy · Switch", above the list.
 *
 * This page shows ONE account's inbox. Somebody who runs a club has at least
 * two, and an empty list here used to read as "nothing new" while applicants
 * waited in the other one. Nothing at all when the other inboxes are read.
 *
 * Switch lands on the other account's own notifications, not its home: that is
 * what the line is about.
 */
export default function OtherAccountsBanner() {
  const { toUser, toOrganization } = useSwitchAccount()
  const accounts = accountsWithUnread(useUnreadCount().data?.other_accounts)

  if (accounts.length === 0) return null

  const switchTo = (account: OtherAccountUnread) => {
    if (account.kind === "user") toUser("/notifications")
    else toOrganization(account.id, `/organization/admin/${account.id}/notifications`)
  }

  return (
    <ul className={styles.banner} aria-label="New on your other accounts">
      {accounts.map((account) => (
        <li key={`${account.kind}:${account.id}`} className={styles.line}>
          <Icon
            icon={account.kind === "user" ? "mdi:account-outline" : "mdi:office-building-outline"}
            width={16}
            height={16}
            className={styles.icon}
            aria-hidden="true"
          />
          <span className={styles.text}>{otherAccountSentence(account)}</span>
          <button
            type="button"
            className={styles.switchBtn}
            onClick={() => switchTo(account)}
            aria-label={`Switch to ${
              account.kind === "user" ? "your personal account" : account.name
            }`}
          >
            Switch
          </button>
        </li>
      ))}
    </ul>
  )
}
