// @vitest-environment jsdom
/**
 * Training cues. iOS only lets audio start from a tap, so there is ONE
 * AudioContext made by unlockSounds(); every cue then follows the player's
 * settings (sound, vibration, spoken countdown), and none of them may throw
 * on a phone without audio, vibration or speech. The module keeps its
 * context between calls, so each test loads a fresh copy.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

type Sounds = typeof import("./sounds")

const audio = vi.hoisted(() => ({
  created: 0,
  state: "running" as "running" | "suspended",
  resume: vi.fn(),
  oscillators: [] as { frequency: { value: number }; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[],
}))

class FakeAudioContext {
  state = audio.state
  currentTime = 0
  destination = {}
  constructor() {
    audio.created += 1
  }
  resume() {
    audio.resume()
    this.state = "running"
    return Promise.resolve()
  }
  createOscillator() {
    const osc = {
      type: "",
      frequency: { value: 0 },
      connect: (node: unknown) => node,
      start: vi.fn(),
      stop: vi.fn(),
    }
    audio.oscillators.push(osc)
    return osc
  }
  createGain() {
    return {
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: (node: unknown) => node,
    }
  }
}

const speak = vi.fn()
const cancel = vi.fn()
class FakeUtterance {
  rate = 1
  constructor(public text: string) {}
}

const ALL_ON = { sound: true, vibration: true, voice_countdown: true }
const ALL_OFF = { sound: false, vibration: false, voice_countdown: false }

let sounds: Sounds
const load = async () => {
  vi.resetModules()
  sounds = await import("./sounds")
}

const withSpeech = () => {
  Object.defineProperty(window, "speechSynthesis", { value: { speak, cancel }, configurable: true, writable: true })
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance)
}
const withVibrate = () => {
  const vibrate = vi.fn()
  Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true, writable: true })
  return vibrate
}

beforeEach(async () => {
  audio.created = 0
  audio.state = "running"
  audio.resume.mockReset()
  audio.oscillators = []
  speak.mockReset()
  cancel.mockReset()
  vi.stubGlobal("AudioContext", FakeAudioContext)
  await load()
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete (window as unknown as Record<string, unknown>).speechSynthesis
  delete (navigator as unknown as Record<string, unknown>).vibrate
})

describe("unlockSounds", () => {
  it("makes one AudioContext however often it is called", () => {
    sounds.unlockSounds()
    sounds.unlockSounds()
    sounds.unlockSounds()
    expect(audio.created).toBe(1)
  })

  it("resumes a suspended context", () => {
    audio.state = "suspended"
    sounds.unlockSounds()
    expect(audio.resume).toHaveBeenCalledTimes(1)
  })

  it("does nothing, and doesn't throw, without Web Audio or when it throws", async () => {
    vi.stubGlobal("AudioContext", undefined)
    await load()
    expect(() => sounds.unlockSounds()).not.toThrow()
    expect(audio.created).toBe(0)

    vi.stubGlobal(
      "AudioContext",
      class {
        constructor() {
          throw new Error("no audio")
        }
      }
    )
    await load()
    expect(() => sounds.unlockSounds()).not.toThrow()
    expect(() => sounds.cueGo({ ...ALL_OFF, sound: true })).not.toThrow()
  })
})

describe("cues", () => {
  it("cueTick beeps high when sound is on, and not before the unlock", () => {
    sounds.cueTick(3, { ...ALL_OFF, sound: true })
    expect(audio.oscillators).toHaveLength(0)

    sounds.unlockSounds()
    sounds.cueTick(3, { ...ALL_OFF, sound: true })
    expect(audio.oscillators).toHaveLength(1)
    expect(audio.oscillators[0].frequency.value).toBe(880)
    expect(audio.oscillators[0].start).toHaveBeenCalled()
  })

  it("sound off makes no oscillator", () => {
    sounds.unlockSounds()
    sounds.cueTick(2, ALL_OFF)
    sounds.cueGo(ALL_OFF)
    sounds.cueEnd(ALL_OFF, "Rest over")
    expect(audio.oscillators).toHaveLength(0)
  })

  it("a context that isn't running stays quiet", () => {
    audio.state = "suspended"
    const Original = FakeAudioContext.prototype.resume
    FakeAudioContext.prototype.resume = function () {
      audio.resume()
      return Promise.resolve()
    }
    sounds.unlockSounds()
    sounds.cueGo({ ...ALL_OFF, sound: true })
    expect(audio.oscillators).toHaveLength(0)
    FakeAudioContext.prototype.resume = Original
  })

  it("cueGo and cueEnd beep long and buzz [200] with vibration on", () => {
    const vibrate = withVibrate()
    sounds.unlockSounds()
    sounds.cueGo({ ...ALL_OFF, sound: true, vibration: true })
    sounds.cueEnd({ ...ALL_OFF, sound: true, vibration: true })
    expect(audio.oscillators.map((o) => o.frequency.value)).toEqual([1320, 1320])
    expect(vibrate).toHaveBeenCalledTimes(2)
    expect(vibrate).toHaveBeenCalledWith([200])
  })

  it("no buzz with vibration off", () => {
    const vibrate = withVibrate()
    sounds.cueGo({ ...ALL_ON, vibration: false })
    sounds.cueEnd({ ...ALL_ON, vibration: false })
    expect(vibrate).not.toHaveBeenCalled()
  })

  it("speaks the countdown, Go and the end words only with voice on", () => {
    withSpeech()
    sounds.cueTick(3, ALL_OFF)
    sounds.cueGo(ALL_OFF)
    expect(speak).not.toHaveBeenCalled()

    sounds.cueTick(3, { ...ALL_OFF, voice_countdown: true })
    sounds.cueGo({ ...ALL_OFF, voice_countdown: true })
    sounds.cueEnd({ ...ALL_OFF, voice_countdown: true }, "Rest over")
    sounds.cueEnd({ ...ALL_OFF, voice_countdown: true })
    expect(speak.mock.calls.map(([u]) => (u as FakeUtterance).text)).toEqual(["3", "Go", "Rest over"])
  })

  it("cancelCues stops speech", () => {
    withSpeech()
    sounds.cancelCues()
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it("none of them throw without vibration or speech", () => {
    sounds.unlockSounds()
    expect(() => {
      sounds.cueTick(1, ALL_ON)
      sounds.cueGo(ALL_ON)
      sounds.cueEnd(ALL_ON, "Done")
      sounds.cancelCues()
    }).not.toThrow()
  })

  it("none of them throw when the APIs themselves throw", () => {
    Object.defineProperty(navigator, "vibrate", {
      value: () => {
        throw new Error("blocked")
      },
      configurable: true,
    })
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        speak: () => {
          throw new Error("blocked")
        },
        cancel: () => {
          throw new Error("blocked")
        },
      },
      configurable: true,
    })
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance)
    expect(() => {
      sounds.cueGo(ALL_ON)
      sounds.cueEnd(ALL_ON, "Done")
      sounds.cancelCues()
    }).not.toThrow()
  })
})
