import { resolveNotificationHref } from "@/features/Notifications/services/notificationHref"
import type { NotificationType } from "@/features/Notifications/services/notifications.api"
import type { ToastContextValue, ToastVariant } from "@/shared/components/ui/Toast/Toast"

/**
 * Foreground push → toast.
 *
 * Only the PRESENTATION is decided here. Title and body come from the payload
 * (the backend owns notification copy) and the action target is always
 * `data.url` (the backend owns notification URLs) — this file builds no paths
 * of its own. It used to, for four of the fifteen types, which is how the
 * toast ended up pointing at /post/<id> long after the in-app list had moved
 * to /posts/<id>.
 */

type ToastPresentation = {
  /** Shown in place of the actor avatar when the payload carries none. */
  icon: string
  variant: ToastVariant
  duration: number
  actionLabel: string
}

// Icons match NOTIF_ICON in NotificationsList so a toast and the row it later
// becomes read as the same event. Longer durations go to the types that ask
// the reader to DO something rather than just informing them.
const TOAST_PRESENTATION: Record<NotificationType, ToastPresentation> = {
  follow: {
    icon: "mdi:account-plus",
    variant: "default",
    duration: 4000,
    actionLabel: "View profile",
  },
  follow_back: {
    icon: "mdi:account-check",
    variant: "default",
    duration: 4000,
    actionLabel: "View profile",
  },
  like: {
    icon: "mdi:heart",
    variant: "default",
    duration: 4000,
    actionLabel: "View post",
  },
  comment: {
    icon: "mdi:comment",
    variant: "info",
    duration: 5000,
    actionLabel: "Reply",
  },
  mention: {
    icon: "mdi:at",
    variant: "info",
    duration: 5000,
    actionLabel: "View post",
  },
  message: {
    icon: "mdi:message-text",
    variant: "info",
    duration: 5000,
    actionLabel: "Open chat",
  },
  recruitment_application: {
    icon: "mdi:account-multiple-plus",
    variant: "info",
    duration: 5000,
    actionLabel: "View applicants",
  },
  recruitment_application_status: {
    icon: "mdi:clipboard-check-outline",
    variant: "info",
    duration: 6000,
    actionLabel: "View application",
  },
  // The body carries the club's note, so it stays up long enough to read.
  // The action goes to the Applied tab (data.url) — the posting is gone.
  recruitment_removed: {
    icon: "mdi:delete-outline",
    variant: "default",
    duration: 7000,
    actionLabel: "My applications",
  },
  career_verification_request: {
    icon: "mdi:shield-search",
    variant: "warning",
    duration: 6000,
    actionLabel: "Review",
  },
  career_verified: {
    icon: "mdi:check-decagram",
    variant: "success",
    duration: 5000,
    actionLabel: "View profile",
  },
  career_rejected: {
    icon: "mdi:shield-off-outline",
    variant: "default",
    duration: 5000,
    actionLabel: "View profile",
  },
  career_add_prompt: {
    icon: "mdi:timeline-plus-outline",
    variant: "success",
    duration: 6000,
    actionLabel: "Add to career",
  },
  achievement_verification_request: {
    icon: "mdi:trophy-outline",
    variant: "warning",
    duration: 6000,
    actionLabel: "Review",
  },
  achievement_verified: {
    icon: "mdi:check-decagram",
    variant: "success",
    duration: 5000,
    actionLabel: "View profile",
  },
  achievement_rejected: {
    icon: "mdi:shield-off-outline",
    variant: "default",
    duration: 5000,
    actionLabel: "View profile",
  },
  // A post or highlight the server was holding could not be published. The
  // payload's title is already by target ("Your post couldn't be published" /
  // "Your highlight couldn't be added") and its body is the server's reason,
  // so it stays up long enough to read; data.url is the author's own posts
  // list or highlights screen. No actor: the icon stands in for one.
  publication_failed: {
    icon: "mdi:alert-circle-outline",
    variant: "error",
    duration: 8000,
    actionLabel: "View",
  },
  // The push asks something of the person, so it stays up. data.url is the
  // notifications page, where the card has Accept and Decline.
  org_invite: {
    icon: "mdi:account-plus-outline",
    variant: "info",
    duration: 8000,
    actionLabel: "View invite",
  },
  org_invite_accepted: {
    icon: "mdi:account-check-outline",
    variant: "success",
    duration: 5000,
    actionLabel: "View members",
  },
  org_invite_declined: {
    icon: "mdi:account-remove-outline",
    variant: "default",
    duration: 5000,
    actionLabel: "View members",
  },
  org_member_removed: {
    icon: "mdi:account-minus-outline",
    variant: "default",
    duration: 5000,
    actionLabel: "View",
  },
  org_role_changed: {
    icon: "mdi:account-convert-outline",
    variant: "info",
    duration: 5000,
    actionLabel: "View members",
  },
  org_owner_changed: {
    icon: "mdi:shield-account-outline",
    variant: "warning",
    duration: 7000,
    actionLabel: "View members",
  },
  squad_join_request: {
    icon: "mdi:account-multiple-plus-outline",
    variant: "info",
    duration: 6000,
    actionLabel: "Review",
  },
  squad_invite: {
    icon: "mdi:shield-account-outline",
    variant: "info",
    duration: 8000,
    actionLabel: "View invite",
  },
  squad_request_approved: {
    icon: "mdi:check-decagram",
    variant: "success",
    duration: 6000,
    actionLabel: "View squad",
  },
  squad_request_declined: {
    icon: "mdi:close-circle-outline",
    variant: "default",
    duration: 5000,
    actionLabel: "View",
  },
  squad_invite_accepted: {
    icon: "mdi:account-check-outline",
    variant: "success",
    duration: 5000,
    actionLabel: "View squad",
  },
  squad_member_removed: {
    icon: "mdi:account-remove-outline",
    variant: "default",
    duration: 5000,
    actionLabel: "View",
  },
  squad_member_moved: {
    icon: "mdi:swap-horizontal",
    variant: "default",
    duration: 5000,
    actionLabel: "View squad",
  },
  enquiry_received: {
    icon: "mdi:inbox-arrow-down-outline",
    variant: "info",
    duration: 6000,
    actionLabel: "Open",
  },
  // A follow-up reminder they set is due. data.url is the enquiry.
  enquiry_follow_up: {
    icon: "mdi:bell-ring-outline",
    variant: "info",
    duration: 6000,
    actionLabel: "Open enquiry",
  },
  // A club just posted a trial that fits them: worth a few seconds to read
  // the reasons line. data.url is the trial.
  trial_match: {
    icon: "mdi:whistle",
    variant: "info",
    duration: 7000,
    actionLabel: "View trial",
  },
  // The evening summary, from Goatza (no actor: the icon stands in). data.url
  // is the trial when there is one, else the matched list.
  trial_digest: {
    icon: "mdi:format-list-bulleted-square",
    variant: "info",
    duration: 6000,
    actionLabel: "See trials",
  },
  // Their training reminder, from Goatza. data.url is "/training".
  training_reminder: {
    icon: "mdi:alarm",
    variant: "info",
    duration: 6000,
    actionLabel: "Start training",
  },
  // A fixture still waiting for its result. data.url is "/matches?log=<id>".
  match_result_reminder: {
    icon: "mdi:scoreboard-outline",
    variant: "info",
    duration: 7000,
    actionLabel: "Add result",
  },
  // Their weekly streak is about to end. data.url is "/training".
  streak_at_risk: {
    icon: "mdi:fire",
    variant: "info",
    duration: 7000,
    actionLabel: "Keep it going",
  },
  // badge_earned is IN-APP ONLY: the server never pushes it (the done screen
  // and the edit toast celebrate a badge where it is earned; a sync or the
  // nightly catch-up leaves the row in the list). So this entry is never
  // used. It is here because every type has one; nothing was forgotten, so
  // don't add a push for it thinking it was.
  badge_earned: {
    icon: "mdi:medal",
    variant: "success",
    duration: 5000,
    actionLabel: "See badges",
  },
  // A boosted trial that fits them (the text says Promoted). data.url is the trial.
  promoted_trial: {
    icon: "mdi:bullhorn-outline",
    variant: "info",
    duration: 7000,
    actionLabel: "View trial",
  },
  // About their own boost. data.url is its results.
  boost_ended: {
    icon: "mdi:chart-bar",
    variant: "info",
    duration: 6000,
    actionLabel: "See results",
  },
  boost_stopped: {
    icon: "mdi:pause-circle-outline",
    variant: "info",
    duration: 6000,
    actionLabel: "See results",
  },
}

