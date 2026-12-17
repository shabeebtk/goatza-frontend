"use client"

import { useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Icon } from "@iconify/react"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import PostLocationPicker from "../PostLocationPicker/PostLocationPicker"
import { CLEAR_SPORT, sportOptions, usePostSports } from "@/features/posts/hooks/usePostSports"
import { useUpdatePost } from "@/features/posts/hooks/usePostMutations"
import { getPostAspectRatio } from "@/features/posts/utils/media"
import { posterSrc, videoSrc } from "@/shared/services/mediaDelivery"
import type { Post, PostMedia, PostVisibility, PostLocation, UpdatePostPayload } from "@/features/posts/services/posts.api"
import type { PlaceResult } from "@/shared/services/places.service"
import { useProfileBias } from "@/features/profile/hooks/useProfileBias"
import MentionAutocomplete from "../MentionAutocomplete/MentionAutocomplete"
import { useMentionAutocomplete } from "../MentionAutocomplete/useMentionAutocomplete"
import Select from "@/shared/components/ui/Select/Select"
import shared from "../CreatePostModal/CreatePostModal.module.css"
import styles from "./EditPostModal.module.css"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import {
  BackdropTransition,
  OverlayPresence,
  SheetTransition,
} from "@/shared/components/ui/Overlay"
import { useSuspendPlayback } from "@/shared/media/playback"
import { settleViewport } from "@/shared/utils/settleViewport"

// ── Read-only media preview — clamped ratio, no editing ───────

function EditMediaPreview({ media }: { media: PostMedia[] }) {
  const [idx, setIdx] = useState(0)
  const sorted = useMemo(() => [...media].sort((a, b) => a.order - b.order), [media])
  const ratio = getPostAspectRatio(sorted)
  const total = sorted.length
  const current = sorted[Math.min(idx, total - 1)]

  return (
    <div className={styles.previewBox} style={{ aspectRatio: ratio }}>
      {current.media_type === "video" ? (
        <video
          key={current.file_url}
          // Already-uploaded media: the stored object is the exact file that
          // plays, same as the feed renders.
          src={videoSrc(current)}
          className={styles.previewMedia}
          poster={posterSrc(current) || undefined}
          muted
          playsInline
          preload="metadata"
        />
      ) : (
        <img key={current.file_url} src={current.file_url} className={styles.previewMedia} alt="" />
      )}

      {current.media_type === "video" && (
        <span className={styles.previewVideoBadge}>
          <Icon icon="mdi:play" width={12} height={12} /> Video
        </span>
      )}

      {total > 1 && (
        <>
          {idx > 0 && (
            <button
              type="button"
              className={`${styles.previewNav} ${styles.previewNavPrev}`}
              onClick={() => setIdx((i) => Math.max(0, i - 1))}
              aria-label="Previous"
            >
              <Icon icon="mdi:chevron-left" width={18} height={18} />
            </button>
          )}
          {idx < total - 1 && (
            <button
              type="button"
              className={`${styles.previewNav} ${styles.previewNavNext}`}
              onClick={() => setIdx((i) => Math.min(total - 1, i + 1))}
              aria-label="Next"
            >
              <Icon icon="mdi:chevron-right" width={18} height={18} />
            </button>
          )}
          <div className={styles.previewCounter}>{Math.min(idx, total - 1) + 1}/{total}</div>
        </>
      )}
    </div>
  )
}

// ── Visibility toggle (mirrors CreatePostModal) ───────────────

function VisibilityBtn({ value, onChange }: {
  value: PostVisibility
  onChange: (v: PostVisibility) => void
}) {
  return (
    <button
      type="button"
      className={shared.badgeBtn}
      onClick={() => onChange(value === "public" ? "followers" : "public")}
      aria-label={`Visibility: ${value}`}
    >
      <Icon icon={value === "public" ? "mdi:earth" : "mdi:account-group-outline"} width={13} height={13} />
      {value === "public" ? "Public" : "Followers"}
    </button>
  )
}

// Local location edit state: keep the original, clear it, or set a new place.
type LocationEdit =
  | { kind: "keep" }
  | { kind: "cleared" }
  | { kind: "set"; place: PlaceResult }

function buildLocationPayload(place: PlaceResult): PostLocation {
  return {
    provider:     place.provider,
    name:         place.name,
    type:         place.place_type,
    // The picker now resolves a real city for a venue, so prefer it and fall
    // back to the place name only when Google had no locality to give.
    city:         place.city || place.name,
    state:        place.state || undefined,
    country:      place.country || undefined,
    country_code: place.country_code,
    latitude:     place.latitude,
    longitude:    place.longitude,
    external_id:  place.external_id,
  }
}

