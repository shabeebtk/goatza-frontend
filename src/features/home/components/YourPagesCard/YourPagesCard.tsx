"use client"

import { Icon } from "@iconify/react"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import Button from "@/shared/components/ui/Button/Button"
import UnreadPill from "@/shared/components/ui/UnreadPill/UnreadPill"
import { useSwitchAccount } from "@/shared/hooks/useSwitchAccount"
import { orgRoleLabel } from "@/shared/permissions/orgPermissions"
import { useOrganizations } from "@/features/organization/hooks/useOrganizations"
import { orgTypeLabel } from "@/features/organization/orgTypeLabel"
import { useUnreadCount } from "@/features/Notifications/hooks/useNotificationQueries"
import { unreadByAccount } from "@/features/Notifications/otherAccounts"
import { useAuthStore } from "@/store/auth.store"
import styles from "./YourPagesCard.module.css"

/**
 * The clubs and academies you run, at the top of Home.
 *
 * Signing in always lands on the personal account, and the only way to the
 * club was the account switcher behind the avatar. Somebody who signed up to
 * run an academy saw a player's feed and no sign of their page.
 *
 *  - a member of at least one org (any role): each one, with its unread
 *    count and Switch;
 *  - no org, and they signed up as club / academy management: the way to
 *    make one;
 *  - anybody else: nothing.
 *
 * Nothing until the list is KNOWN. It comes from the query, not from the auth
 * store: the store starts as an empty array, which would flash "Set up your
 * club" at somebody who has three. The page only renders this for the
 * personal account.
 */
export default function YourPagesCard() {
  const role = useAuthStore((s) => s.user?.role)
  const { data: organizations } = useOrganizations()
  const unread = unreadByAccount(useUnreadCount().data?.other_accounts)
  const { toOrganization } = useSwitchAccount()

  if (!organizations) return null

  if (organizations.length === 0) {
    if (role !== "org_user") return null
    return (
      <section className={styles.card} aria-labelledby="home-your-pages">
        <h2 id="home-your-pages" className={styles.title}>
          <Icon icon="mdi:office-building-outline" width={18} height={18} aria-hidden="true" />
          Set up your club or academy page
        </h2>
        <p className={styles.body}>Post trials, manage applicants and squads</p>
        <Button variant="brand" size="sm" href="/organization/create" className={styles.create}>
          Create your club page
        </Button>
      </section>
    )
  }

  return (
    <section className={styles.card} aria-labelledby="home-your-pages">
      <h2 id="home-your-pages" className={styles.title}>
        <Icon icon="mdi:office-building-outline" width={18} height={18} aria-hidden="true" />
        Your pages
      </h2>

      <ul className={styles.list}>
        {organizations.map((organization) => (
          <li key={organization.id} className={styles.row}>
            <Avatar
              src={organization.logo || undefined}
              alt=""
              initials={organization.name.slice(0, 2).toUpperCase()}
              size="sm"
            />
            <span className={styles.text}>
              <span className={styles.nameLine}>
                <span className={styles.name}>{organization.name}</span>
                <UnreadPill count={unread.organizations[organization.id]} />
              </span>
              <span className={styles.meta}>
                {[orgTypeLabel(organization.type), orgRoleLabel(organization.my_role)]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <button
              type="button"
              className={styles.switchBtn}
              onClick={() => toOrganization(organization.id)}
              aria-label={`Switch to ${organization.name}`}
            >
              Switch
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
