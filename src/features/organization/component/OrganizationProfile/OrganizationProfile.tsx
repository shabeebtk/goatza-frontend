"use client"

/**
 * GOATZA — OrgProfile
 * Fetches its own data via useOrgDetail(orgId).
 * Works for both isOwn (admin) and public visitor contexts.
 *
 * Usage:
 *   <OrgProfile orgId="019da088-…" isOwn />
 *   <OrgProfile orgId="019da088-…" />
 */

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { Icon } from "@iconify/react"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import Button from "@/shared/components/ui/Button/Button"
import Portal from "@/shared/components/ui/Portal/Portal"
import { useCloseOnScroll } from "@/shared/hooks/useCloseOnScroll"
import { useOrgDetail, useFollowOrg } from "@/features/organization/hooks/useOrganizations"
import type { OrgLocation, OrgSport, OrganizationDetail } from "@/features/organization/types"
import BlockedProfileBanner from "@/features/moderation/components/BlockedProfileBanner/BlockedProfileBanner"
import ProfileShareMenu from "@/features/profile/components/ProfileShareMenu/ProfileShareMenu"
import { usePublicProfile } from "@/features/profile/context/PublicProfileContext"
import type { PublicOrganizationProfile } from "@/features/profile/services/publicProfile.api"
import styles from "./OrganizationProfile.module.css"
import { useNavigation } from "@/shared/services/navigation.service"
import OrgPhotoEditModal from "../OrgPhotoEditModal/OrgPhotoEditModal"
import EditOrgProfileModal from "../EditOrgProfileModal/EditOrgProfileModal"
import UnavailableState from "@/shared/components/UnavailableState/UnavailableState"
import PostsList from "@/features/posts/components/PostsList/PostsList.tsx"
import CreatePostModal from "@/features/posts/components/CreatePostModal/CreatePostModal"
import RecruitmentsList from "@/features/recruitments/components/RecruitmentsList/RecruitmentsList"
import OrgSquadsSection from "@/features/squads/components/OrgSquadsSection/OrgSquadsSection"
import PageProfileBody from "@/features/orgPage/components/profile/PageProfileBody"
import PageAside, { asideHasContent } from "@/features/orgPage/components/profile/PageAside"
import PageBodySkeleton from "@/features/orgPage/components/profile/PageBodySkeleton"
import { EnquiryProvider } from "@/features/enquiries/EnquiryContext"
import EnquireBar from "@/features/enquiries/components/EnquireBar/EnquireBar"
import PageContactActions from "@/features/enquiries/components/PageContactActions/PageContactActions"
import { useMediaQuery } from "@/shared/hooks/useMediaQuery"
import { usePageShowcase, usePublicPageShowcase } from "@/features/orgPage/hooks/usePageShowcase"
import type { PageShowcase } from "@/features/orgPage/types"
import { orgTypeLabel } from "../../orgTypeLabel"
import { LEVEL_ICONS, LEVEL_LABELS } from "../../orgLevel"

// ── Helpers ────────────────────────────────────────────────────────

function formatCount(n: number): string {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
    return n.toString()
}

function getPrimaryLocation(locations: OrgLocation[]): OrgLocation | null {
    if (!locations?.length) return null
    return locations.find((l) => l.is_primary) ?? locations[0]
}

// ── Sub-components ─────────────────────────────────────────────────

function StatPill({
    value, label, href, onWalled,
}: {
    value: number
    label: string
    href?: string
    /** Public view: tapping walls instead of opening the follower list. */
    onWalled?: () => void
}) {
    const content = (
        <>
            <span className={styles.statValue}>{formatCount(value)}</span>
            <span className={styles.statLabel}>{label}</span>
        </>
    )

    // The count is public; the LIST behind it is not — follower graphs are the
    // highest-value thing to scrape off a profile. Same rule as UserProfile.
    if (onWalled) {
        return (
            <button
                type="button"
                onClick={onWalled}
                className={`${styles.statPill} ${styles.statPillLink}`}
            >
                {content}
            </button>
        )
    }

    if (href) {
        return (
            <Link href={href} className={`${styles.statPill} ${styles.statPillLink}`}>
                {content}
            </Link>
        )
    }

    return <div className={styles.statPill}>{content}</div>
}

