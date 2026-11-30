"use client"

import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { Icon } from "@iconify/react"

import Button from "@/shared/components/ui/Button/Button"
import { useAuthStore } from "@/store/auth.store"

import { isScoutRole } from "../../scouting"
import styles from "./ScoutsOnly.module.css"

export const NOT_A_SCOUT_SENTENCE = "Scouting tools are for coaches and scouts."

/**
 * The scouting workspace belongs to a coach or scout acting as themselves. The
 * server refuses everyone else; this keeps them off a page that could only show
 * 403s, with a calm sentence instead of a redirect.
 *
 * Waits for the session before deciding, like PlayersOnly: a role that has not
 * loaded yet is not a player, and showing "for coaches and scouts" to a scout
 * on a cold start would be wrong. The wait looks like the page.
 */
export default function ScoutsOnly({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  const router = useRouter()
  const queryClient = useQueryClient()

  const isLoading = useAuthStore((s) => s.isLoading)
  const role = useAuthStore((s) => s.user?.role)
  const actorType = useAuthStore((s) => s.actorType)
  const switchToUser = useAuthStore((s) => s.switchToUser)

  const settled = !isLoading && Boolean(role)
  const isOrgActor = actorType === "organization"
  const allowed = isScoutRole(role) && actorType === "user"

  if (allowed) return <>{children}</>

  if (!settled) {
    return (
      <div className={styles.waiting} aria-busy="true" aria-label={`Loading ${title}`}>
        <span className={styles.titleSkeleton} aria-hidden="true" />
        <span className={styles.skeleton} aria-hidden="true" />
        <span className={styles.skeleton} data-tall="" aria-hidden="true" />
        <span className={styles.skeleton} aria-hidden="true" />
      </div>
    )
  }

  const switchAccount = () => {
    switchToUser()
    queryClient.clear()
  }

  return (
    <div className={styles.calm} role="status">
      <Icon icon="mdi:binoculars" width={36} height={36} aria-hidden="true" />
      <h1 className={styles.calmTitle}>{title}</h1>
      <p>{NOT_A_SCOUT_SENTENCE}</p>
      <div className={styles.calmActions}>
        {isOrgActor && (
          <Button variant="brand" size="sm" onClick={switchAccount}>
            Switch to your account
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => router.push("/home")}>
          Home
        </Button>
      </div>
    </div>
  )
}
