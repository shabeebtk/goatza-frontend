/**
 * Training cues: beeps, a buzz, and a spoken countdown. Never throws: a phone
 * without audio, vibration or speech just gets fewer cues.
 *
 * iOS only lets audio start inside a user gesture, so `unlockSounds()` is
 * called from the taps that start things (Start, ✓, a timer's Start); it
 * creates or resumes the ONE AudioContext. Each cue checks the player's
 * settings (sound, vibration, voice_countdown) passed in by the caller.
 */

export type CueSettings = {
    sound: boolean
    vibration: boolean
    voice_countdown: boolean
}

export const DEFAULT_CUES: CueSettings = { sound: true, vibration: true, voice_countdown: false }

type AudioContextCtor = typeof AudioContext

let context: AudioContext | null = null

const audioCtor = (): AudioContextCtor | null => {
    if (typeof window === "undefined") return null
    return (
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext ??
        null
    )
}

/** From a tap: make sure the AudioContext exists and is running. */
export function unlockSounds(): void {
    try {
        const Ctor = audioCtor()
        if (!Ctor) return
        if (!context) context = new Ctor()
        if (context.state === "suspended") void context.resume().catch(() => undefined)
    } catch {
        context = null
    }
}

function beep(frequency: number, ms: number): void {
    try {
        if (!context || context.state !== "running") return
        const oscillator = context.createOscillator()
        const gain = context.createGain()
        const now = context.currentTime
        oscillator.type = "sine"
        oscillator.frequency.value = frequency
        // A short ramp in and out, so it is a beep and not a click.
        gain.gain.setValueAtTime(0.0001, now)
        gain.gain.exponentialRampToValueAtTime(0.4, now + 0.01)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + ms / 1000)
        oscillator.connect(gain).connect(context.destination)
        oscillator.start(now)
        oscillator.stop(now + ms / 1000 + 0.02)
    } catch {
        // No sound this time.
    }
}

function vibrate(pattern: number[]): void {
    try {
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(pattern)
    } catch {
        // Not here.
    }
}

function say(text: string): void {
    try {
        if (typeof window === "undefined" || !("speechSynthesis" in window)) return
        const utterance = new SpeechSynthesisUtterance(text)
        utterance.rate = 1.1
        window.speechSynthesis.speak(utterance)
    } catch {
        // Not here.
    }
}

/** "3", "2", "1": a short high beep each. */
export function cueTick(n: number, settings: CueSettings): void {
    if (settings.sound) beep(880, 120)
    if (settings.voice_countdown) say(String(n))
}

/** Go: the long beep and a buzz. */
export function cueGo(settings: CueSettings): void {
    if (settings.sound) beep(1320, 400)
    if (settings.vibration) vibrate([200])
    if (settings.voice_countdown) say("Go")
}

/** A countdown or a rest ran out. */
export function cueEnd(settings: CueSettings, words?: string): void {
    if (settings.sound) beep(1320, 400)
    if (settings.vibration) vibrate([200])
    if (settings.voice_countdown && words) say(words)
}

/** Stop anything still being spoken (a timer was cancelled). */
export function cancelCues(): void {
    try {
        if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel()
    } catch {
        // Nothing to stop.
    }
}
