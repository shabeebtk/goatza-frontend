/**
 * The Sports CV — a player profile card, assembled from data the player
 * already has.
 *
 * A SERVER component. Nothing on it depends on who is reading, and the two
 * things that matter most about it — that a crawler and a print dialog both
 * see the finished page — are exactly what server rendering gives for free.
 * The interactive parts are client islands: the action row with its Contact
 * sheet (CVActions) and the highlights grid that opens the player
 * (CVHighlightsGrid).
 *
 * The same component is what Settings → Sports CV → Preview renders
 * (CVPreviewSheet), fed by the same anonymous read, so the preview cannot show
 * anything a visitor would not.
 *
 * ── Layout ────────────────────────────────────────────────────
 *
 * Hero (CVHero) → Sport details → Career → Achievements → Highlights → Footer:
 * identity first, then what they play, where they have played it and what
 * they have won (spec §2.5). Every section below the hero is a card with a
 * small heading (CVSections). One column on every width — the same column is
 * what prints, and a layout that reflowed into columns on a desktop would
 * print as something nobody laid out.
 *
 * ── Absent vs empty ───────────────────────────────────────────
 *
 * A section key missing from the payload means the owner switched it off, and
 * the server never sent the data at all — there is nothing here to hide. A key
 * present but empty means they have none yet, which renders nothing either. The
 * distinction is invisible on the page and load-bearing in the payload: an
 * empty list would still sit in the page source for anyone who opened View
 * Source, and that is not privacy.
 *
 * ── Designs ───────────────────────────────────────────────────
 *
 * `data-design` on the article picks the look (classic, pitch, minimal); the
 * variants live in the stylesheet and Classic is the base. The value arrives
 * already resolved against the owner's plan, so this file never asks about
 * Pro. "Made with Goatza" shows only when the payload says so; the print-only
 * URL line always prints.
 *
 * ── Verified marks ────────────────────────────────────────────
 *
 * Imported from CareerEntryCard and AchievementCard rather than rebuilt. There
 * are exactly two verification badges in this app and the CV uses both of them,
 * so the CV cannot drift from the profile it is a summary of.
 */

import Link from "next/link"

import { cvDesignOf, type PublicCV } from "../../services/cv.api"
import CVActions from "./CVActions"
import CVHero from "./CVHero"
import CVHighlightsGrid from "./CVHighlightsGrid"
import {
  CVAchievements,
  CVCareerTimeline,
  CVSeasonBlock,
  CVSection,
  CVSportDetails,
} from "./CVSections"
import styles from "./PublicCVView.module.css"

/**
 * What a visitor sees when a CV URL has no public view.
 *
 * Says nothing about WHY, the same rule the backend follows by answering one
 * 404 for all of: CV disabled, profile private, not a player, no such username.
 * Naming the reason would confirm the account exists, which is what the toggle
 * was turned off to prevent.
 *
 * Unlike the public PROFILE page there is no signed-in fallback to offer: the
 * CV has no authenticated twin, so a missing CV is missing for everybody. The
 * profile link is still worth offering — it may well be public.
 */
function CVUnavailable({ username }: { username: string }) {
  return (
    <div className={styles.unavailable}>
      <span className={styles.unavailableMark} aria-hidden="true">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm-1 7V3.5L18.5 9zM8 13h8v2H8zm0 4h5v2H8z" />
        </svg>
      </span>

      <h1 className={styles.unavailableTitle}>This CV isn&apos;t available</h1>
      <p className={styles.unavailableText}>
        The link may be wrong, or this CV may not be public.
      </p>

      <Link href={`/profile/${username}`} className={styles.unavailableLink}>
        Try the profile instead
      </Link>
    </div>
  )
}

// ── View ──────────────────────────────────────────────────────

export default function PublicCVView({
  username,
  cv,
  url,
}: {
  username: string
  cv: PublicCV | null
  /** The absolute CV URL — copied, QR-encoded, and printed in the footer. */
  url: string
}) {
  if (!cv) return <CVUnavailable username={username} />

  const { profile } = cv
  const displayName = profile.name || profile.username
  // An older cached payload without either key is classic with the mark.
  const design = cvDesignOf(cv.design)
  const showBranding = cv.show_branding !== false
  const primarySport = profile.primary_sport

  // The positions that belong to the sport this CV is about. A player who also
  // logs cricket must not get a wicket-keeper chip on a football CV.
  const positions = primarySport
    ? profile.positions.filter((p) => p.sport === primarySport.sport)
    : profile.positions

  return (
    <article className={styles.sheet} data-design={design}>
      <CVHero
        profile={profile}
        displayName={displayName}
        positions={positions}
        // Phone only, and only when the owner switched it on. There is no
        // email anywhere on the CV and no toggle that produces one.
        phone={cv.contact?.phone ?? null}
      >
        <CVActions url={url} name={displayName} phone={cv.contact?.phone ?? null} />
      </CVHero>

      {primarySport && (
        <CVSportDetails primarySport={primarySport} positions={positions} />
      )}

      {cv.season && <CVSeasonBlock season={cv.season} />}

      {cv.career && cv.career.length > 0 && (
        <CVCareerTimeline entries={cv.career} />
      )}

      {cv.achievements && cv.achievements.length > 0 && (
        <CVAchievements achievements={cv.achievements} />
      )}

      {cv.highlights && cv.highlights.length > 0 && (
        <CVSection title="Highlights" icon="mdi:play-circle-outline">
          <CVHighlightsGrid clips={cv.highlights} name={displayName} />
        </CVSection>
      )}

      {/* ── Footer ── */}
      <footer className={styles.footer}>
        <Link href={`/profile/${profile.username}`} className={styles.footerLink}>
          View full profile on Goatza
        </Link>
        {showBranding && <p className={styles.footerMark}>Made with Goatza</p>}
        {/* Screen-hidden, print-only: a printed sheet has no clickable link, so
            the URL has to be readable as text or the page is a dead end. */}
        <p className={styles.printUrl}>{url}</p>
      </footer>
    </article>
  )
}
