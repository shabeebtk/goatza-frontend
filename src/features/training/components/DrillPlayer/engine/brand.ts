/**
 * THE CHARACTER, in one place: a white mannequin, a black shirt with the green
 * sash, a green right boot and a white left one (so right and left can be told
 * apart), a classic ball. Change a colour here and every drill has it, because
 * a drill holds only movement. (The posters are pictures: they need new ones.)
 * Colours are fixed on purpose: this is a picture, not UI, and it is the same in
 * both themes.
 */

export const LOOK = {
    brand: "#00b562",
    cone: "#e06a00",
    turf: "#1f4a1a",
    grass: "#25551d",
} as const

export type Kit = {
    skin: string
    shirt: string
    /** With the sash come the mark on the chest and GOATZA on the back. */
    sash: string | null
    /** Shorts, sleeves and collar. */
    cloth: string
    sock: string
    /** The hoops on the socks. */
    trim: string
    rightBoot: string
    leftBoot: string
    sole: string
    lace: string
}

/** The player whose drill it is. */
export const PLAYER_KIT: Kit = {
    skin: "#d9d7d1",
    shirt: "#1a1d1c",
    sash: LOOK.brand,
    cloth: "#1a1d1c",
    sock: "#e4e6e0",
    trim: LOOK.brand,
    rightBoot: "#00c96e",
    leftBoot: "#dfe1dc",
    sole: "#1c211f",
    lace: "#141616",
}

/** A partner, a defender, a goalkeeper: plain, so the eye stays on the player. */
export const OTHER_KIT: Kit = {
    skin: "#a9aca8",
    shirt: "#8b9591",
    sash: null,
    cloth: "#5b6562",
    sock: "#8b9591",
    trim: "#5b6562",
    rightBoot: "#3a4240",
    leftBoot: "#3a4240",
    sole: "#1c211f",
    lace: "#141616",
}

/** What a prop may be painted: the names a drill's data uses. */
export const PROP_PAINT = {
    white: "#e9ebe6",
    black: "#1d2120",
    grey: "#7f8a86",
    green: LOOK.brand,
    orange: LOOK.cone,
    yellow: "#e3b20c",
    red: "#c2372c",
    blue: "#2f6bab",
    wood: "#a27a50",
} as const

/** public/goatza-logo.svg, 1024 units, drawn around its own middle. */
const MARK =
    "M423.8 710.6C477.8 682.2 514.3 656.5 547.5 623.6C569.0 602.3 583.7 583.6 594.1 564.8L597.8 558.0L588.6 558.0" +
    "C565.3 558.0 545.5 551.2 532.9 538.8C527.3 533.2 522.0 524.9 522.0 521.5C522.0 520.2 530.1 520.0 595.0 520.0" +
    "C667.2 520.0 668.0 520.0 668.0 522.0C668.0 525.2 662.1 542.8 657.4 553.3C641.3 589.7 613.8 622.9 575.3 652.6" +
    "C542.7 677.7 502.0 698.2 463.5 708.8C448.8 712.9 427.3 717.0 417.5 717.6L409.5 718.1L423.8 710.6Z" +
    "M410.0 671.0C382.8 667.2 360.0 651.9 348.9 629.8C342.1 616.3 338.3 595.1 339.5 577.3" +
    "C343.7 512.7 390.2 450.3 460.0 415.4C493.1 398.9 527.6 390.1 566.8 388.3C574.1 388.0 579.9 387.6 579.7 387.4" +
    "C579.1 386.8 565.2 384.9 551.6 383.5C532.8 381.6 500.0 381.6 483.0 383.6C437.9 388.7 390.7 406.7 351.9 433.5" +
    "C347.6 436.4 344.0 438.5 344.0 438.1C344.0 437.6 348.6 432.8 354.3 427.4C403.5 380.1 469.3 349.8 533.4 344.9" +
    "C558.3 343.0 587.1 346.4 607.5 353.7C626.1 360.4 646.6 373.4 657.6 385.4C672.5 401.7 675.4 417.2 667.0 435.7" +
    "L664.1 442.1L654.3 437.2C614.9 417.5 556.5 419.8 501.0 443.2C475.9 453.8 453.0 469.1 434.4 487.5" +
    "C406.3 515.4 391.0 548.8 391.0 582.3C391.0 612.2 403.0 631.2 428.8 642.3C442.1 648.0 453.3 649.8 478.2 650.1" +
    "C488.0 650.3 496.0 650.7 496.0 651.0C496.0 651.4 490.7 654.2 484.2 657.3C472.6 662.8 457.1 667.9 445.5 669.9" +
    "C437.0 671.5 417.7 672.1 410.0 671.0ZM645.5 354.0C639.0 352.6 633.8 350.5 627.9 346.7" +
    "C610.1 335.3 605.1 314.4 615.7 296.3C618.8 290.9 627.9 282.6 633.9 279.6C648.7 272.0 665.4 272.1 680.4 279.7" +
    "C687.4 283.2 696.2 292.0 700.1 299.3C703.3 305.2 703.5 306.0 703.5 315.5C703.5 324.4 703.2 326.1 700.7 331.2" +
    "C695.7 341.5 684.1 350.0 670.5 353.5C664.2 355.1 652.2 355.3 645.5 354.0Z"
