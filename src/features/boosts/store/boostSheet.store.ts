import { create } from "zustand"

import type { BoostSheetRequest } from "../types"

/**
 * The Boost sheet is opened from anywhere (an organiser's trial, a post's ⋯
 * menu that closes as it opens it, the page hub, your own profile) and drawn
 * once, by BoostSheetGate in each signed-in shell, so the opener can unmount
 * without taking the sheet with it.
 */
type BoostSheetState = {
  request: BoostSheetRequest | null
  open: (request: BoostSheetRequest) => void
  close: () => void
}

export const useBoostSheetStore = create<BoostSheetState>((set) => ({
  request: null,
  open: (request) => set({ request }),
  close: () => set({ request: null }),
}))

export const openBoostSheet = (request: BoostSheetRequest) =>
  useBoostSheetStore.getState().open(request)
