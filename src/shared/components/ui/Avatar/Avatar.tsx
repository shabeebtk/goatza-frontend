import type { ReactNode } from "react";
import clsx from "clsx";
import ProBadge from "@/features/plans/components/ProBadge/ProBadge";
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

export default function Avatar({
  src,
  alt = "",
  initials,
  size = "md",
  online = false,
  pro = false,
  className = "",
}: AvatarProps) {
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
      {src ? (
        // Lazy + async so avatars deep in long lists don't fetch/decode until
        // near the viewport (harmless for above-the-fold avatars — they're in
        // view, so the browser loads them immediately anyway).
        <img
          src={src}
          alt={alt}
          className={styles.avatarImg}
          loading="lazy"
          decoding="async"
        />
      ) : (
        <span aria-label={alt}>{initials}</span>
      )}
      {online && <span className={styles.avatarBadge} aria-label="Online" />}
      {badgeSize && <ProBadge size={badgeSize} className={styles.avatarProBadge} />}
    </span>
  );
}
