import { describe, expect, it } from "vitest"
import { createRequire } from "node:module"
import config, { NEXT_DEFAULT_BROWSERS } from "../../postcss.config.mjs"

// postcss.config.mjs replaces Next's built-in PostCSS setup, so it restates
// Next's defaults by hand. These pin the parts that would drift silently.
describe("postcss.config.mjs", () => {
  it("targets the same browsers Next would with no browserslist", () => {
    // A Next upgrade that moves its modern target fails here: copy the new
    // list into postcss.config.mjs, or the vendor prefixes stop matching.
    const nextTarget = createRequire(import.meta.url)(
      "next/dist/shared/lib/modern-browserslist-target.js"
    ) as string[]
    expect(NEXT_DEFAULT_BROWSERS).toEqual(nextTarget)
  })

  it("keeps Next's own plugins and options, then the hover guard", () => {
    // Package names only. Turbopack requires plugins from inside .next/build:
    // a relative path failed every CSS file there, and an absolute one broke
    // next/font/google. The local plugin is the `file:` package.
    expect(Object.keys(config.plugins)).toEqual([
      "postcss-flexbugs-fixes",
      "postcss-preset-env",
      "postcss-hover-media-feature",
      "postcss-hover-pointer-fine",
    ])
    expect(config.plugins["postcss-preset-env"]).toEqual({
      browsers: NEXT_DEFAULT_BROWSERS,
      autoprefixer: { flexbox: "no-2009" },
      stage: 3,
      features: { "custom-properties": false },
    })
  })

  it("builds every :hover for a mouse only, and leaves :not(:hover) alone", async () => {
    const require = createRequire(import.meta.url)
    const postcss = require("postcss") as typeof import("postcss").default
    const plugins = Object.entries(config.plugins).map(([name, options]) => {
      // As Turbopack loads them: require(name).
      const plugin = require(name)
      return Object.keys(options).length ? plugin(options) : plugin
    })
    const { css } = await postcss(plugins).process(
      ".a:hover{color:red}@media (min-width:768px){.b:hover{opacity:.5}}.c:not(:hover){color:blue}",
      { from: undefined }
    )
    // Whitespace varies with the plugins' versions; the structure is the test.
    const squashed = css.replace(/\s+/g, "")
    expect(squashed).toContain("@media(hover:hover)and(pointer:fine){.a:hover{")
    expect(squashed).toContain(
      "@media(min-width:768px){@media(hover:hover)and(pointer:fine){.b:hover{"
    )
    // A rule that is about NOT hovering must still apply on a phone.
    expect(squashed).toMatch(/\}\.c:not\(:hover\)\{color:blue\}$/)
  })
})
