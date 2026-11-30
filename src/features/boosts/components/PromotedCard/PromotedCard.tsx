"use client"

/**
 * One Promoted item, drawn with the organic list's own card and labelled
 * "Promoted": a post is a normal PostCard (the label in its header) that opens
 * its OWN single-post viewer; a trial is a RecruitmentCard; a page the org
 * card; a profile the player card. The root carries the beacon: an impression
 * after a second half on screen, a tap when the card is opened.
 */

import { Icon } from "@iconify/react"
import type { ReactNode } from "react"

import FollowButton from "@/features/connections/components/FollowButton/FollowButton"
import type { ExploreOrg, ExploreUser } from "@/features/explore/api/explore.api"
import PostCard from "@/features/posts/components/PostCard/PostCard"
import { OutsideListViewer } from "@/features/posts/components/PostViewer/PostViewerProvider"
import type { FetchPostsParams, Post } from "@/features/posts/services/posts.api"
import RecruitmentCard from "@/features/recruitments/components/RecruitmentCard/RecruitmentCard"
import { withMatch } from "@/features/recruitments/services/recruitments.api"
import OrgCard from "@/shared/components/entity/OrgCard/OrgCard"
import UserCard from "@/shared/components/entity/UserCard/UserCard"

import { usePromotedBeacon } from "../../beacons"
import type { BoostSurface, PromotedItem } from "../../types"
import PromotedLabel from "../PromotedLabel/PromotedLabel"
import styles from "./PromotedCard.module.css"

const NO_QUERY_PARAMS: FetchPostsParams = {}

function placeMeta(city: string | undefined, distanceKm: number | null | undefined): ReactNode {
  const parts: string[] = []
  if (city) parts.push(city)
  if (distanceKm != null) parts.push(`${Math.round(distanceKm * 10) / 10} km`)
  if (!parts.length) return undefined
  return (
    <>
      <Icon icon="mdi:map-marker-outline" width={12} height={12} aria-hidden="true" />
      <span>{parts.join(" · ")}</span>
    </>
  )
}

function Body({ promo }: { promo: PromotedItem }) {
  switch (promo.type) {
    case "post":
      return (
        <OutsideListViewer>
          <PostCard post={promo.item as Post} queryParams={NO_QUERY_PARAMS} promoted />
        </OutsideListViewer>
      )
    case "trial":
      return (
        <>
          <PromotedLabel className={styles.label} />
          <RecruitmentCard
            recruitment={withMatch(promo.item as Parameters<typeof withMatch>[0])}
          />
        </>
      )
    case "page": {
      const org = promo.item as ExploreOrg
      return (
        <>
          <PromotedLabel className={styles.label} />
          <OrgCard
            className={styles.fill}
            org={org}
            meta={placeMeta(org.city, org.distance_km)}
            action={
              <FollowButton
                targetId={org.id}
                targetType="organization"
                name={org.name}
                initialFollowing={org.is_following}
                fullWidth
              />
            }
          />
        </>
      )
    }
    case "profile": {
      const user = promo.item as ExploreUser
      return (
        <>
          <PromotedLabel className={styles.label} />
          <UserCard
            className={styles.fill}
            user={user}
            meta={placeMeta(user.city, user.distance_km)}
            action={
              <FollowButton
                targetId={user.id}
                targetType="user"
                name={user.name}
                initialFollowing={user.is_following}
                fullWidth
              />
            }
          />
        </>
      )
    }
    default:
      return null
  }
}

export default function PromotedCard({
  promo,
  surface,
  className,
}: {
  promo: PromotedItem
  surface: BoostSurface
  className?: string
}) {
  const { attach, onClickCapture } = usePromotedBeacon(promo.boost_id, surface)
  return (
    <div
      ref={attach}
      onClickCapture={onClickCapture}
      className={className ? `${styles.promoted} ${className}` : styles.promoted}
      data-promoted-boost={promo.boost_id}
      data-promoted-type={promo.type}
    >
      <Body promo={promo} />
    </div>
  )
}