/** Gap between the badge and its popover, and from the popover to the screen edge. */
const POPOVER_GAP = 6
const POPOVER_EDGE = 16

/**
 * The tick staff set from the admin list. A tap on a phone, hover or keyboard
 * focus on desktop explains what it means.
 *
 * Portalled and placed from the badge's rect: .profileCard clips with
 * overflow: hidden, and .profilePage's entrance animation leaves a transform
 * that would capture position: fixed. It closes on scroll, so the position
 * never goes stale.
 */
function VerifiedBadge() {
    const [open, setOpen] = useState(false)
    const buttonRef = useRef<HTMLButtonElement | null>(null)
    const popoverRef = useRef<HTMLDivElement | null>(null)
    const popoverId = useId()
    // A pointer press also focuses the button on most browsers. Only focus that
    // no press caused (the keyboard's) should open the popover by itself.
    const pressingRef = useRef(false)
    const lastPointerRef = useRef<string | null>(null)

    useCloseOnScroll(open, () => setOpen(false))

    useLayoutEffect(() => {
        if (!open) return
        const button = buttonRef.current
        const popover = popoverRef.current
        if (!button || !popover) return
        const rect = button.getBoundingClientRect()
        const maxLeft = window.innerWidth - popover.offsetWidth - POPOVER_EDGE
        // Before paint, straight on the element: nothing else depends on it.
        popover.style.top = `${rect.bottom + POPOVER_GAP}px`
        popover.style.left = `${Math.max(POPOVER_EDGE, Math.min(rect.left, maxLeft))}px`
    }, [open])

    useEffect(() => {
        if (!open) return
        const onPointerDown = (event: PointerEvent) => {
            const target = event.target as Node
            if (buttonRef.current?.contains(target) || popoverRef.current?.contains(target)) return
            setOpen(false)
        }
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") setOpen(false)
        }
        document.addEventListener("pointerdown", onPointerDown)
        document.addEventListener("keydown", onKeyDown)
        return () => {
            document.removeEventListener("pointerdown", onPointerDown)
            document.removeEventListener("keydown", onKeyDown)
        }
    }, [open])

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                className={styles.verifiedBadge}
                aria-label="Verified organization"
                aria-expanded={open}
                aria-describedby={open ? popoverId : undefined}
                onPointerDown={(event) => {
                    pressingRef.current = true
                    lastPointerRef.current = event.pointerType
                }}
                onPointerEnter={(event) => {
                    if (event.pointerType === "mouse") setOpen(true)
                }}
                onPointerLeave={(event) => {
                    if (event.pointerType !== "mouse") return
                    // Moving onto the popover keeps it open, so its text can be
                    // selected. Its own pointer leave closes it from there.
                    const next = event.relatedTarget
                    if (next instanceof Node && popoverRef.current?.contains(next)) return
                    setOpen(false)
                }}
                onFocus={() => {
                    if (!pressingRef.current) setOpen(true)
                }}
                onBlur={() => {
                    pressingRef.current = false
                    setOpen(false)
                }}
                onClick={() => {
                    pressingRef.current = false
                    // A mouse already opened it by hovering, so a click must not
                    // shut it. A tap, or Enter on the keyboard, toggles.
                    if (lastPointerRef.current === "mouse") setOpen(true)
                    else setOpen((was) => !was)
                    lastPointerRef.current = null
                }}
            >
                <Icon icon="mdi:check-decagram" width={14} height={14} />
                Verified
            </button>

            {open && (
                <Portal>
                    <div
                        ref={popoverRef}
                        id={popoverId}
                        className={styles.verifiedPopover}
                        role="tooltip"
                        onPointerLeave={(event) => {
                            if (event.pointerType !== "mouse") return
                            const next = event.relatedTarget
                            if (next instanceof Node && buttonRef.current?.contains(next)) return
                            setOpen(false)
                        }}
                    >
                        <p className={styles.verifiedPopoverTitle}>
                            Verified by Goatza
                        </p>
                        <p className={styles.verifiedPopoverText}>
                            Goatza has confirmed this organization is genuine.
                        </p>
                    </div>
                </Portal>
            )}
        </>
    )
}

