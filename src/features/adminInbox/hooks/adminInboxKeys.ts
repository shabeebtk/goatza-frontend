/**
 * Inbox query keys. `list(status)` sits under `lists()`, so a write that
 * invalidates `lists()` reads every filter again (an item moves between
 * Unused and Used, and All holds both). Signing out clears the cache.
 */

import type { InboxStatus } from "../types"

export const adminInboxKeys = {
    all: ["adminInbox"] as const,
    lists: () => ["adminInbox", "list"] as const,
    list: (status: InboxStatus) => ["adminInbox", "list", status] as const,
}
