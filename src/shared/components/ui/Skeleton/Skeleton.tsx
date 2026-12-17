import type { CSSProperties } from "react"
import styles from "./Skeleton.module.css"

/**
 * A grey placeholder in the shape of what is loading, with one soft sweep of
 * light across it.
 *
 * Until this, every feature carried its own `@keyframes shimmer` and its own
 * copy of the gradient (twenty-odd of them), animating `background-position`,
 * which repaints every frame. This one sweeps a pseudo-element with
 * `transform`, on the compositor, and stands still under
 * prefers-reduced-motion.
 *
 * Purely decorative: hidden from screen readers. The container that is
 * loading says so (`aria-busy`), not each bar.
 */
export interface SkeletonProps {
  /** A number is px; a string is used as it is ("60%", "8rem"). */
  width?: number | string
  height?: number | string
  /** A circle (an avatar): width and height should match. */
  circle?: boolean
  /** Corner radius; ignored for a circle. Defaults to the small radius. */
  radius?: string
  /** "brand" for a placeholder of something in the brand colour (your own chat bubble). */
  tone?: "neutral" | "brand"
  className?: string
  style?: CSSProperties
}

const size = (value: number | string | undefined) =>
  typeof value === "number" ? `${value}px` : value

export default function Skeleton({
  width,
  height,
  circle = false,
  radius,
  tone = "neutral",
  className,
  style,
}: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      className={[styles.skeleton, tone === "brand" && styles.brand, className]
        .filter(Boolean)
        .join(" ")}
      style={{
        width: size(width),
        height: size(height),
        borderRadius: circle ? "50%" : radius,
        ...style,
      }}
    />
  )
}