function TypeBadge({ type }: { type: string }) {
    const label = orgTypeLabel(type)
    if (!label) return null
    return (
        <span className={`${styles.badge} ${styles.badgeType}`}>
            <Icon icon="mdi:office-building-outline" width={13} height={13} />
            {label}
        </span>
    )
}

function LevelBadge({ level }: { level: string }) {
    if (!level || !LEVEL_LABELS[level]) return null
    return (
        <span className={`${styles.badge} ${styles.badgeLevel}`}>
            <Icon icon={LEVEL_ICONS[level] ?? "mdi:medal-outline"} width={13} height={13} />
            {LEVEL_LABELS[level]}
        </span>
    )
}

function SportBadge({ sport }: { sport: OrgSport }) {
    return (
        <span
            className={`${styles.badge} ${sport.is_primary ? styles.badgeSportPrimary : styles.badgeSport
                }`}
        >
            <Icon icon={sport.icon_name || "mdi:trophy-outline"} width={13} height={13} />
            {sport.name}
            {sport.is_primary && (
                <span className={styles.primaryDot} aria-label="Primary sport" />
            )}
        </span>
    )
}

/** The Sports grid: in today's body under its own title, and the page's after About. */
function SportsGrid({ sports }: { sports: OrgSport[] }) {
    return (
        <div className={styles.sportsGrid}>
            {sports.map((sport) => (
                <div
                    key={sport.id}
                    className={`${styles.sportCard} ${sport.is_primary ? styles.sportCardPrimary : ""
                        }`}
                >
                    <span className={styles.sportCardIcon}>
                        <Icon
                            icon={sport.icon_name || "mdi:trophy-outline"}
                            width={22}
                            height={22}
                        />
                    </span>
                    <span className={styles.sportCardName}>{sport.name}</span>
                    {sport.is_primary && (
                        <span className={styles.sportCardPrimaryLabel}>Primary</span>
                    )}
                </div>
            ))}
        </div>
    )
}

function LocationItem({ loc }: { loc: OrgLocation }) {
    const hasCoords = loc.latitude != null && loc.longitude != null
    const mapsUrl = hasCoords
        ? `https://maps.google.com/?q=${loc.latitude},${loc.longitude}`
        : loc.address
            ? `https://maps.google.com/?q=${encodeURIComponent(loc.address)}`
            : null

    const addressLine = loc.address || null
    const cityLine = [loc.city, loc.state, loc.country_code].filter(Boolean).join(", ") || null

    return (
        <div className={styles.locationItem}>
            <span className={styles.locationIcon}>
                <Icon
                    icon={loc.is_primary ? "mdi:map-marker" : "mdi:map-marker-outline"}
                    width={16}
                    height={16}
                />
            </span>
            <div className={styles.locationText}>
                {loc.name && <span className={styles.locationName}>{loc.name}</span>}
                {addressLine && <span className={styles.locationAddress}>{addressLine}</span>}
                {cityLine && <span className={styles.locationMeta}>{cityLine}</span>}
                {!loc.name && !addressLine && !cityLine && (
                    <span className={styles.locationAddress}>Location on file</span>
                )}
            </div>
            {mapsUrl && (
                <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.locationMapLink}
                    aria-label="Open in Google Maps"
                >
                    <Icon icon="mdi:open-in-new" width={14} height={14} />
                </a>
            )}
        </div>
    )
}

// ── Skeleton ───────────────────────────────────────────────────────

function OrgProfileSkeleton() {
    return (
        <div className={styles.profileSkeleton}>
            <div className={`${styles.skeletonBlock} ${styles.skeletonCover}`} />
            <div className={styles.skeletonBody}>
                <div className={`${styles.skeletonBlock} ${styles.skeletonAvatar}`} />
                <div className={`${styles.skeletonBlock} ${styles.skeletonLine}`} />
                <div className={`${styles.skeletonBlock} ${styles.skeletonLineSm}`} />
                <div className={styles.skeletonStats}>
                    {[1, 2, 3].map((i) => (
                        <div key={i} className={`${styles.skeletonBlock} ${styles.skeletonStat}`} />
                    ))}
                </div>
            </div>
        </div>
    )
}

