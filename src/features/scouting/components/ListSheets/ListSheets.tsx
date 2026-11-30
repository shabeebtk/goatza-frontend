"use client"

import { useState } from "react"
import { Icon } from "@iconify/react"

import ProBadge from "@/features/plans/components/ProBadge/ProBadge"
import Button from "@/shared/components/ui/Button/Button"
import { whenHistorySettled } from "@/shared/hooks/useBackToClose"
import { settleViewport } from "@/shared/utils/settleViewport"

import { LIST_NAME_MAX, type WatchlistSummary } from "../../types"
import ScoutSheet from "../ScoutSheet/ScoutSheet"
import styles from "./ListSheets.module.css"

/** One row of an actions sheet: an icon, a label, maybe a PRO tag. */
function ActionRow({
  icon,
  label,
  onClick,
  pro,
  danger,
  disabled,
}: {
  icon: string
  label: string
  onClick: () => void
  pro?: boolean
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className={`${styles.row} ${danger ? styles.danger : ""}`}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon icon={icon} width={20} height={20} aria-hidden="true" />
      <span className={styles.rowLabel}>{label}</span>
      {pro && <ProBadge size="sm" />}
    </button>
  )
}

/** Create a list, or rename one. The name is 1–40 characters. */
export function ListNameSheet({
  initial = "",
  title,
  saving,
  error,
  onSave,
  onClose,
}: {
  initial?: string
  title: string
  saving: boolean
  error?: string
  onSave: (name: string, close: () => void) => void
  onClose: () => void
}) {
  const [name, setName] = useState(initial)
  const trimmed = name.trim()
  const valid = trimmed.length >= 1 && trimmed.length <= LIST_NAME_MAX

  return (
    <ScoutSheet
      title={title}
      onClose={onClose}
      footer={(close) => (
        <Button
          variant="brand"
          fullWidth
          loading={saving}
          disabled={!valid}
          onClick={() => {
            void settleViewport()
            onSave(trimmed, close)
          }}
        >
          Save
        </Button>
      )}
    >
      {() => (
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault()
          }}
        >
          <label htmlFor="scout-list-name" className={styles.label}>
            List name
          </label>
          <input
            id="scout-list-name"
            className={styles.input}
            value={name}
            maxLength={LIST_NAME_MAX}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. U17 strikers"
            autoComplete="off"
            aria-describedby={error ? "scout-list-name-error" : undefined}
          />
          <p className={styles.counter}>
            {trimmed.length} / {LIST_NAME_MAX}
          </p>
          {error && (
            <p id="scout-list-name-error" className={styles.error} role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </ScoutSheet>
  )
}

/** The selected list's ⋯: rename, move, print, delete. Pro, PRO-tagged on Free. */
export function ListMenuSheet({
  list,
  pro,
  isFirst,
  isLast,
  onRename,
  onMove,
  onPrint,
  onDelete,
  onUpgrade,
  onClose,
}: {
  list: WatchlistSummary
  pro: boolean
  isFirst: boolean
  isLast: boolean
  onRename: () => void
  onMove: (direction: -1 | 1) => void
  onPrint: (navigateAway: (href: string) => void) => void
  onDelete: () => void
  onUpgrade: () => void
  onClose: () => void
}) {
  return (
    <ScoutSheet title={list.name} onClose={onClose}>
      {(close, navigateAway) => {
        // The next overlay opens once this one's history entry is gone.
        const run = (action: () => void) => () => {
          close()
          whenHistorySettled(action)
        }
        const gated = (action: () => void) => (pro ? run(action) : run(onUpgrade))
        return (
          <div className={styles.rows}>
            <ActionRow icon="mdi:pencil-outline" label="Rename" pro={!pro} onClick={gated(onRename)} />
            <ActionRow
              icon="mdi:arrow-left"
              label="Move earlier"
              pro={!pro}
              disabled={pro && isFirst}
              onClick={gated(() => onMove(-1))}
            />
            <ActionRow
              icon="mdi:arrow-right"
              label="Move later"
              pro={!pro}
              disabled={pro && isLast}
              onClick={gated(() => onMove(1))}
            />
            <ActionRow
              icon="mdi:printer-outline"
              label="Print list"
              pro={!pro}
              onClick={pro ? () => onPrint(navigateAway) : run(onUpgrade)}
            />
            {!list.is_default && (
              <ActionRow
                icon="mdi:delete-outline"
                label="Delete list"
                pro={!pro}
                danger
                onClick={gated(onDelete)}
              />
            )}
          </div>
        )
      }}
    </ScoutSheet>
  )
}

/** One entry's ⋯: edit, move (Pro), the profile, remove. */
export function EntryActionsSheet({
  name,
  pro,
  profileHref,
  onEdit,
  onMove,
  onRemove,
  onUpgrade,
  onClose,
}: {
  name: string
  pro: boolean
  profileHref: string
  onEdit: () => void
  onMove: () => void
  onRemove: () => void
  onUpgrade: () => void
  onClose: () => void
}) {
  return (
    <ScoutSheet title={name} onClose={onClose}>
      {(close, navigateAway) => {
        // The next overlay opens once this one's history entry is gone.
        const run = (action: () => void) => () => {
          close()
          whenHistorySettled(action)
        }
        return (
          <div className={styles.rows}>
            <ActionRow icon="mdi:pencil-outline" label={pro ? "Edit" : "Open"} onClick={run(onEdit)} />
            <ActionRow
              icon="mdi:folder-move-outline"
              label="Move to list"
              pro={!pro}
              onClick={run(pro ? onMove : onUpgrade)}
            />
            <ActionRow
              icon="mdi:account-outline"
              label="View profile"
              onClick={() => navigateAway(profileHref)}
            />
            <ActionRow icon="mdi:bookmark-remove-outline" label="Remove" danger onClick={run(onRemove)} />
          </div>
        )
      }}
    </ScoutSheet>
  )
}

/** Pick the list to move an entry to (Pro). */
export function MoveSheet({
  lists,
  currentListId,
  onPick,
  onClose,
}: {
  lists: WatchlistSummary[]
  currentListId: string
  onPick: (listId: string) => void
  onClose: () => void
}) {
  return (
    <ScoutSheet title="Move to list" onClose={onClose}>
      {(close) => (
        <div className={styles.rows}>
          {lists.map((list) => (
            <button
              key={list.id}
              type="button"
              className={styles.row}
              disabled={list.id === currentListId}
              onClick={() => {
                close()
                whenHistorySettled(() => onPick(list.id))
              }}
            >
              <Icon
                icon={list.id === currentListId ? "mdi:check" : "mdi:folder-outline"}
                width={20}
                height={20}
                aria-hidden="true"
              />
              <span className={styles.rowLabel}>{list.name}</span>
              <span className={styles.count}>{list.count}</span>
            </button>
          ))}
        </div>
      )}
    </ScoutSheet>
  )
}
