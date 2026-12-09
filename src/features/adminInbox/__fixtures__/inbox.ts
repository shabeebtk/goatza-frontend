/**
 * Inbox payloads exactly as the backend's `item_view` writes them
 * (apps/admin_mcp/services/inbox_service.py).
 */

import type { InboxItem } from "../types"

type Raw = Record<string, unknown>

export const photoView = (overrides: Raw = {}): Raw => ({
    id: "0195f0a2-7b1c-7d4e-9a10-3c2b1a000001",
    short_id: "0195f0a2",
    kind: "image",
    url: "https://media.example.com/admin/inbox/b1/one.webp",
    thumbnail_url: "https://media.example.com/admin/inbox/b1/one-thumb.webp",
    width: 2048,
    height: 1365,
    duration: null,
    size_bytes: 812345,
    content_type: "image/webp",
    original_name: "ground.jpg",
    note: "",
    created_at: "2026-12-09T08:00:00+00:00",
    used_at: null,
    used_for: null,
    ...overrides,
})

export const videoView = (overrides: Raw = {}): Raw => ({
    id: "0195f0a2-7b1c-7d4e-9a10-3c2b1a000002",
    short_id: "0195f0b7",
    kind: "video",
    url: "https://media.example.com/admin/inbox/b1/two.mp4",
    thumbnail_url: "https://media.example.com/admin/inbox/b1/two-poster.jpg",
    width: 1280,
    height: 720,
    duration: 42,
    size_bytes: 9123456,
    content_type: "video/mp4",
    original_name: "drill.mov",
    note: "Rondo drill",
    created_at: "2026-12-09T06:00:00+00:00",
    used_at: null,
    used_for: null,
    ...overrides,
})

export const usedView = (overrides: Raw = {}): Raw => ({
    id: "0195f0a2-7b1c-7d4e-9a10-3c2b1a000003",
    short_id: "0195f0c9",
    kind: "image",
    url: "https://media.example.com/admin/inbox/b1/three.webp",
    thumbnail_url: "https://media.example.com/admin/inbox/b1/three-thumb.webp",
    width: 1600,
    height: 900,
    duration: null,
    size_bytes: 512000,
    content_type: "image/webp",
    original_name: "poster.png",
    note: "Kochi poster",
    created_at: "2026-12-08T09:00:00+00:00",
    used_at: "2026-12-09T07:00:00+00:00",
    used_for: {
        type: "recruitment",
        id: "0195f0d1-0000-7000-8000-000000000009",
        label: "U17 trials · Kochi",
        url: "https://goatza.com/r/0195f0d1-0000-7000-8000-000000000009",
    },
    ...overrides,
})

export const asItem = (raw: Raw): InboxItem => raw as unknown as InboxItem
