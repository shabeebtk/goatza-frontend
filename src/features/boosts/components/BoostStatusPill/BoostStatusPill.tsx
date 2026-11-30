import { Icon } from "@iconify/react"

import { STATUS_META } from "../../boosts"
import type { BoostStatus } from "../../types"
import styles from "./BoostStatusPill.module.css"

/** Active / Ended / Stopped / Cancelled: an icon AND the word, never colour alone. */
export default function BoostStatusPill({ status }: { status: BoostStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.ended
  return (
    <span className={`${styles.pill} ${styles[status] ?? ""}`}>
      <Icon icon={meta.icon} width={14} height={14} aria-hidden="true" />
      {meta.label}
    </span>
  )
}
