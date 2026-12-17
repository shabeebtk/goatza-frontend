"use client"

import { useEffect, useMemo, useRef } from "react"
import Link from "next/link"
import { Icon } from "@iconify/react"
import { useMyInvites } from "@/features/orgMembers/hooks/useOrgMembers"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import UnreadPill from "@/shared/components/ui/UnreadPill/UnreadPill"
import type { AccountUnread } from "@/features/Notifications/otherAccounts"
import {
  BackdropTransition,
  FadeTransition,
  OverlayPresence,
  SheetTransition,
} from "@/shared/components/ui/Overlay"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import { useCloseOnScroll } from "@/shared/hooks/useCloseOnScroll"
import type { ActorType, OrganizationActor, User } from "@/store/auth.store"

// The class names come from AppNav / OrgNav's CSS. Their .dropdown,
// .sheetBackdrop and .sheetModal carry no entrance keyframes: open and close
// are motion's (shared/components/ui/Overlay).
type ClassMap = Record<string, string>

type AccountSwitcherMode = "user" | "organization"

export interface AccountSwitcherProps {
  mode: AccountSwitcherMode
  styles: ClassMap
  actorType: ActorType
  actorId: string | null
  organizations: OrganizationActor[]
  user: User | null
  /**
   * Unread notifications on the accounts NOT being acted as. The active
   * account's own count is on the bell, so its row never has one.
   */
  unread?: AccountUnread
  currentOrgId?: string
  openDropdown: boolean
  openSheet: boolean
  onCloseDropdown: () => void
  onCloseSheet: () => void
  onSwitchToUser: () => void
  onSwitchToOrganization: (id: string) => void
  onLogout: () => void
  enableDropdown?: boolean
  enableSheet?: boolean
}

/**
 * Props for the switcher's body on its own. MobileNavSheet renders it inline
 * inside the expand sheet (one sheet, not a second one stacked on the first),
 * which is why the body is exported separately from the two chromes below.
 */
export type AccountSwitcherContentProps = Omit<
  AccountSwitcherProps,
  "openDropdown" | "openSheet" | "onCloseDropdown" | "onCloseSheet"
> & { onClose: () => void }

export function AccountSwitcherContent({
  mode,
  styles,
  actorType,
  actorId,
  organizations,
  user,
  unread,
  currentOrgId,
  onClose,
  onSwitchToUser,
  onSwitchToOrganization,
  onLogout,
}: AccountSwitcherContentProps) {
  const currentOrg = useMemo(
    () =>
      currentOrgId
        ? organizations.find((organization) => organization.id === currentOrgId)
        : null,
    [currentOrgId, organizations]
  )
  const invitationCount = useMyInvites().data?.length ?? 0

  return (
    <>
      {mode === "organization" && currentOrgId ? (
        <Link
          href={`/organization/admin/${currentOrgId}/profile`}
          className={styles.dropdownHeader}
          onClick={onClose}
        >
          <div className={styles.orgAvatarWrap}>
            <Avatar
              src={currentOrg?.logo}
              initials={currentOrg?.name?.slice(0, 2).toUpperCase() ?? "OR"}
              size="md"
            />
            <span className={styles.orgBadgePip} aria-hidden="true">
              <Icon icon="mdi:office-building" width={10} height={10} />
            </span>
          </div>
          <div className={styles.dropdownUserInfo}>
            <span className={styles.dropdownName}>
              {currentOrg?.name ?? "Organization"}
            </span>
            <span className={styles.dropdownHandle}>View org profile</span>
          </div>
        </Link>
      ) : (
        <Link
          // Straight to the real URL when the username is known, for the same
          // reason AppNav does it: /profile is a redirect page, and the hop
          // through it is a blank frame before your own profile.
          href={user?.username ? `/profile/${user.username}` : "/profile"}
          className={styles.dropdownHeader}
          onClick={onClose}
          style={{ textDecoration: "none" }}
        >
          <Avatar
            src={user?.profile_photo}
            initials={user?.name?.slice(0, 2).toUpperCase() || "U"}
            size="md"
            online
          />
          <div className={styles.dropdownUserInfo}>
            <span className={styles.dropdownName}>{user?.name}</span>
            <span className={styles.dropdownHandle}>@{user?.username}</span>
          </div>
        </Link>
      )}

      <div className={styles.dropdownDivider} />
      <p className={styles.dropdownSectionLabel}>Switch Account</p>

      <button
        className={`${styles.dropdownItem} ${actorType === "user" ? styles.dropdownItemActive : ""}`}
        onClick={() => {
          onSwitchToUser()
          onClose()
        }}
      >
        <Avatar
          src={user?.profile_photo}
          initials={user?.name?.slice(0, 2).toUpperCase() || "U"}
          size="xs"
        />
        <span className={styles.dropdownItemText}>
          <span>{user?.name ?? "Personal Account"}</span>
          <span className={styles.dropdownItemSub}>Personal account</span>
        </span>
        {actorType !== "user" && <UnreadPill count={unread?.personal} />}
        {actorType === "user" && (
          <span className={styles.dropdownItemCheck}>
            <Icon icon="mdi:check" width={14} height={14} />
          </span>
        )}
      </button>

      {organizations.map((organization) => (
        <button
          key={organization.id}
          className={`${styles.dropdownItem} ${actorType === "organization" && actorId === organization.id ? styles.dropdownItemActive : ""}`}
          onClick={() => {
            onSwitchToOrganization(organization.id)
            onClose()
          }}
        >
          <Avatar
            src={organization.logo}
            initials={organization.name?.slice(0, 2).toUpperCase()}
            size="xs"
          />
          <span className={styles.dropdownItemText}>
            <span>{organization.name}</span>
            <span className={styles.dropdownItemSub}>Organization</span>
          </span>
          <UnreadPill count={unread?.organizations[organization.id]} />
          {actorType === "organization" && actorId === organization.id && (
            <span className={styles.dropdownItemCheck}>
              <Icon icon="mdi:check" width={14} height={14} />
            </span>
          )}
        </button>
      ))}

      {/* Their cards live on the personal notifications page, and going there
          is what moves the actor back to the person (ActorRouteSync). */}
      {invitationCount > 0 && (
        <Link href="/notifications" className={styles.dropdownItem} onClick={onClose}>
          <span className={styles.dropdownItemIcon}>
            <Icon icon="mdi:email-plus-outline" width={16} height={16} />
          </span>
          Invitations ({invitationCount})
        </Link>
      )}

      <div className={styles.dropdownDivider} />

      {mode === "organization" && currentOrgId ? (
        <>
          <Link
            href={`/organization/admin/${currentOrgId}/settings`}
            className={styles.dropdownItem}
            onClick={onClose}
          >
            <span className={styles.dropdownItemIcon}>
              <Icon icon="mdi:cog-outline" width={16} height={16} />
            </span>
            Org Settings
          </Link>
          <Link href="/settings" className={styles.dropdownItem} onClick={onClose}>
            <span className={styles.dropdownItemIcon}>
              <Icon icon="mdi:account-cog-outline" width={16} height={16} />
            </span>
            Personal Settings
          </Link>
        </>
      ) : (
        <>
          <Link href="/settings" className={styles.dropdownItem} onClick={onClose}>
            <span className={styles.dropdownItemIcon}>
              <Icon icon="mdi:cog-outline" width={16} height={16} />
            </span>
            Settings
          </Link>
          <Link
            href="/organization/create"
            className={styles.dropdownItem}
            onClick={onClose}
          >
            <span className={styles.dropdownItemIcon}>
              <Icon icon="mdi:plus-circle-outline" width={16} height={16} />
            </span>
            Create Page
          </Link>
        </>
      )}

      <button
        className={`${styles.dropdownItem} ${styles.dropdownItemDanger}`}
        onClick={() => {
          onLogout()
          onClose()
        }}
      >
        <span className={styles.dropdownItemIcon}>
          <Icon icon="mdi:logout" width={16} height={16} />
        </span>
        Logout
      </button>
    </>
  )
}