interface EditPostModalProps {
  post: Post
  onClose: () => void
}

export default function EditPostModal({ post, onClose }: EditPostModalProps) {
  // The ACTOR's sports. An org's post is edited from the org's list, not
  // from the sports of whoever is signed in behind it.
  const { sports: actorSports } = usePostSports()
  const updatePost = useUpdatePost()

  const initialSportId = post.sport?.id ?? ""

  const [content, setContent]       = useState(post.content)
  const [visibility, setVisibility] = useState<PostVisibility>(post.visibility as PostVisibility)
  const [sportId, setSportId]       = useState(initialSportId)
  const [locationEdit, setLocationEdit] = useState<LocationEdit>({ kind: "keep" })
  const [locationOpen, setLocationOpen] = useState(false)
  // The actor's own coordinates, as a 50 km bias circle for place search.
  // Cache-only: never fetches, and null is a perfectly normal answer.
  const placeBias = useProfileBias()
  const [submitError, setSubmitError]   = useState<string | null>(null)
  const [saving, setSaving]             = useState(false)

  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const hasMedia = post.media.length > 0

  // The post's own sport stays selectable even when the actor has since
  // dropped it — `sportOptions` puts it back rather than letting a save
  // silently strip it. No preselect here: an edit starts from what the post
  // actually says, never from a default.
  const options = useMemo(
    () =>
      sportOptions(
        actorSports,
        sportId,
        post.sport
          ? {
              id: post.sport.id,
              name: post.sport.name,
              icon: post.sport.icon_name || "mdi:trophy-outline",
            }
          : null
      ),
    [actorSports, sportId, post.sport]
  )

  // Displayed location name (new pick → original → none).
  const displayLocationName =
    locationEdit.kind === "set"
      ? locationEdit.place.name
      : locationEdit.kind === "keep" && post.location
        ? post.location.name
        : null

  const isDirty =
    content !== post.content ||
    visibility !== post.visibility ||
    sportId !== initialSportId ||
    locationEdit.kind !== "keep"

  const contentValid = hasMedia ? true : content.trim().length >= 3
  const canSave = isDirty && contentValid && !saving

  // Lock body scroll while open
  useBodyScrollLock()
  useSuspendPlayback()

  const resizeTextarea = (ta: HTMLTextAreaElement) => {
    ta.style.height = "auto"
    ta.style.height = `${Math.min(ta.scrollHeight, 260)}px`
  }

  // ── @mention autocomplete ─────────────────────────────────────
  // Same hook and dropdown as the create composer — one behaviour, one place.
  const mention = useMentionAutocomplete({
    value: content,
    textareaRef,
    disabled: saving,
    onChange: (next: string) => {
      setContent(next)
      const ta = textareaRef.current
      if (ta) resizeTextarea(ta)
    },
  })

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setContent(e.target.value)
    resizeTextarea(e.target)
    mention.syncCaret()
  }

  const handleLocationChange = (place: PlaceResult | null) => {
    setLocationEdit(place ? { kind: "set", place } : { kind: "cleared" })
  }

  const requestClose = () => {
    if (!saving) onClose()
  }

  const handleSave = async () => {
    setSubmitError(null)
    const trimmed = content.trim()
    if (!hasMedia && trimmed.length < 3) {
      setSubmitError("Post content must be at least 3 characters.")
      textareaRef.current?.focus()
      return
    }

    const payload: UpdatePostPayload = {
      post_id:    post.id,
      content:    trimmed,
      visibility,
      sport_id:   sportId || null,
    }
    if (locationEdit.kind === "cleared") payload.location = null
    else if (locationEdit.kind === "set") payload.location = buildLocationPayload(locationEdit.place)
    // kind === "keep" → leave location untouched (omit)

    setSaving(true)
    try {
      await updatePost.mutateAsync(payload)
      void settleViewport()
      onClose()
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "Failed to save. Try again.")
      setSaving(false)
    }
  }

  const contentLen  = content.length
  const charWarning = contentLen > 2800

  // The callers mount this inside an OverlayPresence: it stays mounted (scroll
  // lock, playback suspension) until it has slid away.
  return createPortal(
    <BackdropTransition
      className={shared.backdrop}
      onClick={(e) => { if (e.target === e.currentTarget) requestClose() }}
      role="dialog"
      aria-modal="true"
      aria-label="Edit post"
    >
      <SheetTransition modalFrom={640} className={shared.modal}>

        {/* ── Header ── */}
        <div className={shared.header}>
          <h2 className={shared.headerTitle}>Edit Post</h2>
          <button className={shared.closeBtn} onClick={requestClose} disabled={saving} type="button" aria-label="Close">
            <Icon icon="mdi:close" width={20} height={20} />
          </button>
        </div>

        {/* ── Body ── */}
        <div className={shared.body}>

          {/* Author row */}
          <div className={shared.authorRow}>
            <Avatar
              src={post.author.profile_photo || post.author.logo}
              initials={post.author.name?.slice(0, 2).toUpperCase()}
              size="md"
            />
            <div className={shared.authorMeta}>
              <span className={shared.authorName}>{post.author.name}</span>
              <div className={shared.authorBadges}>
                <VisibilityBtn value={visibility} onChange={setVisibility} />

                {/* Sport — the same badge-shaped picker the create
                    composer uses; both read this stylesheet. */}
                {options.length > 0 && (
                  <Select
                    className={shared.sportField}
                    size="sm"
                    aria-label="Tag a sport"
                    sheetTitle="Tag a sport"
                    placeholder="Sport"
                    leadingIcon="mdi:shape-outline"
                    value={sportId}
                    onChange={(next) =>
                      setSportId(next === CLEAR_SPORT ? "" : next)
                    }
                    options={options}
                  />
                )}

                {/* Location toggle / pill */}
                {displayLocationName ? (
                  <div className={shared.badgePill}>
                    <Icon icon="mdi:map-marker" width={12} height={12} />
                    <span className={shared.badgePillText}>{displayLocationName}</span>
                    <button
                      type="button"
                      className={shared.badgePillClose}
                      onClick={() => setLocationEdit({ kind: "cleared" })}
                      aria-label="Remove location"
                    >
                      <Icon icon="mdi:close" width={10} height={10} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={`${shared.badgeBtn} ${locationOpen ? shared.badgeBtnActive : ""}`}
                    onClick={() => setLocationOpen((v) => !v)}
                    aria-label="Add location"
                  >
                    <Icon icon="mdi:map-marker-plus-outline" width={13} height={13} />
                    LOCATION
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Above the textarea, same as the create composer — see the note
              there: below it, the media preview buries the list. */}
          <MentionAutocomplete
            open={mention.isOpen}
            options={mention.options}
            activeIndex={mention.activeIndex}
            onSelect={mention.select}
            onHover={mention.setActiveIndex}
          />

          {/* Content textarea */}
          <textarea
            ref={textareaRef}
            className={shared.contentTextarea}
            placeholder="What's on your mind?"
            value={content}
            onChange={handleTextChange}
            onKeyDown={(e) => mention.handleKeyDown(e)}
            onKeyUp={mention.syncCaret}
            onClick={mention.syncCaret}
            onBlur={mention.close}
            rows={3}
            maxLength={3000}
            disabled={saving}
            aria-label="Post content"
          />

          {charWarning && (
            <p className={`${shared.charCount} ${contentLen > 2950 ? shared.charCountDanger : ""}`}>
              {3000 - contentLen} remaining
            </p>
          )}

          {/* Location — full-screen search, portalled above this modal.
              Opening it with a value set is the edit case: the screen shows
              the current pick with its own Remove. */}
          <OverlayPresence>
            {locationOpen && (
              <PostLocationPicker
                value={locationEdit.kind === "set" ? locationEdit.place : null}
                onChange={handleLocationChange}
                onClose={() => setLocationOpen(false)}
                disabled={saving}
                bias={placeBias}
              />
            )}
          </OverlayPresence>

          {/* Media preview — read-only (media can't be edited) */}
          {hasMedia && (
            <>
              <div className={styles.mediaPreview}>
                <EditMediaPreview media={post.media} />
              </div>
              <p className={styles.mediaHint}>
                <Icon icon="mdi:lock-outline" width={13} height={13} />
                Photos and video can&rsquo;t be changed
              </p>
            </>
          )}

          {/* Error */}
          {submitError && (
            <p className={shared.submitError} role="alert">
              <Icon icon="mdi:alert-circle-outline" width={14} height={14} />
              {submitError}
            </p>
          )}
        </div>

        {/* ── Footer ── */}
        <div className={shared.footer}>
          <div className={shared.footerTools}>
            <span className={styles.footerNote}>Editing post</span>
          </div>
          <div className={shared.footerRight}>
            <button type="button" className={shared.postBtn} onClick={handleSave} disabled={!canSave}>
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>

      </SheetTransition>
    </BackdropTransition>,
    document.body
  )
}
