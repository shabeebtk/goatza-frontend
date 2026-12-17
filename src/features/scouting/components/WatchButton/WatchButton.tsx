"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Icon } from "@iconify/react"

import { isPlanError } from "@/features/plans/planErrors"
import Button from "@/shared/components/ui/Button/Button"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { OverlayPresence } from "@/shared/components/ui/Overlay"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { whenHistorySettled } from "@/shared/hooks/useBackToClose"
import { useAuthStore } from "@/store/auth.store"

import {
  useAddWatchlistEntry,
  usePlayerLists,
  useRemoveWatchlistEntry,
  useScoutingOverview,
} from "../../hooks/useScouting"
import { scoutingErrorSentence, workspaceHref } from "../../scouting"
import { getWatchlistEntriesApi } from "../../services/scouting.api"
import type { PlayerOnList } from "../../types"
import ScoutSheet from "../ScoutSheet/ScoutSheet"
import styles from "./WatchButton.module.css"

type Ask =
  | { kind: "one"; item: PlayerOnList }
  | { kind: "all" }
  | null

/**
 * "Watch" on a player's profile, for a coach or scout acting as themselves
 * (the profile decides that, through `canShowWatch`). "Watching", with a filled
 * icon, once the player is on any of their lists.
 *
 * Free: a tap adds them to the default list (a full watchlist opens the upgrade
 * sheet by itself); on "Watching" a tap offers "Remove from watchlist", which
 * asks first. Pro: a tap opens the lists with a check each; checking adds,
 * unchecking removes — asking first when the entry carries a note or a rating.
 */
export default function WatchButton({
  username,
  playerName,
  className,
}: {
  username: string
  playerName: string
  className?: string
}) {
  const router = useRouter()
  const toast = useToast()
  const role = useAuthStore((s) => s.user?.role)

  const onLists = usePlayerLists(username)
  const overview = useScoutingOverview()
  const add = useAddWatchlistEntry()
  const remove = useRemoveWatchlistEntry()

  const [sheet, setSheet] = useState<"lists" | "remove" | null>(null)
  const [ask, setAsk] = useState<Ask>(null)
  const [pendingList, setPendingList] = useState<string | null>(null)

  const items = onLists.data ?? []
  const watching = items.length > 0
  const pro = !!overview.data?.pro
  const ready = onLists.isSuccess && !overview.isLoading

  const refused = (err: unknown, title: string) => {
    if (isPlanError(err)) return
    toast.show({ title, message: scoutingErrorSentence(err), variant: "error" })
  }

  const addTo = (listId?: string) => {
    setPendingList(listId ?? "default")
    add.mutate(
      { username, ...(listId ? { list_id: listId } : {}) },
      {
        onSuccess: ({ entry }) => {
          const listName =
            overview.data?.lists.find((list) => list.id === entry.list_id)?.name ?? "My watchlist"
          toast.show({
            title: `Added to ${listName}`,
            variant: "success",
            action: {
              label: "Open",
              onClick: () => router.push(`${workspaceHref(role)}?list=${entry.list_id}`),
            },
          })
        },
        onError: (err) => refused(err, "Couldn't add this player"),
        onSettled: () => setPendingList(null),
      }
    )
  }

  const removeItems = async (targets: PlayerOnList[]) => {
    setPendingList(targets.length === 1 ? targets[0].list_id : "all")
    try {
      for (const item of targets) {
        await remove.mutateAsync({ entryId: item.entry_id, listId: item.list_id })
      }
      toast.show({
        title: targets.length === 1 ? `Removed from ${targets[0].list_name}` : "Removed from your watchlist",
        variant: "success",
      })
    } catch (err) {
      refused(err, "Couldn't remove this player")
    } finally {
      setPendingList(null)
    }
  }

  /** Unchecking a list: ask first when that entry carries a note or a rating. */
  const uncheck = async (item: PlayerOnList) => {
    setPendingList(item.list_id)
    let keepsSomething = true
    try {
      const page = await getWatchlistEntriesApi(item.list_id, { q: username })
      const entry = page.results.find((row) => row.id === item.entry_id)
      keepsSomething = !entry || Boolean(entry.note.trim() || entry.rating)
    } catch {
      // Unknown: ask, rather than lose a note without a word.
    }
    setPendingList(null)
    if (keepsSomething) setAsk({ kind: "one", item })
    else void removeItems([item])
  }

  const tap = () => {
    if (!ready) return
    if (pro) setSheet("lists")
    else if (watching) setSheet("remove")
    else addTo()
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        fullWidth
        className={`${className ?? ""} ${watching ? styles.watching : ""}`}
        onClick={tap}
        disabled={!ready}
        loading={add.isPending && pendingList === "default"}
        aria-label={watching ? `Watching ${playerName}` : `Watch ${playerName}`}
        leftIcon={
          <Icon icon={watching ? "mdi:bookmark" : "mdi:bookmark-outline"} width={15} height={15} />
        }
      >
        {watching ? "Watching" : "Watch"}
      </Button>

      <OverlayPresence>
        {sheet === "lists" && (
          <ScoutSheet title={`Watch ${playerName}`} onClose={() => setSheet(null)}>
            {() => (
              <div className={styles.rows} role="group" aria-label="Your lists">
                {(overview.data?.lists ?? [])
                  .slice()
                  .sort((a, b) => a.order - b.order)
                  .map((list) => {
                    const item = items.find((row) => row.list_id === list.id)
                    const checked = !!item
                    const busy = pendingList === list.id
                    return (
                      <button
                        key={list.id}
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        className={styles.row}
                        disabled={busy || pendingList === "all"}
                        onClick={() => (item ? void uncheck(item) : addTo(list.id))}
                      >
                        <span className={`${styles.box} ${checked ? styles.boxOn : ""}`} aria-hidden="true">
                          {checked && <Icon icon="mdi:check" width={16} height={16} />}
                        </span>
                        <span className={styles.rowLabel}>{list.name}</span>
                        {busy && (
                          <Icon icon="mdi:loading" width={18} height={18} className={styles.spin} aria-hidden="true" />
                        )}
                      </button>
                    )
                  })}
              </div>
            )}
          </ScoutSheet>
        )}
      </OverlayPresence>

      <OverlayPresence>
        {sheet === "remove" && (
          <ScoutSheet title={playerName} onClose={() => setSheet(null)}>
            {(close) => (
              <div className={styles.rows}>
                <button
                  type="button"
                  className={`${styles.row} ${styles.danger}`}
                  onClick={() => {
                    close()
                    whenHistorySettled(() => setAsk({ kind: "all" }))
                  }}
                >
                  <Icon icon="mdi:bookmark-remove-outline" width={20} height={20} aria-hidden="true" />
                  <span className={styles.rowLabel}>Remove from watchlist</span>
                </button>
              </div>
            )}
          </ScoutSheet>
        )}
      </OverlayPresence>

      <ConfirmDialog
        open={ask !== null}
        title={`Remove ${playerName}?`}
        message={
          ask?.kind === "one"
            ? `They come off ${ask.item.list_name}, with your note, rating and tags.`
            : "They come off your watchlist, with your note, rating and tags."
        }
        confirmLabel="Remove"
        cancelLabel="Cancel"
        tone="danger"
        onConfirm={() => {
          const targets = ask?.kind === "one" ? [ask.item] : items
          setAsk(null)
          void removeItems(targets)
        }}
        onCancel={() => setAsk(null)}
      />
    </>
  )
}
