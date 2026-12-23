import type { ReactNode } from "react"
import styles from "./DefaultArt.module.css"

/**
 * THE picture for a slot that has no picture: a profile or org cover, a trial
 * poster, a squad photo, a training thumb. One designed artwork instead of a
 * ghost icon on a gradient, because each of those read as "missing" rather
 * than as a choice.
 *
 * A camera angle on a pitch at night: a near-black pitch green, a floodlight's
 * green glow from one corner, mowing stripes, and the white markings at under
 * a tenth of their brightness. The markings are drawn in real pitch metres and
 * the box CROPS them (`slice`), so the same drawing reads as a wide shot on a
 * cover band and as a goalmouth on a poster, and never as a diagram.
 *
 * WHY no theme. It stands where a photo would, and a photo does not change
 * with the theme. So it uses fixed colours (the brand primitives), not the
 * semantic tokens that flip under data-theme="dark", and is the same in both.
 *
 * WHY no hooks, no `useId`, no SVG gradients. The CV hero renders it on the
 * server, and two SVG gradients with the same id on one page resolve to the
 * first one in the document. The glow and the ground are CSS backgrounds; the
 * SVG holds strokes and flat fills only.
 *
 * `seed` (an id) varies the picture without randomness: the same id gives the
 * same picture on every render and on the server, so nothing flickers on
 * hydration, and two neighbouring cards still differ.
 *
 * It fills its parent (absolute, inset 0), so the parent must be positioned and
 * keeps its own box: dropping this in changes no size. Children are laid on
 * top of the art whatever their own positioning (the art is a z-index -1 layer
 * inside an isolated root). A positioned sibling drawn after it (a scrim, a
 * button) also paints on top; an IN-FLOW sibling does not, so give that one
 * `position: relative`.
 */

export type DefaultArtVariant = "cover" | "poster" | "tile"

export interface DefaultArtProps {
  /**
   * "cover": a wide band (cover, squad photo, a hero behind text).
   * "poster": a 4:5 card; the goalmouth is pinned to the bottom edge.
   * "tile": a small thumb; the centre circle only, drawn stronger so it reads at 64px.
   */
  variant: DefaultArtVariant
  /** An id. Picks the glow corner, the mirroring and the pan. */
  seed?: string | number | null
  /** Laid on top of the art: an icon, a label, a date tile. */
  children?: ReactNode
  /** Classes for the root, which is where the children are laid out. */
  className?: string
  /**
   * The root element. A `span` (display: block) where the slot is inside a
   * button or a link that only allows phrasing content.
   */
  as?: "div" | "span"
}

type Glow = "tl" | "tr" | "bl" | "br"
type Flip = "none" | "x" | "y" | "xy"

/**
 * The camera's window on the pitch, in metres, per variant. Landscape pitch:
 * x 0..105 along it, y 0..68 across, the drawn goal on the left (x = 0).
 * The poster turns the pitch so that goal sits at the bottom of the window.
 */
const WINDOW: Record<DefaultArtVariant, { x: number; y: number; w: number; h: number }> = {
  // The centre circle at about two thirds across and cropped at the top, the
  // penalty box's edge and arc near the left. 64 x 24 rather than 3:1, so a
  // 16:9 squad photo crops to a sensible part of the same shot.
  cover: { x: 4, y: 26, w: 64, h: 24 },
  // In the turned frame (u across 0..68, v down 0..105, goal line at v 105).
  // Off-centre on purpose: one side of the box in shot, the other cut off.
  poster: { x: 4, y: 48, w: 48, h: 60 },
  // A square around the centre circle, the spot a little off-centre.
  tile: { x: 40, y: 22, w: 26, h: 26 },
}

/** How far the seed may pan the window sideways, in metres. */
const PAN = [0, 5, -5]

const GLOWS: Glow[] = ["tr", "tl", "br", "bl"]

/**
 * FNV-1a. Small, stable across engines and between server and client, and
 * spreads neighbouring ids (which often differ in one character) well.
 */
function hashSeed(seed: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/**
 * What the seed decides. With no seed, each variant's designed default (the
 * cover's glow top-right). The poster never flips vertically or lights from
 * below: its goalmouth belongs at the bottom, under a floodlight.
 */
function pick(variant: DefaultArtVariant, seed: DefaultArtProps["seed"]) {
  if (seed == null || seed === "") {
    return { glow: "tr" as Glow, flip: "none" as Flip, pan: 0 }
  }
  const h = hashSeed(String(seed))
  const flipX = (h >> 2) & 1
  const flipY = variant === "poster" ? 0 : (h >> 3) & 1
  const glow: Glow =
    variant === "poster" ? (h & 1 ? "tl" : "tr") : GLOWS[h & 3]
  const flip: Flip =
    flipX && flipY ? "xy" : flipX ? "x" : flipY ? "y" : "none"
  return { glow, flip, pan: PAN[(h >>> 4) % PAN.length] }
}

/** Ten mowing stripes, every other 5.25 m band along the pitch. */
const STRIPES = Array.from({ length: 10 }, (_, i) => i * 10.5)

/**
 * The markings, in landscape metres. Only what a window can reach: the
 * halfway line, the centre circle and spot, ONE penalty box with its arc, spot
 * and goal area, and the outline (only a window near an edge ever shows it).
 */
function Markings({ spot }: { spot: number }) {
  return (
    <>
      <path d="M0 0H105V68H0Z" />
      <path d="M52.5 0V68" />
      <circle cx="52.5" cy="34" r="9.15" />
      <circle cx="52.5" cy="34" r={spot} className={styles.spot} />
      <path d="M0 13.84H16.5V54.16H0" />
      <path d="M0 24.84H5.5V43.16H0" />
      <circle cx="11" cy="34" r={spot} className={styles.spot} />
      <path d="M16.5 26.69A9.15 9.15 0 0 1 16.5 41.31" />
    </>
  )
}

export default function DefaultArt({
  variant,
  seed,
  children,
  className,
  as: Root = "div",
}: DefaultArtProps) {
  const { glow, flip, pan } = pick(variant, seed)
  const win = WINDOW[variant]
  const viewBox = `${win.x + pan} ${win.y} ${win.w} ${win.h}`
  const spot = variant === "tile" ? 0.6 : 0.35

  // The poster's drawing is the same pitch turned a quarter: landscape (x, y)
  // lands at (y, 105 - x), so the drawn goal line (x = 0) is the window's
  // bottom edge. Its window is anchored to the bottom (YMax) for the same
  // reason: a short panel keeps the goalmouth and loses sky.
  const turn = variant === "poster" ? "matrix(0 -1 1 0 0 105)" : undefined
  const align = variant === "poster" ? "xMidYMax slice" : "xMidYMid slice"

  return (
    <Root
      className={[styles.root, className].filter(Boolean).join(" ")}
      data-default-art={variant}
    >
      <span
        className={styles.art}
        data-glow={glow}
        data-flip={flip}
        aria-hidden="true"
      >
        <svg
          className={styles.svg}
          viewBox={viewBox}
          preserveAspectRatio={align}
          focusable="false"
        >
          <g transform={turn}>
            <g className={styles.stripes}>
              {STRIPES.map((x) => (
                <rect key={x} x={x} y="-20" width="5.25" height="108" />
              ))}
            </g>
            <g className={styles.lines}>
              <Markings spot={spot} />
            </g>
          </g>
        </svg>
      </span>
      {children}
    </Root>
  )
}
