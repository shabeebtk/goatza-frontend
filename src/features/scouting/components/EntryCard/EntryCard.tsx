"use client"

import { useRef } from "react"
import { Icon } from "@iconify/react"

import Avatar from "@/shared/components/ui/Avatar/Avatar"

import { firstLine, initialsOf, playerMeta, stageLabel } from "../../scouting"
import type { ScoutStage, WatchlistEntry } from "../../types"
import StarRating from "../StarRating/StarRating"
import styles from "./EntryCard.module.css"

/** How long a press must be held to turn select mode on. */
export const LONG_PRESS_MS = 500

/**
 * One player on a list. A tap opens the entry; the ⋯ opens its actions. In
 * select mode the card is a checkbox instead (compare up to three). A long
 * press turns select mode on, with this card picked; a press that moves (a
 * scroll) is not a long press.
 */
export default function EntryCard({
  entry,
  stages,
  selectMode,
  selected,
  onOpen,
  onMore,
  onToggle,
  onLongPress,
}: {
  entry: WatchlistEntry
  stages?: { key: ScoutStage; label: string }[]
  selectMode: boolean
  selected: boolean
  onOpen: () => void
  onMore: () => void
  onToggle: () => void
  onLongPress?: () => void
}) {
  const timer = useRef<number | null>(null)
  const fired = useRef(false)
  const start = useRef<{ x: number; y: number } | null>(null)

  const cancel = () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
  }

  const pointerDown = (event: React.PointerEvent) => {
    fired.current = false
    if (!onLongPress || selectMode) return
    start.current = { x: event.clientX, y: event.clientY }
    timer.current = window.setTimeout(() => {
      fired.current = true
      timer.current = null
      onLongPress()
    }, LONG_PRESS_MS)
  }

  const pointerMove = (event: React.PointerEvent) => {
    const from = start.current
    if (!from || timer.current === null) return
    if (Math.abs(event.clientX - from.x) > 8 || Math.abs(event.clientY - from.y) > 8) cancel()
  }

  const click = () => {
    // The click that ends a long press is not a tap.
    if (fired.current) {
      fired.current = false
      return
    }
    if (selectMode) onToggle()
    else onOpen()
  }

  const { player } = entry
  const meta = playerMeta(player)
  const note = firstLine(entry.note)
  const tags = entry.tags.slice(0, 3)

  return (
    <li className={`${styles.card} ${selected ? styles.selected : ""}`}>
      <button
        type="button"
        className={styles.main}
        onClick={click}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onPointerCancel={cancel}
        onContextMenu={(event) => {
          if (onLongPress) event.preventDefault()
        }}
        aria-pressed={selectMode ? selected : undefined}
        aria-label={selectMode ? `Select ${player.name} to compare` : `Open ${player.name}`}
      >
        {selectMode && (
          <span className={`${styles.check} ${selected ? styles.checkOn : ""}`} aria-hidden="true">
            {selected && <Icon icon="mdi:check" width={16} height={16} />}
          </span>
        )}
        <Avatar
          src={player.profile_photo || undefined}
          alt=""
          initials={initialsOf(player.name)}
          size="md"
          pro={player.is_pro}
        />
        <span className={styles.text}>
          <span className={styles.nameRow}>
            <span className={styles.name}>{player.name}</span>
            <span className={styles.stage} data-stage={entry.stage}>
              {stageLabel(entry.stage, stages)}
            </span>
          </span>
          {meta && <span className={styles.meta}>{meta}</span>}
          <span className={styles.facts}>
            {entry.rating ? <StarRating value={entry.rating} size="sm" /> : null}
            {tags.map((tag) => (
              <span key={tag} className={styles.tag}>
                {tag}
              </span>
            ))}
          </span>
          {note && <span className={styles.note}>{note}</span>}
        </span>
      </button>
      {!selectMode && (
        <button
          type="button"
          className={styles.more}
          onClick={onMore}
          aria-label={`More for ${player.name}`}
        >
          <Icon icon="mdi:dots-horizontal" width={22} height={22} aria-hidden="true" />
        </button>
      )}
    </li>
  )
}
