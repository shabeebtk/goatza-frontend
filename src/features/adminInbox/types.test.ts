/**
 * The inbox contract. What this pins: every payload the backend writes parses
 * (a photo, a video, a used item, the list, the PATCH answer in both shapes);
 * fields the server adds later are dropped, never a parse error; display-only
 * fields that come back odd fall back instead of throwing; and the two rules
 * read from an item (video? used?).
 */

import { describe, expect, it } from "vitest"

import { photoView, usedView, videoView } from "./__fixtures__/inbox"
import {
    inboxItemSchema,
    inboxListSchema,
    inboxNoteAnswerSchema,
    isUsedItem,
    isVideoItem,
    NOTE_MAX_LENGTH,
} from "./types"

describe("inbox types", () => {
    it("parses a photo, a video and a used item as the server writes them", () => {
        const photo = inboxItemSchema.parse(photoView())
        expect(photo).toMatchObject({ kind: "image", short_id: "0195f0a2", duration: null, used_for: null, note: "" })

        const video = inboxItemSchema.parse(videoView())
        expect(video).toMatchObject({ kind: "video", duration: 42, width: 1280, height: 720 })

        const used = inboxItemSchema.parse(usedView())
        expect(used.used_for).toEqual({
            type: "recruitment",
            id: "0195f0d1-0000-7000-8000-000000000009",
            label: "U17 trials · Kochi",
            url: "https://goatza.com/r/0195f0d1-0000-7000-8000-000000000009",
        })
    })

    it("parses the list", () => {
        const list = inboxListSchema.parse({ items: [photoView(), videoView(), usedView()] })
        expect(list.items.map((item) => item.short_id)).toEqual(["0195f0a2", "0195f0b7", "0195f0c9"])
    })

    it("ignores fields it doesn't know, at every level", () => {
        const item = inboxItemSchema.parse(
            usedView({
                sha256: "abc",
                used_for: { type: "exercise", id: 7, label: "Rondo", url: null, owner: "x" },
            })
        )
        expect(item).not.toHaveProperty("sha256")
        expect(item.used_for).toEqual({ type: "exercise", id: "7", label: "Rondo", url: null })
        expect(inboxListSchema.parse({ items: [], next_cursor: "x" })).toEqual({ items: [] })
    })

    it("falls back on odd display fields instead of throwing", () => {
        const item = inboxItemSchema.parse(
            photoView({ width: "wide", duration: "long", note: null, original_name: null, thumbnail_url: undefined })
        )
        expect(item).toMatchObject({ width: null, duration: null, note: "", original_name: "", thumbnail_url: null })
        expect(inboxItemSchema.parse(photoView({ kind: "audio" })).kind).toBe("audio")
    })

    it("reads the PATCH answer wrapped in {item} or bare", () => {
        expect(inboxNoteAnswerSchema.parse({ item: videoView({ note: "Saved" }) }).note).toBe("Saved")
        expect(inboxNoteAnswerSchema.parse(videoView({ note: "Bare" })).note).toBe("Bare")
    })

    it("knows a video and a used item", () => {
        expect(isVideoItem(inboxItemSchema.parse(videoView()))).toBe(true)
        expect(isVideoItem(inboxItemSchema.parse(photoView()))).toBe(false)
        expect(isUsedItem(inboxItemSchema.parse(usedView()))).toBe(true)
        expect(isUsedItem(inboxItemSchema.parse(photoView()))).toBe(false)
        expect(NOTE_MAX_LENGTH).toBe(200)
    })
})