const MARK_CENTRE = [520.9, 495.05] as const
const MARK_SIZE = 446

/** "GOATZA" in Bebas Neue, as a shape: nothing to wait for, and the same on every phone. */
const WORD =
    "M33 534V166Q33 81 75 36Q117 -10 197 -10Q277 -10 319 36Q361 81 361 166V226H257V159Q257 90 200 90" +
    "Q143 90 143 159V542Q143 610 200 610Q257 610 257 542V405H202V305H361V534Q361 619 319 664Q277 710 197 710" +
    "Q117 710 75 664Q33 619 33 534ZM424 534V166Q424 82 467 36Q510 -10 591 -10Q672 -10 715 36Q758 82 758 166V534" +
    "Q758 618 715 664Q672 710 591 710Q510 710 467 664Q424 618 424 534ZM648 541V159Q648 90 591 90Q534 90 534 159" +
    "V541Q534 610 591 610Q648 610 648 541ZM917 0H1066L1180 700H1070L1050 561V563H925L905 700H803Z" +
    "M1037 468 988 122H986L938 468ZM1319 100H1204V0H1544V100H1429V700H1319ZM1575 602 1779 100H1585V0H1897V98" +
    "L1693 600H1897V700H1575ZM2044 0H2193L2307 700H2197L2177 561V563H2052L2032 700H1930ZM2164 468 2115 122H2113" +
    "L2065 468Z"
const WORD_WIDTH = 2319
const WORD_HEIGHT = 700

type Ctx = CanvasRenderingContext2D

function stamp(g: Ctx, path: string, x: number, y: number, scale: number, squash: number, cx: number, cy: number, colour: string) {
    g.save()
    g.translate(x, y)
    g.scale(scale, scale * squash)
    g.translate(-cx, -cy)
    g.fillStyle = colour
    g.fill(new Path2D(path))
    g.restore()
}

/** The G mark, `size` pixels high, centred on (x, y). `squash` makes up for a stretched texture. */
export const drawMark = (g: Ctx, x: number, y: number, size: number, colour: string, squash = 1) =>
    stamp(g, MARK, x, y, size / MARK_SIZE, squash, MARK_CENTRE[0], MARK_CENTRE[1], colour)

/** The GOATZA lettering, `height` pixels high, centred on (x, y). */
export const drawWord = (g: Ctx, x: number, y: number, height: number, colour: string, squash = 1) =>
    stamp(g, WORD, x, y, height / WORD_HEIGHT, squash, WORD_WIDTH / 2, WORD_HEIGHT / 2, colour)
