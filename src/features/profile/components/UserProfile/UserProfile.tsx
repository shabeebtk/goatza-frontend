"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Icon } from "@iconify/react"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import DefaultArt from "@/shared/components/ui/DefaultArt/DefaultArt"
import Button from "@/shared/components/ui/Button/Button"
import PhotoEditModal from "@/features/profile/components/PhotoEditModal/PhotoEditModal"
import EditProfileModal from "@/features/profile/components/EditProfileModal/EditProfileModal"
import UserSportsSection from "../UserSportsSection/UserSportsSection"
import CareerSection from "@/features/career/components/CareerSection/CareerSection"
import YourSquadsCard from "@/features/squads/components/YourSquadsCard/YourSquadsCard"
import AchievementsSection from "@/features/achievements/components/AchievementsSection/AchievementsSection"
import MatchDiarySection from "@/features/matchDiary/components/MatchDiarySection/MatchDiarySection"
import TrainingSection from "@/features/training/components/TrainingSection/TrainingSection"
import BadgesSection from "@/features/badges/components/BadgesSection/BadgesSection"
import UnavailableState from "@/shared/components/UnavailableState/UnavailableState"
import BlockedProfileBanner from "@/features/moderation/components/BlockedProfileBanner/BlockedProfileBanner"
import HighlightsRail from "@/features/highlights/components/HighlightsRail/HighlightsRail"
import PostsList from "@/features/posts/components/PostsList/PostsList.tsx"
import CreatePostModal from "@/features/posts/components/CreatePostModal/CreatePostModal"
import ProfileShareMenu from "@/features/profile/components/ProfileShareMenu/ProfileShareMenu"
import ProfileSkeleton from "@/features/profile/components/ProfileSkeleton/ProfileSkeleton"
import { usePublicProfile } from "@/features/profile/context/PublicProfileContext"
import {
  useUserProfile,
  useFollowUser,
} from "@/features/profile/hooks/useProfileQueries"
import { useNavigation } from "@/shared/services/navigation.service"
import { OverlayPresence } from "@/shared/components/ui/Overlay"
import type { UserProfile } from "@/features/profile/services/profile.api"
import type { PublicUserProfile } from "@/features/profile/services/publicProfile.api"
import { ageGroupBadge } from "@/features/profile/utils/ageGroup"
import YourPagesRow from "@/features/profile/components/YourPagesRow/YourPagesRow"
import ProfileViewsEntry from "@/features/profileViews/components/ProfileViewsEntry/ProfileViewsEntry"
import BoostEntry from "@/features/boosts/components/BoostEntry/BoostEntry"
import { PERSON_ACCOUNT } from "@/features/plans/billing"
import { useRecordProfileView } from "@/features/profileViews/hooks/useProfileViews"
import { canRecordProfileView } from "@/features/profileViews/recordRule"
import WatchButton from "@/features/scouting/components/WatchButton/WatchButton"
import { canShowWatch } from "@/features/scouting/scouting"
import { useAuthStore } from "@/store/auth.store"
import { useImageFailed } from "@/shared/hooks/useImageFailed"
import styles from "./UserProfile.module.css"

