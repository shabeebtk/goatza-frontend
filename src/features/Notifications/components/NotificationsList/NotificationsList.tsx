"use client"

import { useEffect, useMemo, useRef, useState, useCallback, type CSSProperties } from "react"
import Link from "next/link"
import { Icon } from "@iconify/react"
import dayjs from "dayjs"
import relativeTime from "dayjs/plugin/relativeTime"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import { useImageFailed } from "@/shared/hooks/useImageFailed"
import { OverlayPresence } from "@/shared/components/ui/Overlay"
import CareerAddPromptSheet from "@/features/career/components/CareerAddPromptSheet/CareerAddPromptSheet"
import OrgInviteActions from "@/features/orgMembers/components/OrgInviteActions/OrgInviteActions"
import SquadInviteActions from "@/features/squads/components/SquadInviteActions/SquadInviteActions"
import NotificationBell from "../NotificationBell/NotificationBell"
import OtherAccountsBanner from "../OtherAccountsBanner/OtherAccountsBanner"
import {
  useNotifications,
  useMarkNotificationRead,
  useMarkAllRead,
} from "../../hooks/useNotificationQueries"
import { resolveNotificationHref } from "../../services/notificationHref"
import type { Notification, NotificationType } from "../../services/notifications.api"
import styles from "./NotificationsList.module.css"

dayjs.extend(relativeTime)

// ── Icon / color maps ─────────────────────────────────────────

const NOTIF_ICON: Record<NotificationType, string> = {
  follow: "mdi:account-plus",
  follow_back: "mdi:account-check",
  like: "mdi:heart",
  comment: "mdi:comment",
  mention: "mdi:at",
  // A share, not a chat message: the only rows of this type the list ever shows
  // were written by NotificationService.message_share.
  message: "mdi:share-variant",
  recruitment_application: "mdi:account-multiple-plus",
  recruitment_application_status: "mdi:clipboard-check-outline",
  recruitment_removed: "mdi:delete-outline",
  career_verification_request: "mdi:shield-search",
  career_verified: "mdi:check-decagram",
  career_rejected: "mdi:shield-off-outline",
  career_add_prompt: "mdi:timeline-plus-outline",
  // Deliberately the career shapes with a trophy swapped in: request = a
  // magnifying shield, decision = the same decagram / off-shield pair, so the
  // two domains read as one system in the list.
  achievement_verification_request: "mdi:trophy-outline",
  achievement_verified: "mdi:check-decagram",
  achievement_rejected: "mdi:shield-off-outline",
  publication_failed: "mdi:alert-circle-outline",
  org_invite: "mdi:account-plus-outline",
  org_invite_accepted: "mdi:account-check-outline",
  org_invite_declined: "mdi:account-remove-outline",
  squad_join_request: "mdi:account-multiple-plus-outline",
  squad_invite: "mdi:shield-account-outline",
  squad_request_approved: "mdi:check-decagram",
  squad_request_declined: "mdi:close-circle-outline",
  squad_invite_accepted: "mdi:account-check-outline",
  squad_member_removed: "mdi:account-remove-outline",
  squad_member_moved: "mdi:swap-horizontal",
  org_member_removed: "mdi:account-minus-outline",
  org_role_changed: "mdi:account-convert-outline",
  org_owner_changed: "mdi:shield-account-outline",
  enquiry_received: "mdi:inbox-arrow-down-outline",
  enquiry_follow_up: "mdi:bell-ring-outline",
  trial_match: "mdi:whistle",
  trial_digest: "mdi:format-list-bulleted-square",
  training_reminder: "mdi:alarm",
  match_result_reminder: "mdi:scoreboard-outline",
  streak_at_risk: "mdi:fire",
  // The fallback: a badge's row shows the badge's own icon (data.icon).
  badge_earned: "mdi:medal",
  // A megaphone: a paid placement, said as such.
  promoted_trial: "mdi:bullhorn-outline",
  boost_ended: "mdi:chart-bar",
  boost_stopped: "mdi:pause-circle-outline",
}

