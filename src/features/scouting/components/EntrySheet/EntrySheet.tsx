"use client"

import { useState } from "react"
import { Icon } from "@iconify/react"

import ProBadge from "@/features/plans/components/ProBadge/ProBadge"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import Button from "@/shared/components/ui/Button/Button"
import { keepFocusProps } from "@/shared/hooks/keepFocus"
import { settleViewport } from "@/shared/utils/settleViewport"

import { useUpdateWatchlistEntry } from "../../hooks/useScouting"
import { useScoutUpgrade } from "../../hooks/useScoutUpgrade"
import { addTag, initialsOf, playerMeta, stageLabel } from "../../scouting"
import {
  NOTE_MAX,
  STAGE_LABELS,
  TAGS_MAX,
  type EntryPatch,
  type ScoutStage,
  type WatchlistEntry,
} from "../../types"
import ScoutSheet from "../ScoutSheet/ScoutSheet"
import StarRating from "../StarRating/StarRating"
import styles from "./EntrySheet.module.css"

export const PRO_FIELDS_LINE = "Notes, ratings and tags are part of Pro"

const FALLBACK_STAGES = (Object.keys(STAGE_LABELS) as ScoutStage[]).map((key) => ({
  key,
  label: STAGE_LABELS[key],
}))

/** What changed, and nothing else (the server takes a partial PATCH). */
export function entryChanges(
  entry: WatchlistEntry,
  draft: { rating: number | null; stage: ScoutStage; tags: string[]; note: string }
): EntryPatch {
  const patch: EntryPatch = {}
  if (draft.rating !== entry.rating) patch.rating = draft.rating
  if (draft.stage !== entry.stage) patch.stage = draft.stage
  if (draft.tags.join("\u0000") !== entry.tags.join("\u0000")) patch.tags = draft.tags
  if (draft.note.trim() !== entry.note) patch.note = draft.note.trim()
  return patch
}

/**
 * One entry: rating, stage, tags and the note. Pro edits; Free reads what is
 * stored (a downgrade hides nothing) under one line pointing at Pro, and can
 * still remove. Saving is optimistic: the sheet closes at once and a refusal
 * puts the list back with a toast.
 */
