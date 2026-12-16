"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuthStore } from "@/store/auth.store"

export default function LandingGate({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, isReconnecting } = useAuthStore()
  const router = useRouter()

  useEffect(() => {
    if (!isLoading && isAuthenticated) router.replace("/home")
  }, [isAuthenticated, isLoading, router])

  // A brief blank beats a landing flash, but waiting out a rate limit can take
  // a minute and most visitors here have no session to wait for.
  if (isLoading && !isReconnecting) return null
  if (isAuthenticated) return null    // redirecting
  return <>{children}</>
}