const NOTIF_COLOR: Record<NotificationType, string> = {
  follow: "var(--color-brand)",
  follow_back: "var(--color-brand)",
  like: "#e8462a",
  comment: "#3b82f6",
  mention: "#f59e0b",
  message: "#0ea5e9",
  recruitment_application: "var(--color-brand)",
  recruitment_application_status: "#7c3aed",
  // Muted, not red: the club called it off, the player did nothing wrong.
  recruitment_removed: "var(--color-text-muted)",
  career_verification_request: "#f59e0b",
  career_verified: "var(--color-brand)",
  career_rejected: "var(--color-text-muted)",
  career_add_prompt: "#7c3aed",
  // Same colours as the career equivalents — the state is what the colour
  // means, not which section it came from.
  achievement_verification_request: "#f59e0b",
  achievement_verified: "var(--color-brand)",
  achievement_rejected: "var(--color-text-muted)",
  // Red: their post did not go up, and they need to know to try again.
  publication_failed: "var(--color-error)",
  org_invite: "var(--color-brand)",
  org_invite_accepted: "var(--color-brand)",
  org_invite_declined: "var(--color-text-muted)",
  squad_join_request: "var(--color-brand)",
  squad_invite: "var(--color-brand)",
  squad_request_approved: "var(--color-brand)",
  squad_request_declined: "var(--color-text-muted)",
  squad_invite_accepted: "var(--color-brand)",
  squad_member_removed: "var(--color-text-muted)",
  squad_member_moved: "var(--color-brand)",
  org_member_removed: "var(--color-text-muted)",
  org_role_changed: "#7c3aed",
  // Amber: it is a safeguard, and something an owner may want to look into.
  org_owner_changed: "#f59e0b",
  // A lead for the club: the brand, like a join request.
  enquiry_received: "var(--color-brand)",
  // A reminder they asked for: the warning tone, like anything that is due.
  enquiry_follow_up: "var(--color-warn-strong)",
  // A trial that fits them: the brand, like any opportunity.
  trial_match: "var(--color-brand)",
  trial_digest: "var(--color-brand)",
  // Training nudges they switched on: the brand, never an alarm colour.
  training_reminder: "var(--color-brand)",
  match_result_reminder: "var(--color-brand)",
  streak_at_risk: "var(--color-brand)",
  badge_earned: "var(--color-brand)",
  promoted_trial: "var(--color-brand)",
  boost_ended: "var(--color-brand)",
  // Muted, not red: nothing they did was wrong, and credits came back.
  boost_stopped: "var(--color-text-muted)",
}

// ── Post thumbnail ────────────────────────────────────────────

/**
 * The post's picture beside the row. One that fails to load (a deleted post's
 * file) is the row's no-picture tile, never the broken-image icon.
 */
function PostThumb({ src, isVideo }: { src?: string; isVideo: boolean }) {
  const { failed, imgProps } = useImageFailed(src)
  if (!src || failed) return <Icon icon="mdi:image-outline" width={20} height={20} />
  return (
    <div className={styles.imageWrapper}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        width={60}
        height={60}
        loading="lazy"
        decoding="async"
        className={styles.thumbnailImage}
        {...imgProps}
      />

      {/* 🎥 Video overlay */}
      {isVideo && (
        <div className={styles.videoIcon}>
          <Icon icon="mdi:play-circle" width={18} height={18} />
        </div>
      )}
    </div>
  )
}

// ── Single notification item ──────────────────────────────────

