/**
 * The words under a share card that is still being made, and when they change.
 *
 * Pure and React-free so the cycle can be tested without timers: the component
 * only counts steps; `cardLoaderCaptionAt` decides what each step says.
 *
 * The captions run forward once and then HOLD on the last one. Going round
 * again would put "Making your card…" back on screen after "Almost ready…",
 * which reads as if it started over.
 */

export const CARD_LOADER_CAPTIONS = [
  "Making your card…",
  "Adding your stats…",
  "Almost ready…",
] as const

/** How long each caption stays before the next one. */
export const CARD_LOADER_CAPTION_MS = 1200

/** The caption for a step (0, 1, 2, …): past the end it stays on the last. */
export function cardLoaderCaptionAt(step: number): string {
  const last = CARD_LOADER_CAPTIONS.length - 1
  const index = Math.min(Math.max(0, Math.floor(step)), last)
  return CARD_LOADER_CAPTIONS[index]
}

/** The step for a time since the loader appeared. */
export function cardLoaderStepAt(elapsedMs: number): number {
  return Math.max(0, Math.floor(elapsedMs / CARD_LOADER_CAPTION_MS))
}

/** Whether there is a later caption to move on to from this step. */
export function hasNextCaption(step: number): boolean {
  return step < CARD_LOADER_CAPTIONS.length - 1
}
