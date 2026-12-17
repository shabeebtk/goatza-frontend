"use client"

import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Icon } from "@iconify/react"
import { useRouter } from "next/navigation"
import { useDeletePost, useToggleSave } from "../../hooks/usePostMutations"
import { usePromoteToHighlights } from "@/features/highlights/hooks/usePromoteToHighlights"
import { formatClipDuration } from "@/features/highlights/visibilityMeta"
import BlockConfirmSheet from "@/features/moderation/components/BlockConfirmSheet/BlockConfirmSheet"
import ReportSheet from "@/features/moderation/components/ReportSheet/ReportSheet"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import {
  BackdropTransition,
  OverlayPresence,
  SheetTransition,
  useOverlayExiting,
} from "@/shared/components/ui/Overlay"
import type { PostMedia } from "../../services/posts.api"
import { boostResultsHref } from "@/features/boosts/boosts"
import { useBoostEntryState } from "@/features/boosts/hooks/useBoosts"
import { openBoostSheet } from "@/features/boosts/store/boostSheet.store"
import type { BoostTargetPreview } from "@/features/boosts/types"
import { PERSON_ACCOUNT } from "@/features/plans/billing"
import type { BillingAccount } from "@/features/plans/types"
import styles from "./PostOptionsSheet.module.css"

/**
 * The post's author as the moderation sheets want it. Built by
 * usePostPermissions so every surface that opens this sheet agrees on it.
 */
export interface PostOptionsAuthor {
  id: string
  username: string
  name?: string
  type: "user" | "organization"
}

/**
 * Set only when the viewer may boost this post: their own public post, or
 * their club's with billing.manage (PostCard decides). The row itself asks the
 * server (/boosts/for) as the sheet opens, never before.
 */
export interface PostBoostOption {
  account: BillingAccount
  preview: BoostTargetPreview
}

interface PostOptionsSheetProps {
  postId: string
  isOwn: boolean
  isPreview? : boolean
  /** Whether the ACTIVE ACTOR has saved this post (drives the save row's copy). */
  isSaved?: boolean
  /**
   * Video items of this post. Present only when the viewer may promote them —
   * the post's own author, a player, acting as themselves (usePostPermissions
   * decides).
   */
  promotableVideos?: PostMedia[]
  onClose: () => void
  onEdit?: () => void
  /**
   * The post's author, so the sheet can offer "Block author". Omitted on an
   * own post (there is nobody to block) and by any caller that has not wired
   * it — the row simply does not render.
   */
  author?: PostOptionsAuthor
  boost?: PostBoostOption
}