function NotificationItem({
  notif,
  onAddToCareer,
}: {
  notif: Notification
  onAddToCareer: (notif: Notification) => void
}) {
  const { mutate: markRead } = useMarkNotificationRead()
  const actor = notif.actors[0]

  const handleClick = () => {
    if (!notif.is_read) markRead(notif.id)
  }

  // A badge carries its own icon; anything else is the type's.
  const badgeIcon =
    notif.type === "badge_earned" && typeof notif.data?.icon === "string" && notif.data.icon.trim()
      ? notif.data.icon.trim()
      : undefined
  const icon = badgeIcon ?? NOTIF_ICON[notif.type] ?? "mdi:bell"
  const color = NOTIF_COLOR[notif.type] ?? "var(--color-brand)"

  // Org-side "someone applied" (grouped) vs player-side "your status changed"
  // (single). These only pick the presentation now — which context line and
  // icon to show. The destination comes from the backend.
  const isApply = notif.type === "recruitment_application"
  const isStatus = notif.type === "recruitment_application_status"
  // The text already names the club and the trial; the second line is the
  // club's own reason. The row opens the Applied tab (server URL).
  const isRemoved = notif.type === "recruitment_removed"
  const removedNote = isRemoved ? notif.data?.note?.trim() : undefined

  const isCareerDecision =
    notif.type === "career_verified" || notif.type === "career_rejected"
  const isCareerRequest = notif.type === "career_verification_request"
  const isCareerPrompt = notif.type === "career_add_prompt"

  const isRecruitment = isApply || isStatus || isCareerPrompt

  // An action, not a destination: the card answers in place, so it is neither a
  // link nor a button, because it holds two buttons of its own.
  const isOrgInvite = notif.type === "org_invite"
  const orgInviteId = isOrgInvite ? notif.data?.invite_id : undefined

  // The same for a squad's invite: Accept / Decline in place, the open state
  // from /squads/mine rather than from this snapshot.
  const isSquadInvite = notif.type === "squad_invite"
  const squadInviteId = isSquadInvite ? notif.data?.member_id : undefined

  // Platform-voiced: nobody did this, so there is no actor to show — the row
  // is from Goatza. The text names what failed; the server's sentence for
  // why goes underneath. The row opens the author's own posts / highlights.
  const isPublicationFailed = notif.type === "publication_failed"
  // The evening trial summary is Goatza speaking too: no actor. So is news
  // about a person's own boost (a club's carries the club as its actor).
  const isAboutOwnBoost = notif.type === "boost_ended" || notif.type === "boost_stopped"
  // The training reminder and the streak nudge are Goatza's voice as well,
  // and so is a badge earned (nobody gave it: the player did).
  const isTrainingNudge = notif.type === "training_reminder" || notif.type === "streak_at_risk"
  const isFromGoatza =
    isPublicationFailed ||
    notif.type === "trial_digest" ||
    isTrainingNudge ||
    notif.type === "match_result_reminder" ||
    notif.type === "badge_earned" ||
    (isAboutOwnBoost && !actor)
  // A grouped badge row (the server folds the badges one save moved into one
  // row): how many, for the pill on the tile. The text says the rest.
  const badgeCount =
    notif.type === "badge_earned" && typeof notif.data?.badge_count === "number"
      ? notif.data.badge_count
      : 0
  const publicationError = isPublicationFailed
    ? notif.data?.error_message?.trim()
    : undefined

  // The backend resolved this against the RECIPIENT's route space, so an
  // org-recipient row keeps the reader inside /organization/admin/<id>/….
  // Rebuilding it here from `type` + ids is what used to flip people out of
  // their organization mid-click.
  const href = resolveNotificationHref(notif.url)

  // Only grouped applies stack avatars; status changes are single-actor (the org).
  const stackedActors = isApply ? notif.actors.slice(0, 3) : []
  const useStack = isApply && stackedActors.length > 1

  const contextTitle =
    notif.recruitment?.title ??
    (notif.data?.recruitment_title as string | undefined) ??
    notif.career_entry?.title ??
    // Achievements have no nested object on the grouped row — `data` is the
    // only place the title appears.
    (notif.data?.achievement_title as string | undefined)

  const body = (
    <>
      {/* Unread pip */}
      {!notif.is_read && <span className={styles.unreadPip} aria-label="Unread" />}

      {/* Avatar(s) + type badge */}
      <div className={styles.avatarWrap}>
        {useStack ? (
          <div className={styles.stackedAvatars}>
            {stackedActors.map((a, i) => (
              <span
                key={a.id}
                className={styles.stackedAvatar}
                style={{ zIndex: stackedActors.length - i }}
              >
                <Avatar
                  src={a.avatar}
                  initials={a.name?.slice(0, 2).toUpperCase() || "?"}
                  size="sm"
                />
              </span>
            ))}
          </div>
        ) : isFromGoatza ? (
          // Goatza speaking: a tile in the type's colour with the type's icon
          // (a badge's own), so a training nudge, a digest and a badge don't all
          // wear the same G. Hidden: the row's text already says what it is.
          <span
            className={styles.typeTile}
            style={{ "--tile-color": color } as CSSProperties}
            data-testid="notif-type-tile"
            aria-hidden="true"
          >
            <Icon icon={icon} width={22} height={22} />
          </span>
        ) : (
          <Avatar
            src={actor?.avatar}
            initials={actor?.name?.slice(0, 2).toUpperCase() || "?"}
            size="md"
          />
        )}
        {isFromGoatza ? (
          // The tile already is the type icon; a grouped badge row puts its
          // count where the corner icon would be.
          badgeCount >= 2 && (
            <span
              className={styles.countPill}
              style={{ "--tile-color": color } as CSSProperties}
              data-testid="notif-count"
              aria-hidden="true"
            >
              ×{badgeCount}
            </span>
          )
        ) : (
          <span
            className={styles.typeIcon}
            style={{ background: color }}
            data-testid="notif-type-icon"
            aria-hidden="true"
          >
            <Icon icon={icon} width={11} height={11} />
          </span>
        )}
      </div>

      {/* Content */}
      <div className={styles.content}>
        <p className={styles.text}>{notif.text}</p>

        {isPublicationFailed ? (
          publicationError && (
            <p className={styles.commentSnippet}>{publicationError}</p>
          )
        ) : isRemoved ? (
          removedNote && (
            <p className={styles.commentSnippet}>
              <Icon icon="mdi:format-quote-open" width={11} height={11} />
              {removedNote}
            </p>
          )
        ) : isRecruitment || isCareerDecision || isCareerRequest ? (
          contextTitle && (
            <p className={styles.recruitmentContext}>
              <Icon
                icon={
                  isCareerDecision || isCareerRequest
                    ? "mdi:timeline-text-outline"
                    : "mdi:bullhorn-variant-outline"
                }
                width={11}
                height={11}
              />
              {contextTitle}
            </p>
          )
        ) : (
          <>
            {notif.post?.content && (
              <p className={styles.postSnippet}>
                &quot;{notif.post.content.length > 60
                  ? notif.post.content.slice(0, 60) + "…"
                  : notif.post.content}&quot;
              </p>
            )}

            {notif.comment?.text && (
              <p className={styles.commentSnippet}>
                <Icon icon="mdi:comment-outline" width={11} height={11} />
                {notif.comment.text}
              </p>
            )}
          </>
        )}

        {squadInviteId && (
          <SquadInviteActions
            memberId={squadInviteId}
            squadId={notif.data?.squad?.id}
            squadName={notif.data?.squad?.name ?? "the squad"}
            orgUsername={notif.data?.organization?.username}
            jerseyNumber={notif.data?.jersey_number}
            positionName={notif.data?.position_name}
            recruitmentTitle={(notif.data?.recruitment_title as string | undefined) || undefined}
            onAnswered={handleClick}
          />
        )}

        {orgInviteId && (
          <OrgInviteActions
            inviteId={orgInviteId}
            organizationName={notif.data?.organization?.name ?? "this organization"}
            onAnswered={handleClick}
          />
        )}

        <time className={styles.time} dateTime={notif.created_at}>
          {dayjs(notif.created_at).fromNow()}
        </time>
      </div>

      {/* Post thumbnail */}
      {notif.post && notif.post.media && (

        <div className={styles.mediaThumbnail} aria-hidden="true">
          <PostThumb
            src={notif.post.media.type === "video" ? (notif.post.media.thumbnail || notif.post.media.url) : notif.post.media.url}
            isVideo={notif.post.media.type === "video"}
          />
        </div>
      )}
    </>
  )

  // The add-to-career prompt is the one type that is an ACTION rather than a
  // destination — it opens the confirm sheet in place, so it renders as a
  // button instead of a link.
  if (isOrgInvite || isSquadInvite) {
    return (
      <div className={`${styles.item} ${!notif.is_read ? styles.itemUnread : ""}`}>
        {body}
      </div>
    )
  }

  if (isCareerPrompt) {
    return (
      <button
        type="button"
        className={`${styles.item} ${styles.itemButton} ${!notif.is_read ? styles.itemUnread : ""}`}
        onClick={() => {
          handleClick()
          onAddToCareer(notif)
        }}
      >
        {body}
      </button>
    )
  }

  return (
    <Link
      href={href}
      className={`${styles.item} ${!notif.is_read ? styles.itemUnread : ""}`}
      onClick={handleClick}
    >
      {body}
    </Link>
  )
}

