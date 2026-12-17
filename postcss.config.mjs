/**
 * PostCSS for the whole app.
 *
 * A config file here REPLACES Next's built-in PostCSS setup rather than adding
 * to it, so the first two plugins are Next's own defaults, with Next's own
 * options (https://nextjs.org/docs/app/guides/post-css): without them the
 * build would quietly lose its flexbox fixes and vendor prefixes.
 *
 * The rest is why this file exists. Touch phones apply `:hover` on tap and
 * keep it until the next tap elsewhere, so a tapped button or card stayed in
 * its hover look (the recruitment card looked greyed out, as if disabled).
 * Over 800 `:hover` rules were written without a guard; instead of wrapping
 * each by hand, postcss-hover-media-feature wraps every one in
 * `@media (hover: hover)` at build time, and the local plugin after it narrows
 * that to `(hover: hover) and (pointer: fine)` — a real mouse or trackpad.
 * Taps get their feedback from `:active` instead (globals.css).
 *
 * Plugins are named as strings: Next refuses plugin functions here.
 *
 * The local plugin is a package (`postcss/hover-pointer-fine`, installed as
 * `file:`), named like every other plugin. Turbopack bundles this file into
 * .next/build and loads each plugin with require(name) from there: a relative
 * path resolved against .next/build and failed every CSS file, and an absolute
 * one broke next/font/google's generated CSS ("queries have exactly one
 * entry"). A package name is what it expects.
 */

// Next hands its built-in preset-env the project's browserslist, or with none
// (our case) its own modern target. A config file gets neither: preset-env
// would fall back to browserslist's "defaults", a different set of browsers
// and so different prefixes. This is Next 16's MODERN_BROWSERSLIST_TARGET
// (next/dist/shared/lib/modern-browserslist-target.js), copied rather than
// imported from Next's internals; src/config/postcssConfig.test.ts fails when
// an upgrade changes it.
export const NEXT_DEFAULT_BROWSERS = ["chrome 111", "edge 111", "firefox 111", "safari 16.4"]

const config = {
  plugins: {
    "postcss-flexbugs-fixes": {},
    "postcss-preset-env": {
      browsers: NEXT_DEFAULT_BROWSERS,
      autoprefixer: { flexbox: "no-2009" },
      stage: 3,
      features: { "custom-properties": false },
    },
    "postcss-hover-media-feature": {},
    "postcss-hover-pointer-fine": {},
  },
}

export default config
