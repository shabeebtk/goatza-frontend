"use client"

import { Icon } from "@iconify/react"

import styles from "./StarRating.module.css"

const STARS = [1, 2, 3, 4, 5]

/**
 * Five stars. Interactive when `onChange` is given: tapping a star sets it,
 * tapping the star already set clears the rating. Read-only otherwise, named
 * "3 of 5" (or "Not rated") for a screen reader.
 */
export default function StarRating({
  value,
  onChange,
  size = "md",
}: {
  value: number | null
  onChange?: (next: number | null) => void
  size?: "sm" | "md"
}) {
  const px = size === "sm" ? 14 : 28

  if (!onChange) {
    return (
      <span
        className={`${styles.stars} ${styles[size]}`}
        role="img"
        aria-label={value ? `Rated ${value} of 5` : "Not rated"}
      >
        {STARS.map((star) => (
          <Icon
            key={star}
            icon={value && star <= value ? "mdi:star" : "mdi:star-outline"}
            width={px}
            height={px}
            className={value && star <= value ? styles.on : styles.off}
            aria-hidden="true"
          />
        ))}
      </span>
    )
  }

  return (
    <div className={styles.picker} role="group" aria-label="Rating">
      {STARS.map((star) => {
        const on = !!value && star <= value
        return (
          <button
            key={star}
            type="button"
            className={styles.starButton}
            aria-pressed={value === star}
            aria-label={value === star ? `${star} of 5, tap to clear` : `${star} of 5`}
            onClick={() => onChange(value === star ? null : star)}
          >
            <Icon
              icon={on ? "mdi:star" : "mdi:star-outline"}
              width={px}
              height={px}
              className={on ? styles.on : styles.off}
              aria-hidden="true"
            />
          </button>
        )
      })}
    </div>
  )
}