// ── Skeleton ──────────────────────────────────────────────────

function NotificationSkeleton() {
  return (
    <div className={styles.skeleton}>
      <div className={styles.skeletonAvatar} />
      <div className={styles.skeletonContent}>
        <div className={styles.skeletonLine} />
        <div className={styles.skeletonLineShort} />
      </div>
    </div>
  )
}

// ── Empty state ───────────────────────────────────────────────

function EmptyState() {
  return (
    <div className={styles.empty}>
      <span className={styles.emptyIcon}>
        <Icon icon="mdi:bell-sleep-outline" width={44} height={44} />
      </span>
      <p className={styles.emptyTitle}>All caught up</p>
      <p className={styles.emptySubtitle}>
        No notifications yet. When people follow or interact with you, you&apos;ll see it here.
      </p>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────

export default function NotificationsList() {
  const {
    data,
    isLoading,
    isError,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useNotifications()

  const { mutate: markAllRead, isPending: markingAll } = useMarkAllRead()

  // The `career_add_prompt` row opens this instead of navigating. Held here so
  // the sheet outlives the row's own render.
  const [careerPrompt, setCareerPrompt] = useState<Notification | null>(null)

  const sentinelRef = useRef<HTMLDivElement>(null)

  const handleObserver = useCallback(
    (entries: IntersectionObserverEntry[]) => {
      if (entries[0].isIntersecting && hasNextPage && !isFetchingNextPage) {
        fetchNextPage()
      }
    },
    [fetchNextPage, hasNextPage, isFetchingNextPage]
  )

  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    // Prefetch ~600px early so the next page is ready before the user hits the
    // bottom. Rows are cheap text (only a 60px thumbnail), so content-visibility
    // is deliberately NOT applied here — it only pays off on tall media cards.
    const observer = new IntersectionObserver(handleObserver, {
      rootMargin: "600px",
      threshold: 0,
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [handleObserver])

  const allNotifications = useMemo(
    () => data?.pages.flatMap((p) => p.results) ?? [],
    [data]
  )
  const hasUnread = allNotifications.some((n) => !n.is_read)

  if (isError) {
    return (
      <div className={styles.errorState}>
        <Icon icon="mdi:alert-circle-outline" width={36} height={36} />
        <p>Failed to load notifications.</p>
      </div>
    )
  }

  return (
    <div className={styles.container}>

      {/* ── Sticky header ── */}
      <div className={styles.header}>

        <h1 className={styles.title}>Notifications</h1>

        {/* One group, so the two controls wrap under the title together on a
            phone instead of being squeezed beside it. */}
        <div className={styles.headerActions}>
          {hasUnread && (
            <button
              className={styles.markAllBtn}
              onClick={() => markAllRead()}
              disabled={markingAll}
              type="button"
              aria-label="Mark all notifications as read"
            >
              {markingAll
                ? <Icon icon="mdi:loading" width={13} height={13} className={styles.spinIcon} />
                : <Icon icon="mdi:check-all" width={13} height={13} />
              }
              <span>Mark all read</span>
            </button>
          )}

          {/* Push notification toggle */}
          <NotificationBell showLabel />
        </div>
      </div>

      {/* What is waiting on the accounts this inbox is not about. */}
      <OtherAccountsBanner />

      {/* ── List ── */}
      <div className={styles.list}>
        {isLoading ? (
          Array.from({ length: 6 }).map((_, i) => <NotificationSkeleton key={i} />)
        ) : allNotifications.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            {allNotifications.map((notif) => (
              <NotificationItem
                key={notif.id}
                notif={notif}
                onAddToCareer={setCareerPrompt}
              />
            ))}
            <div ref={sentinelRef} className={styles.sentinel}>
              {isFetchingNextPage && (
                <>
                  <NotificationSkeleton />
                  <NotificationSkeleton />
                </>
              )}
            </div>
          </>
        )}
      </div>

      <OverlayPresence>
        {careerPrompt?.data?.application_id && (
          <CareerAddPromptSheet
            applicationId={careerPrompt.data.application_id}
            recruitmentId={
              careerPrompt.recruitment?.id ??
              (careerPrompt.data.recruitment_id as string | undefined)
            }
            organizationName={careerPrompt.actors[0]?.name}
            organizationLogo={careerPrompt.actors[0]?.avatar}
            onClose={() => setCareerPrompt(null)}
          />
        )}
      </OverlayPresence>
    </div>
  )
}