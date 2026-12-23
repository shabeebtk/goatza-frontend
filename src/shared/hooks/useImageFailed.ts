"use client";

import { useCallback, useState } from "react";

/**
 * THE RULE: a picture that fails to load looks exactly like a missing one. A
 * deleted file, an expired link or a bad upload must not draw the browser's
 * broken-image icon, or spill its alt text out of a circle ("Kozhiko Footba").
 *
 *   const { failed, imgProps } = useImageFailed(src);
 *   if (!src || failed) return <Placeholder />;      // the SAME branch as no src
 *   return <img src={src} alt="" {...imgProps} />;
 *
 * Two ways a failure is seen:
 *  - `onError`, for one that fails while React is listening;
 *  - the `ref`, for one that failed BEFORE hydration: a server-rendered <img>
 *    whose error fired before React attached its listener never fires onError
 *    again. A broken image is `complete` with `naturalWidth` 0 (an image still
 *    loading, or a lazy one not started, is not `complete`).
 *
 * The failure is remembered FOR THAT src, so a new src gets its own try with
 * no effect to reset it. The caller must unmount the <img> while `failed`
 * (render the placeholder instead): the ref check reads the element as it is,
 * and a broken one kept on screen would mark the next src failed too.
 */
export function useImageFailed(src: string | null | undefined) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const onError = useCallback(() => {
    if (src) setFailedSrc(src);
  }, [src]);

  const ref = useCallback(
    (img: HTMLImageElement | null) => {
      if (img && src && img.complete && img.naturalWidth === 0) setFailedSrc(src);
    },
    [src],
  );

  return {
    failed: Boolean(src) && failedSrc === src,
    imgProps: { onError, ref },
  };
}

export default useImageFailed;