// ── Stat pill ─────────────────────────────────────────────────
function StatPill({
  value, label, href, onWalled,
}: {
  value: string | number
  label: string
  href?: string
  /** Public view: tapping walls instead of opening the follower list. */
  onWalled?: () => void
}) {
  const content = (
    <>
      <span className={styles.statValue}>{Number(value).toLocaleString()}</span>
      <span className={styles.statLabel}>{label}</span>
    </>
  )

  // The count itself is public — it is on the card in every listing already —
  // but the LIST behind it is not. Follower graphs are the highest-value thing
  // to scrape off a profile, so an anonymous tap hits the wall rather than
  // opening /network.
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

// ── Follow button ─────────────────────────────────────────────
function FollowButton({
  profileId, username, isFollowing, isFollowedBy,
}: {
  profileId: string; username: string; isFollowing: boolean; isFollowedBy: boolean
}) {
  const { follow, unfollow } = useFollowUser(username)
  const loading = follow.isPending || unfollow.isPending
  const handleClick = () =>
    isFollowing ? unfollow.mutate(profileId) : follow.mutate(profileId)

  const label = isFollowing ? "Following" : isFollowedBy ? "Follow Back" : "Follow"
  const icon = isFollowing ? "mdi:check" : "mdi:plus"
  const variant: "brand" | "outline" = isFollowing ? "outline" : "brand"

  return (
    <Button
      variant={variant}
      size="sm"
      fullWidth
      loading={loading}
      onClick={handleClick}
      leftIcon={<Icon icon={icon} width={15} height={15} />}
      className={isFollowing ? styles.followingBtn : undefined}
    >
      {label}
    </Button>
  )
}

// ── Main ─────────────────────────────────────────────────────
interface UserProfileProps {
  username: string
  isOwn?: boolean
  /**
   * Server-fetched public payload. Its PRESENCE is what puts this component in
   * public (logged-out) mode — one component, one render path, two payloads.
   * When set, the authenticated profile query is disabled: that endpoint is
   * IsAuthenticated and would 401 for the visitor this prop exists for.
   */
  publicProfile?: PublicUserProfile
}

type PhotoModalType = "profile" | "cover" | null

export default function UserProfile({
  username,
  isOwn = false,
  publicProfile,
}: UserProfileProps) {
  const router = useRouter()
  const { toMessage, toNetwork } = useNavigation()
  const publicView = usePublicProfile()
  const isPublicView = Boolean(publicProfile)

  const {
    data: fetchedProfile,
    isLoading: isFetching,
    isError,
  } = useUserProfile(username, !isPublicView)

  // The public payload is already the shape this component renders, minus the
  // fields it omits by design (see UserProfile in profile.api.ts).
  const profile = (publicProfile as UserProfile | undefined) ?? fetchedProfile
  const isLoading = isPublicView ? false : isFetching

  // Who is looking: the Watch button is for a coach or scout acting as themselves.
  const viewerRole = useAuthStore((s) => s.user?.role)
  const actorType = useAuthStore((s) => s.actorType)

  const [photoModal, setPhotoModal] = useState<PhotoModalType>(null)
  const [editProfileOpen, setEditProfileOpen] = useState(false)
  const [postModalOpen, setPostModalOpen] = useState(false)

  const wall = (action: string) => () => publicView?.openLoginWall(action)

  // A cover that fails to load shows the plain cover, as a missing one does.
  // Before the early returns, as hooks must be.
  const cover = useImageFailed(profile?.cover_photo)

  // Who viewed your profile: record this open, as the active actor, once per
  // actor and username per page session. Never your own profile, never the
  // logged-out view, never a profile you blocked (one that blocked you never
  // loads). Fire and forget: nothing here waits for it. Called before the
  // early returns below, as hooks must be.
  useRecordProfileView(
    fetchedProfile?.username,
    canRecordProfileView(fetchedProfile, { isPublicView, isOwn })
  )

  // After save: redirect if username changed, otherwise just close
  const handleProfileSaved = (updated: UserProfile) => {
    setEditProfileOpen(false)
    if (updated.username !== username) {
      router.replace(`/profile/${updated.username}`)
    }
  }

  // ── Loading skeleton ──────────────────────────────────────────
  // The SAME silhouette the route's loading.tsx and PublicShell draw, in the
  // same column. A signed-in viewer always passes through this fetch (the
  // server bundle is the anonymous view and is discarded for them), so a
  // skeleton of its own here was a second, differently shaped load on every
  // profile open.
  if (isLoading) {
    return <ProfileSkeleton />
  }

  // Deleted, deactivated, blocked or a typo: the server answers them all the same,
  // on purpose, so this does too.
  if (isError || !profile) {
    return <UnavailableState icon="mdi:account-off-outline" />
  }

  const rel = profile.relationship
  // A logged-out visitor is never "me", whatever else is passed in.
  const isMe = !isPublicView && (isOwn || (rel?.is_me ?? false))

  // §1.5 — YOU blocked THEM. The shell stays (you know who this is and you
  // are entitled to find the Unblock button), but everything the profile owns
  // is withheld: counts, actions, highlights, posts, career, achievements,
  // diary. The server already empties those endpoints for this viewer; not
  // rendering them is what stops a row of zeroes reading as real data.
  //
  // The other direction needs nothing here: a viewer THEY blocked never gets
  // a payload at all, the query 404s, and the not-found state below is the
  // same one an unknown username produces.
  const isBlockedByMe = Boolean(
    profile.is_blocked_by_me ?? rel?.is_blocked_by_me
  )

  // Watch: a coach or scout acting as themselves, on a player who isn't them,
  // signed in and not blocked (features/scouting).
  const showWatch = canShowWatch({
    viewerRole,
    actorType,
    profileRole: profile.role,
    isMe,
    isPublicView,
    isBlockedByMe,
  })

  // Somebody who runs a club. Their profile is the same page, without the
  // parts that only describe a player. Asked of the ROLE, never of what is
  // missing: a player with nothing filled in is who the prompts are for.
  const runsAClub = profile.role === "org_user"

  // The public payload carries a server-derived band instead of a raw
  // birthdate — the date itself never leaves the server on that path.
  // An age group is a playing category: "Senior" on a club manager reads as a
  // squad they are not in.
  const ageGroup = runsAClub
    ? null
    : profile.age_group ?? ageGroupBadge(profile.birthdate)

  // A cover that failed to load is no cover: no photo and nothing to view.
  const hasCover = Boolean(profile.cover_photo) && !cover.failed

  return (
    <>
      <div className={styles.profilePage}>
        <div className={styles.profileCard}>

          {/* ── Cover ── */}
          <div className={styles.coverWrap}>
            {hasCover ? (
              <img src={profile.cover_photo} alt="Cover" className={styles.coverImg} {...cover.imgProps} />
            ) : (
              // The pitch artwork, seeded by the profile so two people with no
              // cover still get two different shots.
              <DefaultArt variant="cover" seed={profile.id} />
            )}
            <div className={styles.coverOverlay} aria-hidden="true" />

            {isMe && (
              <button
                className={styles.coverEditBtn}
                onClick={() => setPhotoModal("cover")}
                aria-label="Change cover photo"
                title="Change cover photo"
                type="button"
              >
                <Icon icon="mdi:camera-outline" width={20} height={20} aria-hidden="true" />
              </button>
            )}

            {/* Viewing a photo full-screen is free — it's already on the page.
                Only the EDIT affordances above are owner-gated. */}
            {!isMe && hasCover && (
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

          {/* ── Body ── */}
          <div className={styles.profileBody}>

            {/* Avatar + action buttons */}
            <div className={styles.avatarRow}>
              <div className={styles.avatarWrap}>
                <button
                  className={styles.avatarClickWrap}
                  onClick={() => setPhotoModal("profile")}
                  aria-label={isMe ? "Change profile photo" : "View profile photo"}
                  type="button"
                >
                  <Avatar
                    src={profile.profile_photo}
                    initials={profile.name?.slice(0, 2).toUpperCase()}
                    size="xl"
                    pro={profile.is_pro}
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
                {/* Empty if we want to keep space, or optionally moved follows-you chip here later, but leaving structure in case */}
                {!isMe && rel?.is_followed_by && !rel.is_following && (
                  <span className={styles.followsYouChip}>Follows you</span>
                )}
              </div>
            </div>

            {/* Name + username + sport badge — read-only now.
                The settings gear sits opposite the name on the same row: the
                cover, the avatar and the action buttons all own their own
                rows, so nothing here collides at phone widths. */}
            <div className={styles.nameRow}>
              <div className={styles.nameBlock}>
                <h1 className={styles.profileName}>{profile.name}</h1>
                <span className={styles.profileUsername}>@{profile.username}</span>

                <div className={styles.badgesRow}>
                  {profile.primary_sport && (
                    <>
                      <div className={styles.roleBadge}>
                        <Icon icon={profile.primary_sport.icon_name} width={13} height={13} />
                        {profile.primary_sport.sport}
                      </div>
                      {profile.primary_sport.primary_position && (
                        <div className={styles.roleBadge}>
                          {profile.primary_sport.primary_position}
                        </div>
                      )}
                    </>
                  )}
                  {ageGroup && (
                    <div className={styles.roleBadge} title="Age group">
                      {ageGroup}
                    </div>
                  )}
                  {profile.location && (
                    <div className={styles.roleBadge}>
                      <Icon icon="mdi:map-marker-outline" width={13} height={13} />
                      {profile.location.name}, {profile.location.country_code}
                    </div>
                  )}
                </div>
              </div>

              {/* Settings is personal to the signed-in account — there is no
                  org-admin variant, so this is a plain path, not a
                  useNavigation() link. */}
              {isMe && (
                <Link href="/settings" className={styles.settingsBtn} aria-label="Settings">
                  <Icon icon="mdi:cog-outline" width={20} height={20} />
                </Link>
              )}
            </div>

            {/* Headline — read-only */}
            {profile.headline ? (
              <p className={styles.profileHeadline}>{profile.headline}</p>
            ) : isMe ? (
              <p className={styles.profileHeadlineEmpty}>
                Add a headline — click Edit Profile
              </p>
            ) : null}

            {/* Stats. Counts always render; in public view the LIST behind
                each one is walled (see StatPill). Withheld entirely from a
                viewer who blocked this account — see isBlockedByMe. */}
            {!isBlockedByMe && (
            <div className={styles.statsRow}>
              <StatPill
                value={profile.followers_count}
                label="Followers"
                href={isPublicView ? undefined : toNetwork(profile.username, "user", "followers")}
                onWalled={isPublicView ? wall("see the followers of") : undefined}
              />
              <div className={styles.statDivider} />
              <StatPill
                value={profile.following_count}
                label="Following"
                href={isPublicView ? undefined : toNetwork(profile.username, "user", "following")}
                onWalled={isPublicView ? wall("see who's followed by") : undefined}
              />
              <div className={styles.statDivider} />
              <StatPill
                value={profile.connections_count}
                label="Connections"
                href={isPublicView ? undefined : toNetwork(profile.username, "user", "connections")}
                onWalled={isPublicView ? wall("see the connections of") : undefined}
              />
            </div>
            )}

            {/* The blocked state replaces the whole action row: no Follow, no
                Message, only the way back out. */}
            {isBlockedByMe && (
              <BlockedProfileBanner
                targetType="user"
                targetId={profile.id}
                username={profile.username}
              />
            )}

            {/* Profile Action Buttons (Moved from top) */}
            {!isBlockedByMe && (
            <div className={styles.profileActionsBase}>
              {isMe ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    fullWidth
                    className={styles.actionBtnFull}
                    onClick={() => setEditProfileOpen(true)}
                    leftIcon={<Icon icon="mdi:pencil-outline" width={15} height={15} />}
                  >
                    Edit Profile
                  </Button>
                  <ProfileShareMenu
                    target={{ type: "user", id: profile.id }}
                    username={profile.username}
                    name={profile.name}
                    avatarUrl={profile.profile_photo}
                    subtitle={profile.headline || profile.primary_sport?.sport}
                    isOwnProfile={isMe}
                    targetId={profile.id}
                    isBlockedByMe={isBlockedByMe}
                  />
                </>
              ) : (
                <>
                  {/* Public view: a Follow button that walls, so the visitor
                      sees the same affordance and the same call to action a
                      member does — an absent button converts nobody. */}
                  {isPublicView ? (
                    <span className={styles.actionBtnFull}>
                      <Button
                        variant="brand"
                        size="sm"
                        fullWidth
                        onClick={wall("follow")}
                        leftIcon={<Icon icon="mdi:plus" width={15} height={15} />}
                      >
                        Follow
                      </Button>
                    </span>
                  ) : (
                    rel && (
                      <span className={styles.actionBtnFull}>
                        <FollowButton
                          profileId={profile.id}
                          username={profile.username}
                          isFollowing={rel.is_following}
                          isFollowedBy={rel.is_followed_by}
                        />
                      </span>
                    )
                  )}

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
                      href={toMessage(profile.username)}
                      variant="outline"
                      size="sm"
                      fullWidth
                      className={styles.actionBtnFull}
                      leftIcon={<Icon icon="mdi:message-outline" width={15} height={15} />}
                    >
                      Message
                    </Button>
                  )}

                  {showWatch && (
                    <span className={styles.actionBtnFull}>
                      <WatchButton username={profile.username} playerName={profile.name} />
                    </span>
                  )}

                  <ProfileShareMenu
                    target={{ type: "user", id: profile.id }}
                    username={profile.username}
                    name={profile.name}
                    avatarUrl={profile.profile_photo}
                    subtitle={profile.headline || profile.primary_sport?.sport}
                    isOwnProfile={isMe}
                    targetId={profile.id}
                    isBlockedByMe={isBlockedByMe}
                  />
                </>
              )}
            </div>
            )}

            {/* The clubs they run, or the way to make one. Own profile only. */}
            {isMe && runsAClub && <YourPagesRow />}

            {/* Your own profile views: how many in the last 90 days, linking to
                /profile-views. Your own profile only. */}
            {isMe && <ProfileViewsEntry />}

            {/* "Boost profile", or "Boosted · N days left": your own profile,
                paid from your own credits, while boosts are open. */}
            {isMe && (
              <div className={styles.boostEntry}>
                <BoostEntry
                  variant="row"
                  targetType="profile"
                  targetId={profile.id}
                  account={PERSON_ACCOUNT}
                  canManage
                  label="Boost profile"
                  description="Get seen by clubs, coaches and scouts nearby"
                  preview={{
                    name: profile.name ?? profile.username,
                    subtitle: profile.headline ?? "",
                    image: profile.profile_photo ?? "",
                  }}
                />
              </div>
            )}

            {/* About */}
            {(profile.about || isMe) && (
              <>
                <div className={styles.sectionDivider} />
                <div className={styles.aboutBlock}>
                  <h2 className={styles.sectionTitle}>About</h2>
                  {profile.about ? (
                    <p className={styles.aboutText}>{profile.about}</p>
                  ) : (
                    <p className={styles.emptyHint}>
                      Add a bio — click Edit Profile above.
                    </p>
                  )}
                </div>
              </>
            )}

            {/* Everything below is profile-OWNED content. Withheld from a
                viewer who blocked this account; the server returns it empty
                for them anyway, so rendering the sections would only produce
                a column of empty rails. */}
            {!isBlockedByMe && (
            <>
            {/* Sports. For a club manager only when they have added one: "Add
                your sports to help scouts find you" is a player's prompt. The
                section draws its own divider then, so an absent one leaves
                no line behind. */}
            {!runsAClub && <div className={styles.sectionDivider} />}
            <UserSportsSection
              username={profile.username}
              isOwn={isMe}
              hideWhenEmpty={runsAClub}
            />

            {/* Highlights — above the posts tab. Renders nothing for a viewer
                who can see no clips, so it never leaves an empty section. */}
            <HighlightsRail
              owner={{
                username: profile.username,
                name: profile.name,
                profilePhoto: profile.profile_photo,
                position: profile.primary_sport?.primary_position,
                sport: profile.primary_sport?.sport,
              }}
              isOwn={isMe}
            />

            <div className={styles.sectionDivider} />
            <PostsList
              username={profile.username}
              isOwn={isMe}
              preview
              onCreatePost={() => setPostModalOpen(true)}
            />
            {/* PostsList reads its rows from the public context when there is
                one (see usePublicSection), so nothing extra is threaded here.
                Same for the sports, highlights, career and achievement
                sections above and below. */}

            {/* Career. Keyed by user id, not username (the endpoint is
                /careers/users/<user_id>). Renders nothing for a visitor
                looking at an empty history, so it carries its own top
                divider rather than taking one from here and leaving it
                orphaned above the page end. */}
            <CareerSection
              userId={profile.id}
              username={profile.username}
              isOwn={isMe}
            />

            {/* The owner's own squads, right under Career: what they are in, the
                invites waiting for them and the requests they sent. Never shown
                to anybody else, and absent when there is nothing in it. */}
            {isMe && <YourSquadsCard />}

            {/* Achievements — last section, directly under Career: the awards
                only mean anything against the stints that produced them, and
                an achievement can name the career entry it was won during.
                Same id-not-username keying and the same self-carried divider,
                for the same reasons. */}
            <AchievementsSection
              userId={profile.id}
              username={profile.username}
              isOwn={isMe}
            />

            {/* Match diary. Keyed by USERNAME, not id — the showcase endpoint
                is /matches/summary/<username>, the one match route that names
                a person at all.

                Last, and deliberately: career and achievements are claims
                about the past that other people verify, and this is the
                running record the player keeps themselves. Renders nothing for
                a visitor whose player has the showcase off — and nothing at
                all on the logged-out profile — so it carries its own top
                divider rather than taking one from here. Players only: anyone
                else has no diary, and the endpoint would only answer 404. */}
            {profile.role === "player" && (
              <MatchDiarySection
                username={profile.username}
                isOwn={isMe}
                visible={profile.match_summary_visible}
              />
            )}
            {/* Training: the summary a player chose to show (signed-in
                profiles only; one 404 renders nothing). Players only. */}
            {profile.role === "player" && (
              <TrainingSection
                username={profile.username}
                isOwn={isMe}
                visible={profile.training_summary_visible}
              />
            )}
            {/* Badges: what the player has earned, if they show them
                (signed-in profiles only; one 404 renders nothing). Players
                only. */}
            {profile.role === "player" && (
              <BadgesSection username={profile.username} isOwn={isMe} />
            )}
            </>
            )}

          </div>
        </div>
      </div>

      {/* ── Photo modal ── */}
      <OverlayPresence>
        {photoModal && (
          <PhotoEditModal
            type={photoModal}
            currentSrc={photoModal === "profile" ? profile.profile_photo : profile.cover_photo}
            username={profile.username}
            isOwn={isMe}
            onClose={() => setPhotoModal(null)}
          />
        )}
      </OverlayPresence>

      {/* ── Edit profile modal — only for own profile ── */}
      <OverlayPresence>
        {editProfileOpen && isMe && (
          <EditProfileModal
            profile={profile}
            onClose={() => setEditProfileOpen(false)}
            onSaved={handleProfileSaved}
          />
        )}
      </OverlayPresence>

      {/* ── Create post modal — own profile CTA ── */}
      <OverlayPresence>
        {postModalOpen && isMe && (
          <CreatePostModal
            username={profile.username}
            userAvatarUrl={profile.profile_photo}
            userInitials={profile.name?.slice(0, 2).toUpperCase()}
            displayName={profile.name}
            onClose={() => setPostModalOpen(false)}
          />
        )}
      </OverlayPresence>
    </>
  )
}
