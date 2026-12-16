import styles from "./UnreadPill.module.css"

/**
 * An account's unread notifications, beside its name in a list of accounts:
 * the switcher, the mobile dock's account list, Home's "Your pages".
 *
 * Nothing at zero. The number is spoken as a sentence, because "9+" after a
 * club's name says nothing to a screen reader.
 */
export default function UnreadPill({ count }: { count: number | undefined }) {
  if (!count || count < 1) return null
  return (
    <span className={styles.pill}>
      <span aria-hidden="true">{count > 9 ? "9+" : count}</span>
      <span className={styles.srOnly}>
        {count === 1 ? "1 unread notification" : `${count} unread notifications`}
      </span>
    </span>
  )
}
