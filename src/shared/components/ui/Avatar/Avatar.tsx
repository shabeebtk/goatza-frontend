"use client";

import type { ReactNode } from "react";
import clsx from "clsx";
import { Icon } from "@iconify/react";
import ProBadge from "@/features/plans/components/ProBadge/ProBadge";
import { useImageFailed } from "@/shared/hooks/useImageFailed";
import styles from "./Avatar.module.css";

interface AvatarProps {
  src?: string;
  alt?: string;
  /** Two letters as a rule, or a glyph for an identity that has no name to use. */
  initials?: ReactNode;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  online?: boolean;
  /**
   * The Goatza Pro badge at the bottom of the circle. Only on the places listed
   * in CLAUDE.md ("Organization verified badge"); nothing is drawn at xs, where
   * it could not be read.
   */
  pro?: boolean;
  className?: string;
}

function hasInitials(initials: ReactNode): boolean {
  if (initials === null || initials === undefined || initials === false) return false;
  if (typeof initials === "string") return initials.trim() !== "";
  return true;
}

export default function Avatar({
  src,
  alt = "",
  initials,
  size = "md",
  online = false,
  pro = false,
  className = "",
}: AvatarProps) {
  // A photo that fails (deleted file, expired link) takes the no-photo branch,
  // so the circle shows initials, never the broken-image icon or spilled alt
  // text. See useImageFailed for the before-hydration case.
  const { failed, imgProps } = useImageFailed(src);

  const sizeMap: Record<string, string> = {
    xs: styles.avatarXs,
    sm: styles.avatarSm,
    md: styles.avatarMd,
    lg: styles.avatarLg,
    xl: styles.avatarXl,
  };

  const badgeSize = pro && size !== "xs" ? size : null;

  return (
    <span
      className={clsx(styles.avatar, sizeMap[size], badgeSize && styles.avatarPro, className)}
    >
      {src && !failed ? (
        // Lazy + async so avatars deep in long lists don't fetch/decode until
        // near the viewport (harmless for above-the-fold avatars — they're in
        // view, so the browser loads them immediately anyway).
        <img
          src={src}
          alt={alt}
          className={styles.avatarImg}
          loading="lazy"
          decoding="async"
          {...imgProps}
        />
      ) : (
        <span aria-label={alt}>
          {hasInitials(initials) ? (
            initials
          ) : (
            // No name to take letters from: a neutral person, not an empty circle.
            <Icon icon="mdi:account" className={styles.avatarGlyph} aria-hidden="true" />
          )}
        </span>
      )}
      {online && <span className={styles.avatarBadge} aria-label="Online" />}
      {badgeSize && <ProBadge size={badgeSize} className={styles.avatarProBadge} />}
    </span>
  );
}
