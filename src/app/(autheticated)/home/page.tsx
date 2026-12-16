"use client"

import FeedList from "@/features/feed/components/FeedList/FeedList"
import InstallBanner from "@/features/install/components/InstallBanner/InstallBanner"
import YourPagesCard from "@/features/home/components/YourPagesCard/YourPagesCard"
import OpenTrialsCard from "@/features/home/components/OpenTrialsCard/OpenTrialsCard"
import FinishProfileCard from "@/features/home/components/FinishProfileCard/FinishProfileCard"
import { useAuthStore } from "@/store/auth.store"

export default function HomePage() {
  // "Your pages" is the person's way to the clubs they run, so it is there for
  // any role, and only while they act as themselves: it decides the rest.
  const isPersonal = useAuthStore((s) => s.actorType === "user")
  // The next two cards are a PLAYER's: trials to apply to and a profile coaches
  // read. Acting as an organization, or as any other role, Home is the feed.
  const isPlayer = useAuthStore(
    (s) => s.actorType === "user" && s.user?.role === "player"
  )

  return (
    <div>
      {/* `top` is drawn above the posts in every feed state and is not part
          of the paged list, so the cards never touch infinite scroll. Each
          card renders nothing while it loads. Phones only, and never once
          installed: InstallBanner decides. */}
      <FeedList
        top={
          <>
            <InstallBanner />
            {isPersonal && <YourPagesCard />}
            {isPlayer && <OpenTrialsCard />}
            {isPlayer && <FinishProfileCard />}
          </>
        }
      />
    </div>
  )
}
