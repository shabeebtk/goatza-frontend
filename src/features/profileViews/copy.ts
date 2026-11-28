/**
 * The private-browsing sentence, in the person's own kind where we know it:
 * a coach reads "A coach from Kerala". Kerala is only the example place.
 */
const SUBJECT_BY_ROLE: Record<string, string> = {
  player: "A player",
  coach: "A coach",
  scout: "A scout",
}

export function privateBrowsingDescription(role?: string | null): string {
  const subject = (role && SUBJECT_BY_ROLE[role]) || "A player"
  return `People you view see '${subject} from Kerala' instead of your name`
}
