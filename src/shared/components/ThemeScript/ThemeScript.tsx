import { DARK_QUERY, THEME_STORAGE_KEY } from "@/store/theme.store"

/**
 * Sets `data-theme` on <html> BEFORE FIRST PAINT.
 *
 * The server always renders `data-theme="light"` (see app/layout.tsx), and the
 * theme store only catches up once React has hydrated — on a phone that is a
 * visible light flash for anyone who chose dark (or System on a dark phone). A
 * parser-blocking script in <head> closes that gap: the body has not been
 * parsed, so nothing has been painted, when it runs.
 *
 * The rules it lives by:
 *   - it reads the SAME key and shape zustand's `persist` writes, so the store
 *     and the script cannot disagree (`{ state: { theme }, version }`);
 *   - it resolves the choice by the store's rule (`resolveTheme`): stored
 *     "dark" → dark; stored "system" → `prefers-color-scheme` (the store's
 *     `DARK_QUERY`) → dark or light; anything else → light — empty storage, a
 *     hand-edited value, a private window where localStorage throws, a browser
 *     with no matchMedia;
 *   - it writes the RESOLVED value only, never "system";
 *   - it never throws. The OS setting is asked only when the stored choice is
 *     "system"; the store then follows its live changes.
 *
 * A plain inline <script> rather than next/script: it has to execute inline
 * during parsing, and the whole thing is one statement.
 */

// Written as a string on purpose — it must not be transpiled into anything
// that needs the React runtime or module scope to be ready.
export const SCRIPT = `(function(){var t="light";try{var s=JSON.parse(localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)}));var v=s&&s.state&&s.state.theme;if(v==="dark")t="dark";else if(v==="system"&&window.matchMedia&&window.matchMedia(${JSON.stringify(DARK_QUERY)}).matches)t="dark"}catch(e){}document.documentElement.dataset.theme=t})()`

export default function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
}
