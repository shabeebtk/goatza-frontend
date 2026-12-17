"use client"

import { useCallback, useEffect, useMemo, useRef } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { Icon } from "@iconify/react"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import { useNavigation } from "@/shared/services/navigation.service"
import { usePostLikes } from "@/features/posts/hooks/usePostLikes"
import type { PostLike } from "@/features/posts/services/posts.api"
import { reactionMeta } from "@/features/posts/utils/reactions"
import styles from "./PostLikesModal.module.css"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import {
  BackdropTransition,
  SheetTransition,
  useOverlayExiting,
} from "@/shared/components/ui/Overlay"

const SKELETON_COUNT = 8

interface PostLikesModalProps {
  postId: string
  /** Total likes count (from the post) — shown in the header until the list loads. */
  totalCount: number
  onClose: () => void
}

// ── Single reactor row ───────────────────────────────────────
function LikeRow({ like, onNavigate }: { like: PostLike; onNavigate: () => void }) {
  const { toProfile } = useNavigation()
  const { actor, actor_type } = like
  const avatar = actor.profile_photo || actor.logo || undefined
  const initials = (actor.name || actor.username || "?").slice(0, 2).toUpperCase()
  // The one definition the like button and the stats row use too.
  const meta = reactionMeta(like.type)

  return (
    <li className={styles.row}>
      <Link
        href={toProfile(actor.username, actor_type)}
        className={styles.main}
        onClick={onNavigate}
      >
        <Avatar src={avatar} initials={initials} size="md" className={styles.avatar} />
        <span className={styles.text}>
          <span className={styles.nameLine}>
            <span className={styles.name}>{actor.name || actor.username}</span>
          </span>
          {actor.headline && <span className={styles.headline}>{actor.headline}</span>}
        </span>
      </Link>

      <span className={styles.reaction} title={meta.label} aria-label={meta.label}>
        <Icon icon={meta.icon} width={22} height={22} />
      </span>
    </li>
  )
}

export default function PostLikesModal({ postId, totalCount, onClose }: PostLikesModalProps) {
  const backdropRef = useRef<HTMLDivElement>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)

  const {
    data,
    isLoading,
    isError,
    refetch,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = usePostLikes(postId, true)

  const rows = useMemo(() => data?.pages.flatMap((p) => p.results) ?? [], [data])
  const count = data?.pages[0]?.count ?? totalCount

  // Lock body scroll while open
  useBodyScrollLock()

  // Close on Escape — not again while the close animation plays. The parent
  // mounts this inside an OverlayPresence, so it stays mounted for the exit.
  const exiting = useOverlayExiting()
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape" && !exiting) onClose() }
    document.addEventListener("keydown", handler)
    return () => document.removeEventListener("keydown", handler)
  }, [onClose, exiting])

  // Infinite scroll
  const handleObserver = useCallback(
    (entries: IntersectionObserverEntry[]) => {
      const [entry] = entries
      if (entry.isIntersecting && hasNextPage && !isFetchingNextPage) {
        fetchNextPage()
      }
    },
    [fetchNextPage, hasNextPage, isFetchingNextPage]
  )
  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const observer = new IntersectionObserver(handleObserver, { rootMargin: "400px", threshold: 0 })
    observer.observe(el)
    return () => observer.disconnect()
  }, [handleObserver, rows.length])

  const handleBackdrop = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === backdropRef.current) onClose()
  }

  return createPortal(
    <BackdropTransition
      ref={backdropRef}
      className={styles.backdrop}
      onClick={handleBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Reactions"
    >
      <SheetTransition modalFrom={640} className={styles.sheet}>
        <div className={styles.handle} aria-hidden="true" />

        {/* ── Header ── */}
        <div className={styles.header}>
          <h2 className={styles.title}>
            Reactions
            {count > 0 && <span className={styles.count}>{count}</span>}
          </h2>
          <button className={styles.closeBtn} onClick={onClose} type="button" aria-label="Close">
            <Icon icon="mdi:close" width={20} height={20} />
          </button>
        </div>

        {/* ── Body ── */}
        <div className={styles.body}>
          {/* First load */}
          {isLoading && (
            <ul className={styles.list}>
              {Array.from({ length: SKELETON_COUNT }).map((_, i) => (
                <li key={i} className={styles.skeletonRow} aria-hidden="true">
                  <span className={styles.skelAvatar} />
                  <span className={styles.skelText}>
                    <span className={styles.skelLine} />
                    <span className={styles.skelLineSm} />
                  </span>
                  <span className={styles.skelReaction} />
                </li>
              ))}
            </ul>
          )}

          {/* Error */}
          {!isLoading && isError && (
            <div className={styles.stateBox} role="alert">
              <Icon icon="mdi:alert-circle-outline" width={40} height={40} />
              <p className={styles.stateTitle}>Couldn&apos;t load reactions</p>
              <button type="button" className={styles.retryBtn} onClick={() => refetch()}>
                <Icon icon="mdi:refresh" width={16} height={16} />
                Retry
              </button>
            </div>
          )}

          {/* Empty */}
          {!isLoading && !isError && rows.length === 0 && (
            <div className={styles.stateBox}>
              <div className={styles.stateIcon}>
                <Icon icon="mdi:lightning-bolt-outline" width={40} height={40} />
              </div>
              <p className={styles.stateTitle}>No reactions yet</p>
            </div>
          )}

          {/* Results */}
          {!isLoading && !isError && rows.length > 0 && (
            <ul className={styles.list}>
              {rows.map((like) => (
                <LikeRow key={`${like.actor_type}-${like.actor.id}`} like={like} onNavigate={onClose} />
              ))}
            </ul>
          )}

          {/* Infinite-scroll sentinel + spinner */}
          <div ref={sentinelRef} className={styles.sentinel} aria-hidden="true" />
          {isFetchingNextPage && (
            <div className={styles.loadingMore}>
              <span className={styles.spinner} aria-hidden="true" />
              <span>Loading more…</span>
            </div>
          )}
        </div>
      </SheetTransition>
    </BackdropTransition>,
    document.body
  )
}