export default function EntrySheet({
  entry,
  pro,
  stages,
  tagSuggestions,
  onClose,
  onRemove,
  profileHref,
}: {
  entry: WatchlistEntry
  pro: boolean
  stages?: { key: ScoutStage; label: string }[]
  tagSuggestions: string[]
  onClose: () => void
  /** Asks first (the owner shows the question). */
  onRemove: () => void
  profileHref: string
}) {
  const update = useUpdateWatchlistEntry()
  const openUpgrade = useScoutUpgrade()

  const [rating, setRating] = useState<number | null>(entry.rating)
  const [stage, setStage] = useState<ScoutStage>(entry.stage)
  const [tags, setTags] = useState<string[]>(entry.tags)
  const [tagText, setTagText] = useState("")
  const [tagError, setTagError] = useState<string | undefined>()
  const [note, setNote] = useState(entry.note)

  const stageOptions = stages?.length ? stages : FALLBACK_STAGES
  const { player } = entry
  const meta = playerMeta(player)

  const commitTag = (raw: string) => {
    const result = addTag(tags, raw)
    setTags(result.tags)
    setTagError(result.error)
    if (!result.error) setTagText("")
  }

  const onTagKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault()
      commitTag(tagText)
    } else if (event.key === "Backspace" && !tagText && tags.length) {
      setTags(tags.slice(0, -1))
      setTagError(undefined)
    }
  }

  const onTagChange = (value: string) => {
    // A comma typed or pasted is a separator: everything before it is a tag.
    if (value.includes(",")) {
      const parts = value.split(",")
      let next = tags
      let error: string | undefined
      for (const part of parts.slice(0, -1)) {
        const result = addTag(next, part)
        next = result.tags
        error = result.error ?? error
      }
      setTags(next)
      setTagError(error)
      setTagText(parts[parts.length - 1])
      return
    }
    setTagText(value)
    setTagError(undefined)
  }

  const typed = tagText.trim().toLowerCase()
  const suggestions = tagSuggestions
    .filter((tag) => !tags.some((chosen) => chosen.toLowerCase() === tag.toLowerCase()))
    .filter((tag) => !typed || tag.toLowerCase().startsWith(typed))
    .slice(0, 8)

  const save = (close: () => void) => {
    // A tag still in the box counts, like pressing Enter first.
    const finalTags = tagText.trim() ? addTag(tags, tagText).tags : tags
    const patch = entryChanges(entry, { rating, stage, tags: finalTags, note })
    void settleViewport()
    if (Object.keys(patch).length) {
      update.mutate({ entryId: entry.id, listId: entry.list_id, patch })
    }
    close()
  }

  return (
    <ScoutSheet
      title={player.name}
      onClose={onClose}
      footer={(close, navigateAway) => (
        <div className={styles.footer}>
          <button type="button" className={styles.remove} onClick={onRemove}>
            Remove
          </button>
          <span className={styles.footerSpacer} />
          <Button variant="outline" size="sm" onClick={() => navigateAway(profileHref)}>
            View profile
          </Button>
          {pro && (
            <Button variant="brand" size="sm" onClick={() => save(close)}>
              Save
            </Button>
          )}
        </div>
      )}
    >
      {() => (
        <div className={styles.body}>
          <div className={styles.player}>
            <Avatar
              src={player.profile_photo || undefined}
              alt=""
              initials={initialsOf(player.name)}
              size="md"
              pro={player.is_pro}
            />
            <span className={styles.playerText}>
              <span className={styles.playerName}>{player.name}</span>
              {meta && <span className={styles.playerMeta}>{meta}</span>}
            </span>
          </div>

          {!pro && (
            <div className={styles.locked}>
              <Icon icon="mdi:lock-outline" width={18} height={18} aria-hidden="true" />
              <p>{PRO_FIELDS_LINE}</p>
              <Button variant="outline" size="sm" onClick={openUpgrade}>
                See Pro
              </Button>
            </div>
          )}

          <section className={styles.field} aria-labelledby="entry-rating">
            <h3 id="entry-rating" className={styles.label}>
              Rating
            </h3>
            {pro ? (
              <StarRating value={rating} onChange={setRating} />
            ) : (
              <p className={styles.readValue}>
                {entry.rating ? <StarRating value={entry.rating} size="sm" /> : "Not rated"}
              </p>
            )}
          </section>

          <section className={styles.field} aria-labelledby="entry-stage">
            <h3 id="entry-stage" className={styles.label}>
              Stage
            </h3>
            {pro ? (
              <div className={styles.chips} role="group" aria-labelledby="entry-stage">
                {stageOptions.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    className={`${styles.chip} ${stage === option.key ? styles.chipOn : ""}`}
                    aria-pressed={stage === option.key}
                    onClick={() => setStage(option.key)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            ) : (
              <p className={styles.readValue}>{stageLabel(entry.stage, stages)}</p>
            )}
          </section>

          <section className={styles.field} aria-labelledby="entry-tags">
            <h3 id="entry-tags" className={styles.label}>
              Tags{pro && <span className={styles.hint}> · up to {TAGS_MAX}</span>}
            </h3>
            {pro ? (
              <>
                <div className={styles.tagBox}>
                  {tags.map((tag) => (
                    <span key={tag} className={styles.tag}>
                      {tag}
                      <button
                        type="button"
                        className={styles.tagRemove}
                        aria-label={`Remove tag ${tag}`}
                        onClick={() => {
                          setTags(tags.filter((existing) => existing !== tag))
                          setTagError(undefined)
                        }}
                        {...keepFocusProps}
                      >
                        <Icon icon="mdi:close" width={14} height={14} aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                  <input
                    className={styles.tagInput}
                    value={tagText}
                    onChange={(event) => onTagChange(event.target.value)}
                    onKeyDown={onTagKeyDown}
                    placeholder={tags.length >= TAGS_MAX ? "" : "Add a tag"}
                    aria-label="Add a tag"
                    aria-describedby={tagError ? "entry-tag-error" : undefined}
                    enterKeyHint="done"
                    autoComplete="off"
                  />
                </div>
                {tagError && (
                  <p id="entry-tag-error" className={styles.error} role="alert">
                    {tagError}
                  </p>
                )}
                {suggestions.length > 0 && tags.length < TAGS_MAX && (
                  <div className={styles.suggestions} aria-label="Your tags">
                    {suggestions.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        className={styles.suggestion}
                        onClick={() => commitTag(tag)}
                        {...keepFocusProps}
                      >
                        + {tag}
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : entry.tags.length ? (
              <div className={styles.tagBox} data-readonly="">
                {entry.tags.map((tag) => (
                  <span key={tag} className={styles.tag}>
                    {tag}
                  </span>
                ))}
              </div>
            ) : (
              <p className={styles.readValue}>No tags</p>
            )}
          </section>

          <section className={styles.field}>
            <label htmlFor="entry-note" className={styles.label}>
              Note
            </label>
            {pro ? (
              <>
                <textarea
                  id="entry-note"
                  className={styles.note}
                  value={note}
                  maxLength={NOTE_MAX}
                  rows={5}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="What did you see?"
                />
                <p className={styles.counter} aria-live="polite">
                  {note.length} / {NOTE_MAX}
                </p>
              </>
            ) : (
              <p id="entry-note" className={styles.readNote}>
                {entry.note || "No note"}
              </p>
            )}
          </section>

          {!pro && (
            <p className={styles.proFoot}>
              <ProBadge size="sm" /> Edit with Pro
            </p>
          )}
        </div>
      )}
    </ScoutSheet>
  )
}
