/**
 * Whether opening this profile is recorded as a view: the authenticated
 * profile has loaded, it is not your own (as yourself), it is not the
 * logged-out public view, and you have not blocked it. A profile that
 * blocked you never loads at all, so it never gets here.
 */
export type RecordableProfile = {
  is_blocked_by_me?: boolean | null
  relationship?: { is_me?: boolean; is_blocked_by_me?: boolean | null } | null
}

export function canRecordProfileView(
  profile: RecordableProfile | null | undefined,
  { isPublicView, isOwn }: { isPublicView: boolean; isOwn: boolean }
): boolean {
  if (isPublicView || !profile) return false
  if (isOwn || profile.relationship?.is_me) return false
  const blockedByMe = profile.is_blocked_by_me ?? profile.relationship?.is_blocked_by_me
  return !blockedByMe
}
