// No role redirect here any more: the page is wrapped in ScoutsOnly (see
// /scouting/layout.tsx), which shows anyone but a coach or scout acting as
// themselves a calm "for coaches and scouts" state instead of a redirect.
export default function CoachingLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
