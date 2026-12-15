"use client"

import { useCallback } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { useAuthStore } from "@/store/auth.store"

/**
 * Acting as another account: the ONE way to do it from the interface.
 *
 * The order matters. The store moves first, so every request made from here on
 * carries the new actor's headers; then the cache goes, because most keys do
 * not name the actor and would serve the old account's rows to the new one;
 * then the route, which is what ActorRouteSync reads to confirm the actor.
 *
 * AppNav, OrgNav (the dropdown and the mobile dock), Home's "Your pages" card
 * and the notifications banner all use this. `href` is for a caller that is
 * taking the person somewhere in particular; it must be a page of the account
 * being switched to, or ActorRouteSync switches straight back.
 */
export function useSwitchAccount() {
  const router = useRouter()
  const queryClient = useQueryClient()

  const toUser = useCallback(
    (href: string = "/home") => {
      useAuthStore.getState().switchToUser()
      queryClient.clear()
      router.push(href)
    },
    [queryClient, router]
  )

  const toOrganization = useCallback(
    (
      organizationId: string,
      href: string = `/organization/admin/${organizationId}/dashboard`
    ) => {
      useAuthStore.getState().switchToOrganization(organizationId)
      queryClient.clear()
      router.push(href)
    },
    [queryClient, router]
  )

  return { toUser, toOrganization }
}