// A type this build doesn't know about still gets an action — the URL is
// resolved server-side, so there is nothing for the client to understand.
const FALLBACK_PRESENTATION: ToastPresentation = {
  icon: "mdi:bell",
  variant: "default",
  duration: 4000,
  actionLabel: "View",
}

/**
 * The query trees a foreground push makes stale, by type: the enquiries inbox,
 * its detail and the unread badge for enquiry_received, and the same for
 * enquiry_follow_up (its reminder is now due: the row's chip and the
 * "Follow-ups due" count). Polling covers the rest.
 */
export function queriesToRefresh(type: string | undefined): (readonly unknown[])[] {
  if (type === "enquiry_received" || type === "enquiry_follow_up") return [["enquiries"]]
  // A boost ended or stopped: its row and results moved, and a stop refunded
  // credits (the wallet lives under the billing keys).
  if (type === "boost_ended" || type === "boost_stopped") return [["boosts"], ["billing"]]
  return []
}

export const handleNotificationToast = (
  data: Record<string, string>,
  toast: ToastContextValue,
  /**
   * Client-side navigation — pass Next's `router.push`. Assigning
   * `window.location.href` here reloaded the whole app on every toast click,
   * throwing away the React Query cache and dropping the chat websocket.
   */
  navigate: (href: string) => void
) => {
  const presentation =
    TOAST_PRESENTATION[data.type as NotificationType] ?? FALLBACK_PRESENTATION

  const href = resolveNotificationHref(data.url)
  const hasAvatar = Boolean(data.actor_avatar)

  toast.show({
    title: data.title || "New notification",
    message: data.body || "",
    // Avatar when the actor has one, the type icon otherwise — Toast prefers
    // `icon` over the avatar when both are set, so they're mutually exclusive.
    avatarSrc: hasAvatar ? data.actor_avatar : undefined,
    avatarInitials: hasAvatar ? data.actor_initials : undefined,
    icon: hasAvatar ? undefined : presentation.icon,
    variant: presentation.variant,
    position: "top-right",
    duration: presentation.duration,
    action: {
      label: presentation.actionLabel,
      onClick: () => navigate(href),
    },
  })
}
