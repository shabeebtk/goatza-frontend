/**
 * Whether "More details" was left open in the log sheet, remembered per device.
 *
 * Read once when the sheet mounts. The sheet only ever mounts after a tap or a
 * fetch, never in the server's HTML, so this needs no hydration dance.
 */

export const DETAILS_OPEN_KEY = "goatza:matches:details-open"

export const readDetailsOpen = (): boolean => {
    try {
        return window.localStorage.getItem(DETAILS_OPEN_KEY) === "1"
    } catch {
        return false
    }
}

export const writeDetailsOpen = (open: boolean): void => {
    try {
        window.localStorage.setItem(DETAILS_OPEN_KEY, open ? "1" : "0")
    } catch {
        // Closed again next time. Nothing is lost.
    }
}
