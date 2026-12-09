/**
 * The YouTube IFrame API, loaded once for the whole app (a module-level
 * promise). A failure (blocked, offline, slow) rejects after 10 s and the
 * player falls back to the thumbnail and a "Watch on YouTube" link; a later
 * mount may try again.
 */

export type YouTubePlayer = {
    playVideo: () => void
    pauseVideo: () => void
    mute: () => void
    seekTo: (seconds: number, allowSeekAhead: boolean) => void
    getCurrentTime: () => number
    destroy: () => void
}

type YouTubeNamespace = {
    Player: new (
        element: HTMLElement,
        options: {
            host?: string
            videoId: string
            width?: string | number
            height?: string | number
            playerVars?: Record<string, number | string>
            events?: {
                onReady?: (event: { target: YouTubePlayer }) => void
                onStateChange?: (event: { data: number; target: YouTubePlayer }) => void
                onError?: (event: { data: number }) => void
            }
        }
    ) => YouTubePlayer
    PlayerState: { ENDED: number; PLAYING: number; PAUSED: number }
}

declare global {
    interface Window {
        YT?: YouTubeNamespace
        onYouTubeIframeAPIReady?: () => void
    }
}

const API_SRC = "https://www.youtube.com/iframe_api"
const LOAD_TIMEOUT_MS = 10_000

let loading: Promise<YouTubeNamespace> | null = null

export function loadYouTubeApi(): Promise<YouTubeNamespace> {
    if (typeof window === "undefined") return Promise.reject(new Error("no window"))
    if (window.YT?.Player) return Promise.resolve(window.YT)
    if (loading) return loading

    loading = new Promise<YouTubeNamespace>((resolve, reject) => {
        const timer = window.setTimeout(() => {
            loading = null
            reject(new Error("YouTube API timed out"))
        }, LOAD_TIMEOUT_MS)

        const previous = window.onYouTubeIframeAPIReady
        window.onYouTubeIframeAPIReady = () => {
            previous?.()
            window.clearTimeout(timer)
            if (window.YT?.Player) resolve(window.YT)
            else {
                loading = null
                reject(new Error("YouTube API missing"))
            }
        }

        if (!document.querySelector(`script[src="${API_SRC}"]`)) {
            const script = document.createElement("script")
            script.src = API_SRC
            script.async = true
            script.onerror = () => {
                window.clearTimeout(timer)
                script.remove()
                loading = null
                reject(new Error("YouTube API failed to load"))
            }
            document.head.appendChild(script)
        }
    })
    return loading
}

/** For tests. */
export function resetYouTubeApiForTests() {
    loading = null
}
