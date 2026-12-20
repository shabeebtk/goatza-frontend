/**
 * The id a new match gets on this phone, before the server has seen it. Sent as
 * `client_ref`: the server answers a second one with the entry it already has,
 * so any save can be tried again without logging the match twice.
 *
 * `crypto.randomUUID`, with the shared fallback for the browsers without it.
 */
export { newSessionToken as newClientRef } from "@/shared/services/places.service"
