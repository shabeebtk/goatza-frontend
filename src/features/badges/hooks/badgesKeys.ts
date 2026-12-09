/**
 * Badge query keys, in a file of their own so training's hooks can invalidate
 * them without importing the badge hooks.
 *
 * `me` and `settings` are self-scoped (the API takes no id for the owner);
 * `user(username)` is somebody's profile read. Signing out clears the cache.
 */

export const badgesKeys = {
    all: ["badges"] as const,
    me: () => ["badges", "me"] as const,
    settings: () => ["badges", "settings"] as const,
    users: () => ["badges", "user"] as const,
    user: (username: string) => ["badges", "user", username] as const,
}
