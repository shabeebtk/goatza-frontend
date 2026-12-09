/**
 * Inbox API. What this pins: every call goes out as the PERSON
 * (`actor: { type: "user" }`) whatever the account switcher says; the status
 * filter travels in the query; writes carry the 30 s timeout (the client has
 * none of its own); paths have no trailing slash; answers are read from
 * `res.data.data`; and a 404 is what `isInboxNotFound` recognises.
 */

import { AxiosError, AxiosHeaders } from "axios"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { photoView, videoView } from "../__fixtures__/inbox"
import {
    deleteInboxItemApi,
    fetchInboxApi,
    INBOX_WRITE_TIMEOUT_MS,
    isInboxNotFound,
    registerInboxItemsApi,
    updateInboxNoteApi,
} from "./adminInbox.api"

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }))

vi.mock("@/core/api/axios", () => ({
    default: { get: mocks.get, post: mocks.post, patch: mocks.patch, delete: mocks.delete },
}))

const AS_PERSON = { actor: { type: "user" } }
const WRITE = { actor: { type: "user" }, timeout: 30_000 }
const ok = (data: unknown) => ({ data: { data } })

const axiosError = (status: number) =>
    new AxiosError("failed", "ERR_BAD_REQUEST", undefined, undefined, {
        status,
        statusText: "",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: {},
    })

beforeEach(() => {
    mocks.get.mockReset()
    mocks.post.mockReset()
    mocks.patch.mockReset()
    mocks.delete.mockReset()
})

describe("adminInbox.api", () => {
    it("writes wait 30 s at most", () => {
        expect(INBOX_WRITE_TIMEOUT_MS).toBe(30_000)
    })

    it("lists as the person, with the status in the query", async () => {
        mocks.get.mockResolvedValue(ok({ items: [photoView(), videoView()] }))

        const unused = await fetchInboxApi("unused")
        expect(mocks.get).toHaveBeenLastCalledWith("/admin-mcp/inbox", { ...AS_PERSON, params: { status: "unused" } })
        expect(unused.map((item) => item.kind)).toEqual(["image", "video"])

        await fetchInboxApi("used")
        expect(mocks.get).toHaveBeenLastCalledWith("/admin-mcp/inbox", { ...AS_PERSON, params: { status: "used" } })
        await fetchInboxApi("all")
        expect(mocks.get).toHaveBeenLastCalledWith("/admin-mcp/inbox", { ...AS_PERSON, params: { status: "all" } })
    })

    it("registers a batch as the person", async () => {
        mocks.post.mockResolvedValue(ok({ items: [photoView()] }))
        const item = {
            key: "admin/inbox/b1/one.webp",
            thumbnail_key: "admin/inbox/b1/one-thumb.webp",
            kind: "image" as const,
            content_type: "image/webp",
            size_bytes: 812345,
        }

        const created = await registerInboxItemsApi([item])
        expect(mocks.post).toHaveBeenCalledWith("/admin-mcp/inbox", { items: [item] }, WRITE)
        expect(created).toHaveLength(1)
    })

    it("saves a note as the person and reads the {item} answer", async () => {
        mocks.patch.mockResolvedValue(ok({ item: videoView({ note: "Warm-up" }) }))
        const saved = await updateInboxNoteApi("0195f0a2-7b1c-7d4e-9a10-3c2b1a000002", "Warm-up")
        expect(mocks.patch).toHaveBeenCalledWith(
            "/admin-mcp/inbox/0195f0a2-7b1c-7d4e-9a10-3c2b1a000002",
            { note: "Warm-up" },
            WRITE
        )
        expect(saved.note).toBe("Warm-up")
    })

    it("deletes as the person", async () => {
        mocks.delete.mockResolvedValue(ok({ id: "x" }))
        await deleteInboxItemApi("0195f0a2-7b1c-7d4e-9a10-3c2b1a000001")
        expect(mocks.delete).toHaveBeenCalledWith("/admin-mcp/inbox/0195f0a2-7b1c-7d4e-9a10-3c2b1a000001", WRITE)
    })

    it("tells the inbox's 404 from every other failure", () => {
        expect(isInboxNotFound(axiosError(404))).toBe(true)
        expect(isInboxNotFound(axiosError(400))).toBe(false)
        expect(isInboxNotFound(axiosError(500))).toBe(false)
        expect(isInboxNotFound(new Error("network"))).toBe(false)
    })
})
