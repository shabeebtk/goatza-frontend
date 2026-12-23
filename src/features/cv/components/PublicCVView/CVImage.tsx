"use client"

/**
 * A decorative picture on the CV (the cover, a club's logo) that falls back to
 * what the sheet shows when there is none: a failed one must look exactly like
 * a missing one (useImageFailed). The rest of the CV is server-rendered; this
 * is the one client island its pictures need, because noticing a failure takes
 * an event handler and a ref.
 *
 * Always `alt=""`: both uses are decorative (the name is written beside them).
 */

import type { ReactNode } from "react"

import { useImageFailed } from "@/shared/hooks/useImageFailed"

export default function CVImage({
  src,
  className,
  fallback = null,
  loading,
}: {
  src?: string | null
  className?: string
  /** What the sheet shows with no picture: nothing, or the initials. */
  fallback?: ReactNode
  loading?: "lazy" | "eager"
}) {
  const { failed, imgProps } = useImageFailed(src)
  if (!src || failed) return <>{fallback}</>
  return (
    // Plain <img>: on the media domain and already sized; next/image would add
    // a hop for nothing.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className={className}
      loading={loading}
      decoding="async"
      {...imgProps}
    />
  )
}