// ── Error ──────────────────────────────────────────────────────────

function OrgProfileError() {
    return <UnavailableState icon="mdi:office-building-remove-outline" />
}

// ── Inner (rendered once data is available) ────────────────────────

interface OrgProfileInnerProps {
    org: OrganizationDetail
    isOwn: boolean
    orgId: string
    /** Logged-out viewer — every interaction routes to the login wall. */
    isPublicView?: boolean
    /** The anonymous page, server-rendered with the bundle (null on any miss). */
    publicPage?: PageShowcase | null
}

/**
 * The org's page as everyone else sees it: anonymous through the public read
 * (seeded by the server), signed in through the actor's own (the org's admin
 * profile included, read as that org). `page` is null while it loads, on a
 * failure and on the 404; with no page the profile renders exactly as it did
 * before pages. `loading` is the signed-in first read only, which gets light
 * skeletons in the section slots: the anonymous read arrives with the profile.
 */
function useProfilePage(
    username: string,
    isPublicView: boolean,
    seed: PageShowcase | null | undefined
): { page: PageShowcase | null; loading: boolean } {
    const signedIn = usePageShowcase(username, !isPublicView)
    const anonymous = usePublicPageShowcase(username, isPublicView, seed)
    const query = isPublicView ? anonymous : signedIn
    return {
        page: query.data ?? null,
        loading: !isPublicView && Boolean(signedIn.isLoading),
    }
}