function AccountDropdownMenu({
  open,
  onClose,
  children,
  styles,
}: {
  open: boolean
  onClose: () => void
  children: React.ReactNode
  styles: ClassMap
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handler = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        onClose()
      }
    }
    // A menu closes on Escape, like the More menu beside it; it never did.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    document.addEventListener("mousedown", handler)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", handler)
      document.removeEventListener("keydown", onKey)
    }
  }, [open, onClose])

  // Anchored to the avatar: once that scrolls away the menu floats next to
  // nothing, so it closes rather than locking the page.
  useCloseOnScroll(open, onClose)

  return (
    <OverlayPresence>
      {open && (
        <FadeTransition
          ref={ref}
          className={styles.dropdown}
         
          role="menu"
          aria-label="Account menu"
        >
          {children}
        </FadeTransition>
      )}
    </OverlayPresence>
  )
}

function AccountBottomSheet({
  open,
  onClose,
  children,
  styles,
}: {
  open: boolean
  onClose: () => void
  children: React.ReactNode
  styles: ClassMap
}) {
  // The body holds the scroll lock, so it is released after the slide-out,
  // not while the sheet is still on screen.
  return (
    <OverlayPresence>
      {open && (
        <AccountBottomSheetBody onClose={onClose} styles={styles}>
          {children}
        </AccountBottomSheetBody>
      )}
    </OverlayPresence>
  )
}

function AccountBottomSheetBody({
  onClose,
  children,
  styles,
}: {
  onClose: () => void
  children: React.ReactNode
  styles: ClassMap
}) {
  // A bottom sheet over the page: the page must not move behind it.
  useBodyScrollLock()

  return (
    <BackdropTransition
      className={styles.sheetBackdrop}
     
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Account switcher"
    >
      <SheetTransition className={styles.sheetModal}>
        <div className={styles.sheetHandle} aria-hidden="true" />
        <div className={styles.sheetHeader}>
          <div className={styles.sheetSpacer} />
          <h2 className={styles.sheetTitle}>Account</h2>
          <button className={styles.sheetCloseBtn} onClick={onClose} aria-label="Close">
            <Icon icon="mdi:close" width={20} height={20} />
          </button>
        </div>
        <div className={styles.sheetContent}>{children}</div>
      </SheetTransition>
    </BackdropTransition>
  )
}

export default function AccountSwitcher(props: AccountSwitcherProps) {
  return (
    <>
      {props.enableDropdown !== false && (
        <AccountDropdownMenu
          open={props.openDropdown}
          onClose={props.onCloseDropdown}
          styles={props.styles}
        >
          <AccountSwitcherContent {...props} onClose={props.onCloseDropdown} />
        </AccountDropdownMenu>
      )}

      {props.enableSheet !== false && (
        <AccountBottomSheet
          open={props.openSheet}
          onClose={props.onCloseSheet}
          styles={props.styles}
        >
          <AccountSwitcherContent {...props} onClose={props.onCloseSheet} />
        </AccountBottomSheet>
      )}
    </>
  )
}
