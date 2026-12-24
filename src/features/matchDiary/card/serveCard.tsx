/**
 * What /card/match/<id>, /card/season and /card/player share. The same rules as the training
 * card (src/app/card/session): OWNER ONLY, so the caller's own bearer token is
 * forwarded and the API decides; every "no" is one plain 404, with the reason
 * logged here and never the token; nothing is cached, because a shared CDN entry
 * for a personal image is how one player sees another's.
 */

import { ImageResponse } from "next/og"
import type { NextRequest } from "next/server"
import type { ReactElement } from "react"
import type { z } from "zod"

import { cardFonts } from "@/features/profile/utils/shareCard/fonts"
import { RETRY_AFTER_SECONDS, allowRender, clientKey } from "@/features/profile/utils/shareCard/rateLimit"
import { SESSION_CARD_SIZES, resolveDesign, type CardDesign } from "@/features/training/utils/SessionCard"
import { serverApiBase } from "@/shared/services/serverApiBase"

import type { CardFormat } from "./matchCardImage"

type WithDesigns = { designs: { allowed: string[]; can_hide_mark: boolean } }

const plain = (body: string, status: number, headers: Record<string, string> = {}) =>
    new Response(body, {
        status,
        headers: { "Content-Type": "text/plain", "Cache-Control": "no-store", ...headers },
    })

async function load<Schema extends z.ZodType>(
    tag: string,
    path: string,
    schema: Schema,
    authorization: string
): Promise<z.infer<Schema> | null> {
    const base = serverApiBase()
    if (!base) {
        console.error(`[${tag}] No API base URL. Set API_ORIGIN (preferred) or NEXT_PUBLIC_SITE_URL.`)
        return null
    }
    try {
        const response = await fetch(`${base}${path}`, {
            headers: { Authorization: authorization, "X-Actor-Type": "user" },
            cache: "no-store",
        })
        if (response.status !== 200) {
            console.error(`[${tag}] API answered ${response.status}`)
            return null
        }
        const payload = await response.json()
        const parsed = schema.safeParse(payload?.data ?? payload)
        if (!parsed.success) {
            console.error(`[${tag}] Unexpected card payload: ${parsed.error.message}`)
            return null
        }
        return parsed.data
    } catch (error) {
        console.error(`[${tag}] Fetch failed: ${error instanceof Error ? error.message : String(error)}`)
        return null
    }
}

export async function serveCard<
    Schema extends z.ZodType<WithDesigns>,
    Design extends string = CardDesign,
>(
    request: NextRequest,
    {
        tag,
        path,
        schema,
        draw,
        pickDesign,
        prepare,
    }: {
        tag: string
        path: string
        schema: Schema
        draw: (
            card: z.infer<Schema>,
            look: { design: Design; format: CardFormat; mark: boolean }
        ) => ReactElement
        /**
         * The design to draw from the one asked for and the API's `allowed`.
         * Leave it out for the four match / season looks (`resolveDesign`:
         * anything else is Classic); the player card brings its own five.
         */
        pickDesign?: (asked: string | null, allowed: readonly string[], card: z.infer<Schema>) => Design
        /** Anything the card needs fetched before it is drawn (the photo: cardPhoto.ts). */
        prepare?: (card: z.infer<Schema>) => Promise<z.infer<Schema>>
    }
): Promise<Response> {
    if (!allowRender(clientKey(request.headers))) {
        return plain("Too many requests", 429, { "Retry-After": String(RETRY_AFTER_SECONDS) })
    }

    const authorization = request.headers.get("authorization") ?? ""
    if (!authorization.toLowerCase().startsWith("bearer ")) return plain("Not found", 404)

    const loaded = await load(tag, path, schema, authorization)
    if (!loaded) return plain("Not found", 404)
    const card = prepare ? await prepare(loaded) : loaded

    const search = new URL(request.url).searchParams
    const format: CardFormat = search.get("format") === "story" ? "story" : "post"
    const look = {
        design: pickDesign
            ? pickDesign(search.get("design"), card.designs.allowed, card)
            : (resolveDesign(search.get("design"), card.designs.allowed) as Design),
        format,
        // Only a plan with the designs may leave the mark off, whatever was asked.
        mark: !(search.get("mark") === "0" && card.designs.can_hide_mark),
    }

    const response = new ImageResponse(draw(card, look), {
        ...SESSION_CARD_SIZES[format],
        fonts: await cardFonts(),
    })
    response.headers.set("Cache-Control", "private, no-store")
    return response
}
