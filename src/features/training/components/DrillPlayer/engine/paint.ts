/** A canvas painted once and used as a texture. */

import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three"

export function paint(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const g = canvas.getContext("2d")
    if (!g) throw new Error("No 2D canvas")
    draw(g)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 8
    if (repeat) {
        texture.wrapS = texture.wrapT = RepeatWrapping
        texture.repeat.set(repeat[0], repeat[1])
    }
    return texture
}

/** The same "random" numbers every time, so the turf and the shirt never change between visits. */
export function createRandom(seed = 7) {
    let state = seed
    return () => {
        state = (state * 16807) % 2147483647
        return state / 2147483647
    }
}
