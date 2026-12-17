"use client"

import { useId, useSyncExternalStore } from "react"
import { Icon } from "@iconify/react"
import { AnimatePresence, LazyMotion, domAnimation, m, useReducedMotion } from "motion/react"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import Button from "@/shared/components/ui/Button/Button"
import UnreadPill from "@/shared/components/ui/UnreadPill/UnreadPill"
import { EASE_OUT } from "@/shared/components/ui/Overlay/overlayMotion"
import { useSwitchAccount } from "@/shared/hooks/useSwitchAccount"
import { orgRoleLabel } from "@/shared/permissions/orgPermissions"
import { useOrganizations } from "@/features/organization/hooks/useOrganizations"
import { orgTypeLabel } from "@/features/organization/orgTypeLabel"
import { useUnreadCount } from "@/features/Notifications/hooks/useNotificationQueries"
import { unreadBadgeLabel, unreadByAccount } from "@/features/Notifications/otherAccounts"
import { useAuthStore } from "@/store/auth.store"
import {
  readYourPagesExpanded,
  subscribeYourPagesExpanded,
  writeYourPagesExpanded,
} from "./yourPagesExpanded"
import styles from "./YourPagesCard.module.css"

/**
 * The clubs and academies you run, at the top of Home.
 *
 * Signing in always lands on the personal account, and the only way to the
 * club was the account switcher behind the avatar. Somebody who signed up to
 * run an academy saw a player's feed and no sign of their page.
 *
 * ONLY for club / academy management (`org_user`). A player, coach or scout
 * who is also a member of a club page switches from the account switcher;
 * this card was taking the top of their Home for something they rarely do.
 *
 *  - pages: a header ("Your pages", the total unread, a chevron) that opens
 *    and closes. Closed, one row of the page avatars with their counts; open,
 *    each page with its type, role, count and Switch. Closed by default; the
 *    choice is remembered per device (yourPagesExpanded);
 *  - no page: the way to make one, always open;
 *  - anybody else: nothing.
 *
 * Nothing until the list is KNOWN. It comes from the query, not from the auth
 * store: the store starts as an empty array, which would flash "Set up your
 * club" at somebody who has three. The page only renders this for the
 * personal account.
 */
export default function YourPagesCard() {
  const role = useAuthStore((s) => s.user?.role)
  // The queries live in the child, so a player's Home makes no request for it.
  if (role !== "org_user") return null
  return <ManagerPages />
}

function ManagerPages() {
  const { data: organizations } = useOrganizations()
  const unread = unreadByAccount(useUnreadCount().data?.other_accounts)
  const { toOrganization } = useSwitchAccount()
  // Collapsed on the server and on the first paint; the browser answers after.
  const expanded = useSyncExternalStore(
    subscribeYourPagesExpanded,
    readYourPagesExpanded,
    () => false
  )
  const reducedMotion = useReducedMotion()
  const bodyId = useId()

  if (!organizations) return null

  if (organizations.length === 0) {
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

  const totalUnread = organizations.reduce(
    (sum, organization) => sum + (unread.organizations[organization.id] ?? 0),
    0
  )

  // Height and opacity, in-page (not an overlay, so not Overlay's
  // transform-only rule). Reduced motion: the swap is instant.
  const transition = reducedMotion
    ? { duration: 0 }
    : { duration: 0.22, ease: EASE_OUT }
  const hidden = { height: 0, opacity: 0 }
  const shown = { height: "auto", opacity: 1 }

  return (
    <LazyMotion features={domAnimation}>
      <section className={styles.card} aria-labelledby="home-your-pages">
        <h2 id="home-your-pages" className={styles.heading}>
          <button
            type="button"
            className={styles.toggle}
            onClick={() => writeYourPagesExpanded(!expanded)}
            aria-expanded={expanded}
            aria-controls={bodyId}
          >
            <Icon
              icon="mdi:office-building-outline"
              width={18}
              height={18}
              className={styles.titleIcon}
              aria-hidden="true"
            />
            <span className={styles.toggleText}>Your pages</span>
            <UnreadPill count={totalUnread} />
            <Icon
              icon="mdi:chevron-down"
              width={22}
              height={22}
              className={`${styles.chevron} ${expanded ? styles.chevronOpen : ""}`}
              aria-hidden="true"
            />
          </button>
        </h2>

        {/* One wrapper for both states, so the card's gap is not counted
            twice while one block leaves and the other arrives. */}
        <div id={bodyId} className={styles.bodyWrap}>
          <AnimatePresence initial={false}>
            {expanded ? (
              <m.div
                key="list"
                className={styles.clip}
                initial={hidden}
                animate={shown}
                exit={hidden}
                transition={transition}
              >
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
              </m.div>
            ) : (
              <m.div
                key="strip"
                className={styles.clip}
                initial={hidden}
                animate={shown}
                exit={hidden}
                transition={transition}
              >
                {/* Closed: who they are at a glance. A tap still switches,
                    the same as the open list's Switch. */}
                <ul className={styles.strip}>
                  {organizations.map((organization) => {
                    const count = unread.organizations[organization.id] ?? 0
                    return (
                      <li key={organization.id}>
                        <button
                          type="button"
                          className={styles.stripBtn}
                          onClick={() => toOrganization(organization.id)}
                          aria-label={`Switch to ${organization.name}${
                            count > 0
                              ? `, ${count === 1 ? "1 unread notification" : `${count} unread notifications`}`
                              : ""
                          }`}
                          title={organization.name}
                        >
                          <Avatar
                            src={organization.logo || undefined}
                            alt=""
                            initials={organization.name.slice(0, 2).toUpperCase()}
                            size="sm"
                          />
                          {count > 0 && (
                            <span className={styles.stripCount} aria-hidden="true">
                              {unreadBadgeLabel(count)}
                            </span>
                          )}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </m.div>
            )}
          </AnimatePresence>
        </div>
      </section>
    </LazyMotion>
  )
}
