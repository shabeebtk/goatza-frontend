import dayjs from "dayjs"

/** "12 Nov" (with the year when it isn't this year). "" for nothing. */
export function formatSeenDay(iso: string | null | undefined): string {
  if (!iso) return ""
  const date = dayjs(iso)
  if (!date.isValid()) return ""
  return date.year() === dayjs().year() ? date.format("D MMM") : date.format("D MMM YYYY")
}

/** "12 Nov, 4:30 pm". "" for nothing. */
export function formatSeenDateTime(iso: string | null | undefined): string {
  if (!iso) return ""
  const date = dayjs(iso)
  if (!date.isValid()) return ""
  return `${formatSeenDay(iso)}, ${date.format("h:mm a")}`
}