export default function PostOptionsSheet({
  postId,
  isOwn,
  isPreview=false,
  isSaved = false,
  promotableVideos = [],
  onClose,
  onEdit,
  author,
  boost,
}: PostOptionsSheetProps) {
  const router = useRouter()
  const toast = useToast()
  const { mutate: deletePost, isPending: isDeleting } = useDeletePost(isPreview ? { mode: "preview" } : {})
  // Saves are per-ACTOR: acting as an org, this saves for the org. The actor
  // headers do that, so there is nothing to branch on here.
  const { mutate: toggleSave } = useToggleSave()
  const backdropRef = useRef<HTMLDivElement>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  // Second step of "Add to Highlights" when the post carries several videos.
  const [pickVideo, setPickVideo] = useState(false)
  const [blockOpen, setBlockOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)

  const boostEntry = useBoostEntryState(
    boost?.account ?? PERSON_ACCOUNT,
    "post",
    postId,
    !!boost && isOwn
  )

  // Never on your own post, and never without an author to name.
  const canBlock = !isOwn && Boolean(author)

  const { promote, isPromoting } = usePromoteToHighlights()
  const canPromote = promotableVideos.length > 0

  const addToHighlights = (mediaId: string) => {
    // Close on completion either way — the result is a toast, not sheet state.
    promote(mediaId, { onDone: onClose })
  }

  // Lock body scroll while open. Counted, so opening this over the post
  // viewer and closing either first leaves the page in the right state.
  useBodyScrollLock()

  // Close on Escape — not again while the close animation plays (the caller
  // mounts this inside an OverlayPresence, so it outlives its own close).
  const exiting = useOverlayExiting()
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !exiting) onClose()
    }
    document.addEventListener("keydown", handler)
    return () => document.removeEventListener("keydown", handler)
  }, [onClose, exiting])

  const handleBackdrop = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === backdropRef.current) onClose()
  }

  const handleDelete = () => {
    deletePost(postId, {
      onSuccess: () => {
        toast.show({
          title: "Post deleted",
          variant: "success",
          position: "top-right",
          duration: 3000,
        })
        onClose()
      },
      onError: () => {
        toast.show({
          title: "Failed to delete post",
          variant: "error",
          position: "top-right",
          duration: 4000,
        })
      },
    })
  }

  return createPortal(
    <BackdropTransition
      ref={backdropRef}
      className={styles.backdrop}
      onClick={handleBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Post options"
    >
      <SheetTransition modalFrom={640} className={styles.sheet}>
        {/* Drag handle (mobile) */}
        <div className={styles.handle} aria-hidden="true" />

        {confirmDelete ? (
          /* ── Delete confirmation ── */
          <div className={styles.confirm} role="alertdialog" aria-label="Delete post">
            <span className={styles.confirmIcon}>
              <Icon icon="mdi:trash-can-outline" width={26} height={26} />
            </span>
            <h3 className={styles.confirmTitle}>Delete this post?</h3>
            <p className={styles.confirmText}>
              This can&rsquo;t be undone. The post and its media will be permanently removed.
            </p>
            <div className={styles.confirmActions}>
              <button
                className={styles.confirmCancelBtn}
                onClick={() => setConfirmDelete(false)}
                disabled={isDeleting}
                type="button"
              >
                Cancel
              </button>
              <button
                className={styles.confirmDeleteBtn}
                onClick={handleDelete}
                disabled={isDeleting}
                type="button"
              >
                {isDeleting ? (
                  <>
                    <span className={styles.spinner} aria-hidden="true" />
                    Deleting…
                  </>
                ) : (
                  "Delete"
                )}
              </button>
            </div>
          </div>
        ) : pickVideo ? (
          /* ── Which video? (multi-video post) ── */
          <div className={styles.picker}>
            <h3 className={styles.pickerTitle}>Which clip?</h3>
            <p className={styles.pickerText}>
              This post has {promotableVideos.length} videos — pick the one to add
              to your highlights.
            </p>

            <div className={styles.pickerGrid}>
              {promotableVideos.map((media, i) => (
                <button
                  key={media.id}
                  type="button"
                  className={styles.pickerItem}
                  onClick={() => addToHighlights(media.id)}
                  disabled={isPromoting}
                >
                  {media.thumbnail_url ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={media.thumbnail_url}
                      alt=""
                      className={styles.pickerThumb}
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                    />
                  ) : (
                    <span className={styles.pickerThumbFallback} aria-hidden="true">
                      <Icon icon="mdi:video-outline" width={20} height={20} />
                    </span>
                  )}
                  <span className={styles.pickerMeta}>
                    Clip {i + 1}
                    {formatClipDuration(media.duration) &&
                      ` · ${formatClipDuration(media.duration)}`}
                  </span>
                </button>
              ))}
            </div>

            <button
              className={styles.cancelBtn}
              onClick={() => setPickVideo(false)}
              type="button"
            >
              Back
            </button>
          </div>
        ) : (
          <>
            {/* Options */}
            <div className={styles.options}>
              {/* Save — first, and offered on every post regardless of who
                  wrote it. Saves are private to the saver, so nothing about
                  this is visible to the author. */}
              <button
                className={styles.option}
                onClick={() => {
                  toggleSave({ post_id: postId })
                  onClose()
                }}
                type="button"
              >
                <span className={styles.optionIcon}>
                  <Icon
                    icon={isSaved ? "mdi:bookmark" : "mdi:bookmark-outline"}
                    width={20}
                    height={20}
                  />
                </span>
                <span className={styles.optionLabel}>
                  {isSaved ? "Remove from Saved" : "Save Post"}
                </span>
              </button>

              {/* Own-post edits — safe, reversible, so they sit up here with
                  the rest of the everyday actions. */}
              {isOwn && (
                <>
                  {/* Add to Highlights — own video posts, player acting as self */}
                  {canPromote && (
                    <button
                      className={styles.option}
                      onClick={() => {
                        if (promotableVideos.length === 1) {
                          addToHighlights(promotableVideos[0].id)
                          return
                        }
                        setPickVideo(true)
                      }}
                      disabled={isPromoting}
                      type="button"
                    >
                      <span className={styles.optionIcon}>
                        <Icon icon="mdi:play-box-outline" width={20} height={20} />
                      </span>
                      <span className={styles.optionLabel}>
                        {isPromoting ? "Adding…" : "Add to Highlights"}
                      </span>
                    </button>
                  )}

                  {/* Edit — opens the edit modal */}
                  <button
                    className={styles.option}
                    onClick={() => {
                      onClose()
                      onEdit?.()
                    }}
                    type="button"
                  >
                    <span className={styles.optionIcon}>
                      <Icon icon="mdi:pencil-outline" width={20} height={20} />
                    </span>
                    <span className={styles.optionLabel}>Edit Post</span>
                  </button>

                  {/* Boost post / View boost: only once the server said so. */}
                  {boost && boostEntry.state !== "hidden" && (
                    <button
                      className={styles.option}
                      onClick={() => {
                        onClose()
                        if (boostEntry.state === "boosted") {
                          router.push(boostResultsHref(boost.account, boostEntry.boost.id))
                        } else {
                          openBoostSheet({
                            targetType: "post",
                            targetId: postId,
                            account: boost.account,
                            preview: boost.preview,
                          })
                        }
                      }}
                      type="button"
                    >
                      <span className={styles.optionIcon}>
                        <Icon icon="mdi:rocket-launch-outline" width={20} height={20} />
                      </span>
                      <span className={styles.optionLabel}>
                        {boostEntry.state === "boosted" ? "View boost" : "Boost post"}
                      </span>
                    </button>
                  )}
                </>
              )}

              {/* Copy link — always */}
              <button
                className={styles.option}
                onClick={() => {
                  navigator.clipboard
                    .writeText(`${window.location.origin}/posts/${postId}`)
                    .then(() => {
                      toast.show({
                        title: "Link copied",
                        icon: "mdi:link",
                        position: "bottom-center",
                        duration: 2000,
                      })
                    })
                  onClose()
                }}
                type="button"
              >
                <span className={styles.optionIcon}>
                  <Icon icon="mdi:link-variant" width={20} height={20} />
                </span>
                <span className={styles.optionLabel}>Copy Link</span>
              </button>

              {/* ── Destructive, always LAST ──
                  Delete and Report are the two rows you can't casually undo,
                  so they sit furthest from the thumb's resting position and
                  below every safe action. Exactly one of them shows. */}
              {isOwn ? (
                <button
                  className={`${styles.option} ${styles.optionDanger}`}
                  onClick={() => setConfirmDelete(true)}
                  type="button"
                >
                  <span className={styles.optionIcon}>
                    <Icon icon="mdi:trash-can-outline" width={20} height={20} />
                  </span>
                  <span className={styles.optionLabel}>Delete Post</span>
                </button>
              ) : (
                <>
                  {canBlock && (
                    <button
                      className={`${styles.option} ${styles.optionDanger}`}
                      onClick={() => setBlockOpen(true)}
                      type="button"
                    >
                      <span className={styles.optionIcon}>
                        <Icon
                          icon="mdi:account-cancel-outline"
                          width={20}
                          height={20}
                        />
                      </span>
                      <span className={styles.optionLabel}>Block author</span>
                    </button>
                  )}

                  <button
                    className={`${styles.option} ${styles.optionDanger}`}
                    onClick={() => setReportOpen(true)}
                    type="button"
                  >
                    <span className={styles.optionIcon}>
                      <Icon icon="mdi:flag-outline" width={20} height={20} />
                    </span>
                    <span className={styles.optionLabel}>Report Post</span>
                  </button>
                </>
              )}
            </div>

            {/* Cancel */}
            <button
              className={styles.cancelBtn}
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
          </>
        )}
      </SheetTransition>
      <OverlayPresence>
        {reportOpen && (
          <ReportSheet
            targetType="post"
            targetId={postId}
            username={author?.username}
            // The block shortcut acts on the AUTHOR, not the post. Omitted when
            // the caller never wired an author — the sheet just hides the row.
            blockTarget={
              author
                ? {
                    type: author.type,
                    id: author.id,
                    username: author.username,
                    name: author.name,
                  }
                : undefined
            }
            // Close the whole options sheet too: the report is filed, and leaving
            // the menu open behind it invites a second tap on the same row.
            onClose={() => {
              setReportOpen(false)
              onClose()
            }}
          />
        )}
      </OverlayPresence>
      <OverlayPresence>
        {blockOpen && author && (
          <BlockConfirmSheet
            targetType={author.type}
            targetId={author.id}
            username={author.username}
            name={author.name}
            onClose={() => setBlockOpen(false)}
            // The feed cards are already filtered out by useBlock; closing the
            // options sheet too leaves the user back on a feed that no longer
            // contains the post they were looking at.
            onBlocked={onClose}
          />
        )}
      </OverlayPresence>
    </BackdropTransition>,
    document.body
  )
}