function OrgProfileInner({ org, isOwn, orgId, isPublicView = false, publicPage }: OrgProfileInnerProps) {
    const [photoModal, setPhotoModal] = useState<"logo" | "cover" | null>(null)
    const [isEditModalOpen, setIsEditModalOpen] = useState(false)
    const [postModalOpen, setPostModalOpen] = useState(false)
    const { toMessage, toNetwork } = useNavigation()
    const publicView = usePublicProfile()
    const { page, loading: pageLoading } = useProfilePage(org.username, isPublicView, publicPage)
    // The header's last row: the page's sticky bar shows once it has scrolled away.
    const headerEndRef = useRef<HTMLDivElement | null>(null)

    const [showAllLocations, setShowAllLocations] = useState(false)

    const { follow, unfollow } = useFollowOrg(orgId, org.username)
    const followLoading = follow.isPending || unfollow.isPending

    const wall = (action: string) => () => publicView?.openLoginWall(action)

    const rel = org.relationship
    // A logged-out visitor is never "me", whatever else is passed in.
    const isMe = !isPublicView && (isOwn || (rel?.is_me ?? false))
    // §1.5 — this viewer blocked the org. Same treatment as a user profile:
    // shell plus the way back out, no actions, no owned content.
    const isBlockedByMe = Boolean(
        (org as { is_blocked_by_me?: boolean }).is_blocked_by_me ??
        rel?.is_blocked_by_me
    )
    const isFollowing = rel?.is_following ?? false
    const isFollowedBy = rel?.is_followed_by ?? false

    // The page's ways in (contact actions, the Enquire bar, the aside's CTA) are
    // for visitors: never the org's own admin profile, never a blocked page.
    const visitor = !isMe && !isBlockedByMe
    // From 1024px the page gets an aside beside the card, when it has anything
    // for one. The profile renders only in the browser (it waits for the auth
    // store), so this is never a server guess.
    const isWide = useMediaQuery("(min-width: 1024px)")
    const showAside = page !== null && isWide && asideHasContent(page, org, isMe)

    // The page hub links here to finish its checklist: ?edit=profile opens the
    // edit modal (locations live there), ?edit=photos the logo. Once, on arrival,
    // and only for someone who could open them from this page anyway. The
    // parameter goes straight away so a refresh doesn't open it again. Read from
    // window rather than useSearchParams: the public profile renders this too,
    // and there a search-params read would need its own Suspense boundary.
    const router = useRouter()
    const pathname = usePathname()
    useEffect(() => {
        if (!isMe || typeof window === "undefined") return
        const params = new URLSearchParams(window.location.search)
        const edit = params.get("edit")
        if (edit !== "profile" && edit !== "photos") return

        // The URL is read once, after mount: there is nothing to derive in render.
        // (The rule reports the effect once, at its first setState.)
        if (edit === "profile") {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setIsEditModalOpen(true)
        } else {
            setPhotoModal("logo")
        }

        params.delete("edit")
        const rest = params.toString()
        const path = pathname ?? window.location.pathname
        router.replace(rest ? `${path}?${rest}` : path, { scroll: false })
    }, [isMe, pathname, router])

    const handleFollow = () => { follow.mutate() }
    const handleUnfollow = () => { unfollow.mutate() }

    const allLocations = org.locations ?? []
    const visibleLocations = showAllLocations ? allLocations : allLocations.slice(0, 1)
    const primaryLocation = getPrimaryLocation(allLocations)
    const primarySport = org.sports?.find((s) => s.is_primary) ?? org.sports?.[0]
    const orgInitials = org.name?.slice(0, 2).toUpperCase() ?? "OR"


    return (
        <EnquiryProvider
            page={page}
            org={{
                id: org.id,
                username: org.username,
                name: org.name,
                logo: org.logo,
                type: org.type,
                locations: org.locations ?? [],
                isFollowing,
            }}
            anonymous={isPublicView}
            disabled={!visitor}
        >
            <div className={`${styles.profilePage} ${showAside ? styles.profilePageWide : ""}`}>
                <div className={styles.profileCard}>

                    {/* ── Cover ──────────────────────────────────────── */}
                    <div className={styles.coverWrap}>
                        {org.cover_image ? (
                            <img src={org.cover_image} alt="" className={styles.coverImg} />
                        ) : (
                            <div className={styles.coverFallback} aria-hidden="true">
                                <Icon
                                    icon={primarySport?.icon_name || "mdi:office-building"}
                                    width={96}
                                    height={96}
                                />
                                <div className={styles.coverGrid} aria-hidden="true" />
                            </div>
                        )}
                        <div className={styles.coverOverlay} aria-hidden="true" />

                        {isMe && (
                            <button
                                className={styles.coverEditBtn}
                                aria-label="Change cover photo"
                                type="button"
                                onClick={() => setPhotoModal("cover")}
                            >
                                <Icon icon="mdi:camera-plus-outline" width={16} height={16} />
                                <span>Change Cover</span>
                            </button>
                        )}

                        {!isMe && org.cover_image && (
                            <button
                                className={styles.coverViewBtn}
                                onClick={() => setPhotoModal("cover")}
                                aria-label="View cover photo"
                                type="button"
                            >
                                <Icon icon="mdi:fullscreen" width={18} height={18} />
                            </button>
                        )}
                    </div>

                    {/* ── Body ───────────────────────────────────────── */}
                    <div className={styles.profileBody}>

                        {/* Avatar row */}
                        <div className={styles.avatarRow}>
                            <div className={styles.avatarWrap}>
                                <button
                                    className={styles.avatarClickWrap}
                                    onClick={() => setPhotoModal("logo")}
                                    type="button"
                                    aria-label={isMe ? "Change logo" : "View logo"}

                                >
                                    <Avatar
                                        src={org.logo || undefined}
                                        initials={orgInitials}
                                        size="xl"
                                        pro={org.is_pro}
                                        className={styles.profileAvatar}
                                    />
                                    {isMe && (
                                        <span className={styles.avatarEditOverlay} aria-hidden="true">
                                            <Icon icon="mdi:camera-outline" width={22} height={22} />
                                        </span>
                                    )}
                                </button>
                            </div>

                            <div className={styles.profileActionsTop}>
                                <div className={styles.topBadgesRow}>
                                    <TypeBadge type={org.type} />
                                    {org.level && <LevelBadge level={org.level} />}
                                </div>
                            </div>
                        </div>

                        {/* Name + username + verified, with the settings gear
                            opposite it — same placement as a user's own
                            profile. Saved posts and Mentions live behind it. */}
                        <div className={styles.nameHeaderRow}>
                            <div className={styles.nameBlock}>
                                <div className={styles.nameRow}>
                                    <h1 className={styles.profileName}>{org.name || "Unnamed Organization"}</h1>
                                    {org.is_verified && <VerifiedBadge />}
                                </div>
                                <span className={styles.profileUsername}>@{org.username}</span>

                                {(org.sports?.length > 0 || primaryLocation) && (
                                    <div className={styles.badgesRow}>
                                        {org.sports?.map((sport) => (
                                            <SportBadge key={sport.id} sport={sport} />
                                        ))}
                                        {primaryLocation && (
                                            <span className={`${styles.badge} ${styles.badgeLocation}`}>
                                                <Icon icon="mdi:map-marker-outline" width={13} height={13} />
                                                {primaryLocation.city || primaryLocation.name || "Location"}
                                                {primaryLocation.country_code && `, ${primaryLocation.country_code}`}
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>

                            {isMe && (
                                <Link
                                    href={`/organization/admin/${orgId}/settings`}
                                    className={styles.settingsBtn}
                                    aria-label="Settings"
                                >
                                    <Icon icon="mdi:cog-outline" width={20} height={20} />
                                </Link>
                            )}
                        </div>

                        {/* Headline */}
                        {org.headline ? (
                            <p className={styles.profileHeadline}>{org.headline}</p>
                        ) : isMe ? (
                            <p className={styles.profileHeadlineEmpty}>
                                Add a headline — click Edit Organization
                            </p>
                        ) : null}

                        {/* Stats */}
                        <div className={styles.statsRow}>
                            <StatPill
                                value={org.followers_count}
                                label="Followers"
                                href={isPublicView ? undefined : toNetwork(org.username, "organization", "followers")}
                                onWalled={isPublicView ? wall("see the followers of") : undefined}
                            />
                            <div className={styles.statDivider} />
                            {isMe && (
                                <>
                                    <StatPill
                                        value={org.following_count ?? 0}
                                        label="Following"
                                        href={toNetwork(org.username, "organization", "following")}
                                    />
                                    <div className={styles.statDivider} />
                                </>
                            )}
                            <StatPill value={org.posts_count} label="Posts" />
                        </div>

                        {/* The blocked state replaces the action row entirely
                            — a Follow button next to "you blocked this" offers
                            something the server refuses. */}
                        {isBlockedByMe && (
                            <BlockedProfileBanner
                                targetType="organization"
                                targetId={org.id}
                                username={org.username}
                            />
                        )}

                        {/* The page's contact actions, above Follow · Message · Share.
                            From 1024px they are in the aside instead. */}
                        {page && visitor && !showAside && (
                            <div className={styles.contactRow}>
                                <PageContactActions contact={page.contact} orgName={org.name} layout="header" />
                            </div>
                        )}

                        {/* Action buttons */}
                        {!isBlockedByMe && (
                        <div ref={headerEndRef} className={styles.profileActionsBase}>
                            {isMe ? (
                                <>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        fullWidth
                                        className={styles.actionBtnFull}
                                        leftIcon={<Icon icon="mdi:pencil-outline" width={15} height={15} />}
                                        onClick={() => setIsEditModalOpen(true)}
                                    >
                                        Edit Organization
                                    </Button>
                                    <ProfileShareMenu
                                        target={{ type: "organization", id: org.id }}
                                        username={org.username}
                                        name={org.name}
                                        avatarUrl={org.logo}
                                        subtitle={org.headline || orgTypeLabel(org.type)}
                                        isVerified={org.is_verified}
                                        targetId={org.id}
                                        isOwnProfile={isMe}
                                        isBlockedByMe={isBlockedByMe}
                                    />
                                </>
                            ) : (
                                <>
                                    {/* Public view keeps the same affordances and
                                        walls them — an absent Follow button
                                        converts nobody. */}
                                    <span className={styles.actionBtnFull}>
                                        <Button
                                            variant={!isPublicView && isFollowing ? "outline" : "brand"}
                                            size="sm"
                                            fullWidth
                                            loading={!isPublicView && followLoading}
                                            onClick={
                                                isPublicView
                                                    ? wall("follow")
                                                    : isFollowing
                                                        ? handleUnfollow
                                                        : handleFollow
                                            }
                                            leftIcon={
                                                <Icon
                                                    icon={!isPublicView && isFollowing ? "mdi:check" : "mdi:plus"}
                                                    width={15}
                                                    height={15}
                                                />
                                            }
                                            className={!isPublicView && isFollowing ? styles.followingBtn : undefined}
                                        >
                                            {isPublicView
                                                ? "Follow"
                                                : isFollowing
                                                    ? "Following"
                                                    : isFollowedBy
                                                        ? "Follow Back"
                                                        : "Follow"}
                                        </Button>
                                    </span>

                                    {isPublicView ? (
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            fullWidth
                                            className={styles.actionBtnFull}
                                            onClick={wall("message")}
                                            leftIcon={<Icon icon="mdi:message-outline" width={15} height={15} />}
                                        >
                                            Message
                                        </Button>
                                    ) : (
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            fullWidth
                                            className={styles.actionBtnFull}
                                            href={toMessage(org.username)}
                                            leftIcon={<Icon icon="mdi:message-outline" width={15} height={15} />}
                                        >
                                            Message
                                        </Button>
                                    )}

                                    <ProfileShareMenu
                                        target={{ type: "organization", id: org.id }}
                                        username={org.username}
                                        name={org.name}
                                        avatarUrl={org.logo}
                                        subtitle={org.headline || orgTypeLabel(org.type)}
                                        isVerified={org.is_verified}
                                        targetId={org.id}
                                        isOwnProfile={isMe}
                                        isBlockedByMe={isBlockedByMe}
                                    />
                                </>
                            )}
                        </div>
                        )}

                        {/* ── The page's sections, once the page has answered ── */}
                        {page ? (
                            <PageProfileBody
                                page={page}
                                org={org}
                                isMe={isMe}
                                isPublicView={isPublicView}
                                headerRef={headerEndRef}
                                sports={org.sports?.length > 0 ? <SportsGrid sports={org.sports} /> : null}
                                aside={showAside}
                                onCreatePost={() => setPostModalOpen(true)}
                            />
                        ) : pageLoading ? (
                            <PageBodySkeleton />
                        ) : (
                        <>
                        {/* Without it (loading, failed, the 404): the body as it
                            has always been, in the same order. */}

                        {/* ── About ────────────────────────────────────── */}
                        {(org.description || isMe) && (
                            <>
                                <div className={styles.sectionDivider} />
                                <div className={styles.section}>
                                    <h2 className={styles.sectionTitle}>About</h2>
                                    {org.description ? (
                                        <p className={styles.aboutText}>{org.description}</p>
                                    ) : (
                                        <p className={styles.emptyHint}>
                                            Add a description — click Edit Organization above.
                                        </p>
                                    )}
                                    {org.website && (
                                        <a
                                            href={org.website}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className={styles.websiteLink}
                                        >
                                            <Icon icon="mdi:web" width={15} height={15} />
                                            {org.website.replace(/^https?:\/\//, "")}
                                            <Icon
                                                icon="mdi:open-in-new"
                                                width={12}
                                                height={12}
                                                className={styles.externalIcon}
                                            />
                                        </a>
                                    )}
                                </div>
                            </>
                        )}

                        {/* ── Sports ───────────────────────────────────── */}
                        {org.sports?.length > 0 && (
                            <>
                                <div className={styles.sectionDivider} />
                                <div className={styles.section}>
                                    <h2 className={styles.sectionTitle}>Sports</h2>
                                    <SportsGrid sports={org.sports} />
                                </div>
                            </>
                        )}

                        {/* ── Locations ────────────────────────────────── */}
                        {allLocations.length > 0 && (
                            <>
                                <div className={styles.sectionDivider} />
                                <div className={styles.section}>
                                    <h2 className={styles.sectionTitle}>
                                        {allLocations.length > 1 ? "Locations" : "Location"}
                                    </h2>
                                    <div className={styles.locationsList}>
                                        {visibleLocations.map((loc) => (
                                            <LocationItem key={loc.id} loc={loc} />
                                        ))}
                                    </div>
                                    {allLocations.length > 1 && (
                                        <button
                                            className={styles.showMoreBtn}
                                            onClick={() => setShowAllLocations((p) => !p)}
                                        >
                                            {showAllLocations
                                                ? "Show less"
                                                : `Show ${allLocations.length - 1} more location${allLocations.length - 1 > 1 ? "s" : ""
                                                }`}
                                            <Icon
                                                icon={showAllLocations ? "mdi:chevron-up" : "mdi:chevron-down"}
                                                width={16}
                                                height={16}
                                            />
                                        </button>
                                    )}
                                </div>
                            </>
                        )}


                        {/* ── Squads ───────────────────────────────────── */}
                        {/* Before Posts. Brings its own divider, because it is
                            not there at all when the club shows no squads. */}
                        <OrgSquadsSection
                            orgId={orgId}
                            username={org.username}
                            anonymous={isPublicView}
                        />

                        <div className={styles.sectionDivider} />
                        <PostsList
                            username={org.username}
                            type="organization"
                            isOwn={isMe}
                            preview
                            onCreatePost={() => setPostModalOpen(true)}
                        />


                        <div className={styles.sectionDivider} />
                        <RecruitmentsList
                            username={org.username}
                            isOwn={isMe}
                            preview
                            showOrg={false}
                        />
                        </>
                        )}

                        {/* The phone's sticky Enquire bar, and the room it needs. */}
                        {page && visitor && (
                            <EnquireBar contact={page.contact} orgName={org.name} headerRef={headerEndRef} />
                        )}

                    </div>
                </div>

                {showAside && page && <PageAside page={page} org={org} isMe={isMe} />}
            </div>

            {/* ── Modals ── */}
            {photoModal && (
                <OrgPhotoEditModal
                    type={photoModal}
                    currentSrc={photoModal === "logo" ? org.logo : org.cover_image}
                    orgId={orgId}
                    isOwn={isMe}
                    onClose={() => setPhotoModal(null)}
                />
            )}

            {isEditModalOpen && (
                <EditOrgProfileModal
                    org={org}
                    onClose={() => setIsEditModalOpen(false)}
                />
            )}

            {postModalOpen && (
                <CreatePostModal
                    username={org.username}
                    userAvatarUrl={org.logo || undefined}
                    userInitials={orgInitials}
                    displayName={org.name}
                    onClose={() => setPostModalOpen(false)}
                />
            )}
        </EnquiryProvider>
    )
}

// ── Public API ─────────────────────────────────────────────────────

interface OrgProfileProps {
    orgId?: string
    username?: string
    isOwn?: boolean
    /**
     * Server-fetched public payload. Its PRESENCE puts this component in public
     * (logged-out) mode — one component, one render path, two payloads. When
     * set, the authenticated org query is disabled: /organizations/details is
     * IsAuthenticated and would 401 for the visitor this prop exists for.
     */
    publicOrg?: PublicOrganizationProfile
    /**
     * The public view's page, fetched by the server with the bundle: null on any
     * miss. It seeds the anonymous page read, so the sections arrive with it.
     */
    publicPage?: PageShowcase | null
}

export default function OrgProfile({
    orgId,
    username,
    isOwn = false,
    publicOrg,
    publicPage,
}: OrgProfileProps) {
    const identifier = orgId ?? username!
    const by = orgId ? "id" : "username"
    const isPublicView = Boolean(publicOrg)

    const {
        data: fetchedOrg,
        isLoading: isFetching,
        isError,
    } = useOrgDetail(identifier, by, !isPublicView)

    // The public payload is the same shape minus the fields it omits by
    // design; `type` and `level` are open strings there and narrow enums here.
    const org = (publicOrg as unknown as OrganizationDetail | undefined) ?? fetchedOrg

    if (!isPublicView && isFetching) return <OrgProfileSkeleton />
    if (!org || (!isPublicView && isError)) return <OrgProfileError />

    return (
        <OrgProfileInner
            org={org}
            isOwn={isOwn}
            orgId={org.id}
            isPublicView={isPublicView}
            publicPage={publicPage}
        />
    )
}
