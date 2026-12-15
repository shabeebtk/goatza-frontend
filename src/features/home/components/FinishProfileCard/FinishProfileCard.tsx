"use client"

import { useCallback, useSyncExternalStore } from "react"
import Link from "next/link"
import { Icon } from "@iconify/react"
import { useAuthStore } from "@/store/auth.store"
import { useMyProfile } from "@/features/profile/hooks/useProfileQueries"
import { useUserCareer } from "@/features/career/hooks/useCareerQueries"
import { useHighlights } from "@/features/highlights/hooks/useHighlights"
import { useTrainingHome } from "@/features/training/hooks/useTraining"
import { useMatchSummary } from "@/features/matchDiary/hooks/useMatchDiary"
import {
  profileChecklist,
  readFinishProfileHidden,
  subscribeFinishProfileHidden,
  writeFinishProfileHidden,
} from "../../profileChecklist"
import styles from "./FinishProfileCard.module.css"

/**
 * "Finish your profile" on Home, players only (the page decides). Six things,
 * each read from a query its own screen already makes (the same keys, so the
 * cache is shared both ways); a step done elsewhere shows here as soon as
 * that screen's own invalidation runs.
 *
 * Renders NOTHING while anything is loading, on any error, when all six are
 * done, and once "Hide" was tapped. A wrong "you haven't…" is worse than no
 * card: a failed read is unknown, never "not done".
 *
 * "Hide" is per user id in localStorage (another account on the phone sees its
 * own card), read through useSyncExternalStore: the server render and the
 * first paint say hidden, the browser answers after, with no effect setting
 * state.
 */
export default function FinishProfileCard() {
  const userId = useAuthStore((s) => s.user?.id ?? null)
  const username = useAuthStore((s) => s.user?.username ?? null)

  const getSnapshot = useCallback(
    () => (userId ? readFinishProfileHidden(userId) : true),
    [userId],
  )
  // Hidden on the server: nothing renders until the browser has answered.
  const hidden = useSyncExternalStore(subscribeFinishProfileHidden, getSnapshot, () => true)

  if (!userId || !username || hidden) return null

  // The queries live in the child, so a hidden card costs no requests.
  return (
    <Checklist
      userId={userId}
      username={username}
      onHide={() => writeFinishProfileHidden(userId)}
    />
  )
}

function Checklist({
  userId,
  username,
  onHide,
}: {
  userId: string
  username: string
  onHide: () => void
}) {
  const profile = useMyProfile()
  const career = useUserCareer(userId)
  const highlights = useHighlights(username)
  const training = useTrainingHome()
  const matches = useMatchSummary()

  const queries = [profile, career, highlights, training, matches]
  if (queries.some((q) => q.isLoading || q.isError || !q.data)) return null

  const items = profileChecklist({
    username,
    profilePhoto: profile.data?.profile_photo,
    headline: profile.data?.headline,
    about: profile.data?.about,
    careerCount: career.data?.count ?? 0,
    highlightCount: highlights.data?.count ?? 0,
    hasTraining: (training.data?.recent.length ?? 0) > 0,
    matchCount: matches.data?.total_matches ?? 0,
  })
  const done = items.filter((item) => item.done).length
  if (done === items.length) return null

  return (
    <section className={styles.card} aria-labelledby="home-finish-profile">
      <header className={styles.head}>
        <div className={styles.headText}>
          <h2 id="home-finish-profile" className={styles.title}>
            Finish your profile
          </h2>
          <p className={styles.count}>
            {done} of {items.length} done
          </p>
        </div>
        <button type="button" className={styles.hide} onClick={onHide}>
          Hide
        </button>
      </header>

      <div
        className={styles.track}
        role="progressbar"
        aria-label="Profile progress"
        aria-valuemin={0}
        aria-valuemax={items.length}
        aria-valuenow={done}
      >
        <span className={styles.fill} style={{ width: `${(done / items.length) * 100}%` }} />
      </div>

      {/* Only what is left: the done ones are the bar. */}
      <ul className={styles.list}>
        {items
          .filter((item) => !item.done)
          .map((item) => (
            <li key={item.key}>
              <Link href={item.href} className={styles.row}>
                <span className={styles.dot} aria-hidden="true" />
                <span className={styles.label}>{item.label}</span>
                <Icon
                  icon="mdi:chevron-right"
                  width={18}
                  height={18}
                  className={styles.chevron}
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
      </ul>
    </section>
  )
}
