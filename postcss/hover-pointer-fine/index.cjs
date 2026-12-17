/**
 * Narrows every `@media (hover: hover)` to `(hover: hover) and (pointer: fine)`.
 *
 * postcss-hover-media-feature wraps each `:hover` rule in `@media (hover: hover)`
 * and has no option for the query. `hover: hover` alone still matches some
 * Android phones and hybrid devices that report a hover-capable primary
 * input, and those are exactly where a tapped card kept its hover look. A
 * mouse or trackpad is `pointer: fine`; a finger is not.
 *
 * Runs once at the end (OnceExit) so it sees the at-rules the hover plugin
 * created, and the handful written by hand, and treats both the same.
 */
const QUERY = "(hover: hover)"
const NARROWED = "(hover: hover) and (pointer: fine)"

module.exports = () => ({
  postcssPlugin: "goatza-hover-pointer-fine",
  OnceExit(root) {
    root.walkAtRules("media", (atRule) => {
      if (atRule.params.trim() === QUERY) atRule.params = NARROWED
    })
  },
})
module.exports.postcss = true
