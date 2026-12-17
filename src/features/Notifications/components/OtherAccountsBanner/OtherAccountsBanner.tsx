"use client"

import { useId } from "react"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import { openAccountSwitcher } from "@/shared/components/layout/AccountSwitcher/accountSwitcherRequest"
import { useSwitchAccount } from "@/shared/hooks/useSwitchAccount"
import { useAuthStore } from "@/store/auth.store"
import { useUnreadCount } from "../../hooks/useNotificationQueries"
import {
  MAX_OTHER_ACCOUNT_AVATARS,
  accountsWithUnread,
  otherAccountSentence,
  unreadBadgeLabel,
} from "../../otherAccounts"
import type { OtherAccountUnread } from "../../services/notifications.api"
import styles from "./OtherAccountsBanner.module.css"

/**
 * "Other accounts" and a row of round avatars, each with its unread count,
 * between the header and the list.
 *
 * This page shows ONE account's inbox. Somebody who runs a club has at least
 * two, and an empty list here used to read as "nothing new" while applicants
 * waited in the other one. It was a line per account ("2 new for … · Switch"),
 * which pushed the inbox itself down the screen; one row of avatars says the
 * same in the height of one line.
 *
 * Only accounts with something unread; nothing at all when the other inboxes
 * are read. Five avatars at most, then "+N", which opens the account
 * switcher, where every account is listed with its count.
 *
 * A tap switches and lands on that account's own notifications, not its home:
 * that is what the avatar is about.
 */
export default function OtherAccountsBanner() {
  const labelId = useId()
  const { toUser, toOrganization } = useSwitchAccount()
  const user = useAuthStore((s) => s.user)
  const accounts = accountsWithUnread(useUnreadCount().data?.other_accounts)

  if (accounts.length === 0) return null

  const shown = accounts.slice(0, MAX_OTHER_ACCOUNT_AVATARS)
  const more = accounts.length - shown.length

  const switchTo = (account: OtherAccountUnread) => {
    if (account.kind === "user") toUser("/notifications")
    else toOrganization(account.id, `/organization/admin/${account.id}/notifications`)
  }

  return (
    <div className={styles.row} role="group" aria-labelledby={labelId}>
      <span id={labelId} className={styles.label}>
        Other accounts
      </span>

      <ul className={styles.avatars}>
        {shown.map((account) => {
          const personal = account.kind === "user"
          // The personal account is you: your own photo, which the count
          // payload does not carry (it sends a logo for organizations only).
          const photo = personal ? user?.profile_photo : account.logo
          const name = personal ? user?.name || account.name : account.name
          return (
            <li key={`${account.kind}:${account.id}`}>
              <button
                type="button"
                className={styles.avatarBtn}
                onClick={() => switchTo(account)}
                aria-label={`${otherAccountSentence(account)}. Switch to ${
                  personal ? "your personal account" : account.name
                }`}
                title={personal ? "Your personal account" : account.name}
              >
                <Avatar
                  src={photo || undefined}
                  alt=""
                  initials={name.slice(0, 2).toUpperCase()}
                  size="sm"
                />
                <span className={styles.count} aria-hidden="true">
                  {unreadBadgeLabel(account.unread)}
                </span>
              </button>
            </li>
          )
        })}

        {more > 0 && (
          <li>
            <button
              type="button"
              className={`${styles.avatarBtn} ${styles.moreBtn}`}
              onClick={openAccountSwitcher}
              aria-label={`${more} more ${
                more === 1 ? "account" : "accounts"
              } with new notifications. Open the account switcher`}
            >
              <span className={styles.more} aria-hidden="true">
                +{more}
              </span>
            </button>
          </li>
        )}
      </ul>
    </div>
  )
}
