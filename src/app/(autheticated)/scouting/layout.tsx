// No role redirect here any more: every page under /scouting (the workspace,
// compare, the report) is wrapped in ScoutsOnly, which lets a coach or a scout
// acting as themselves through and shows everyone else a calm "for coaches and
// scouts" state instead of bouncing them to /home. Coaches reach compare and the
// report under /scouting too, so a scout-only gate here would turn them away.
export default function ScoutingLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
