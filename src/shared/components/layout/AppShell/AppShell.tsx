"use client"

import dynamic from "next/dynamic"
import { usePathname } from "next/navigation"
import NotificationsSocket from "@/core/ws/NotificationsSocket"
import MatchSyncRunner from "@/features/matchDiary/components/MatchSyncRunner/MatchSyncRunner"
import { useOrgMembershipEvents } from "@/features/orgMembers/hooks/useOrgMembershipEvents"
import LiveSessionPill from "@/features/training/components/LiveSessionPill/LiveSessionPill"
import TrainingSyncRunner from "@/features/training/components/TrainingSyncRunner/TrainingSyncRunner"
import AppNav from "@/shared/components/layout/AppNav/AppNav"
import { isFocusedRoute } from "@/shared/components/layout/focusedRoutes"
import UploadQueueBar from "@/shared/components/ui/UploadQueueBar/UploadQueueBar"
import UploadScreen from "@/shared/components/ui/UploadScreen/UploadScreen"
import { useFcmNotifications } from "@/shared/hooks/useFcmNotifications"
import { usePrefetchMediaCapabilities } from "@/shared/services/mediaCapabilities"
import styles from "./AppShell.module.css"

// A match or season share card, opened from a toast that outlives its page.
// Loaded on its own: nobody needs it until they share.
const MatchShareHost = dynamic(
  () => import("@/features/matchDiary/components/MatchShareSheet/MatchShareHost"),
  { ssr: false }
)

interface AppShellProps {
  children: React.ReactNode
}

export default function AppShell({ children }: AppShellProps) {
  // Shared with OrgShell — see the hook for why it lives outside this file.
  useFcmNotifications()
  // Whether the server can convert what this browser cannot — asked once,
  // before anyone picks a file.
  usePrefetchMediaCapabilities()
  // An org membership changing while the person is elsewhere in the app.
  useOrgMembershipEvents()
  // A page that takes the whole phone screen: AppNav hides its bars there, so
  // the room kept for them goes too (phone only; see focusedRoutes).
  const focused = isFocusedRoute(usePathname() ?? "")

  return (
    <div className={styles.shell}>
      {/* The one ws/notifications/ connection, and the background uploads it
          finishes. OrgShell mounts the same two; never both at once. */}
      <NotificationsSocket />
      <AppNav />
      <UploadQueueBar />
      <UploadScreen />
      {/* Training: sessions saved on this phone go up from here, and the
          session in progress stays one tap away. Person-only, so OrgShell
          mounts neither. */}
      <TrainingSyncRunner />
      {/* And matches logged with no signal. */}
      <MatchSyncRunner />
      <MatchShareHost />
      <LiveSessionPill />
      <main className={`${styles.content} ${focused ? styles.contentFocused : ""}`}>{children}</main>
    </div>
  )
}
