"use client"

/**
 * Settings → Sports CV → Design.
 *
 * Three designs, drawn here with CSS rather than shown as screenshots (a
 * screenshot goes stale the first time the CV changes), and the "Made with
 * Goatza" mark.
 *
 * ── Stored vs shown ───────────────────────────────────────────
 *
 * The server keeps what the owner CHOSE (`design`, `show_branding`) and says
 * what the CV SHOWS (`effective_*`). They differ only while designs are locked
 * (no person.cv_designs, typically after a downgrade): the CV is classic with
 * the mark, and the choice waits for Pro. So the picker shows what the CV
 * shows, and one line says what is waiting.
 *
 * ── Locked ────────────────────────────────────────────────────
 *
 * Pitch, Minimal and turning the mark off open the upgrade sheet and send
 * NOTHING: the server would refuse them, and a request that can only fail is a
 * flicker and an error toast. Classic and the mark on are always allowed.
 */

import { useId } from "react"
import { Icon } from "@iconify/react"

import { useEntitlements } from "@/features/plans/hooks/usePlans"
import { openUpgradeForKey } from "@/features/plans/store/upgradeSheet.store"
import ProBadge from "@/features/plans/components/ProBadge/ProBadge"
import { useAuthStore } from "@/store/auth.store"
import {
  CV_DESIGN_LABELS,
  CV_DESIGNS,
  CV_DESIGNS_FEATURE,
  cvDesignOf,
  type CVDesign,
  type CVSettings,
  type CVSettingsPatch,
} from "../../services/cv.api"
import styles from "./CVDesignSection.module.css"

const DESIGN_HINTS: Record<CVDesign, string> = {
  classic: "Clean and light",
  pitch: "Bold dark header",
  minimal: "Black and white",
}

export function lockedDesignLine(stored: CVDesign): string | null {
  if (stored === "classic") return null
  return `Your ${CV_DESIGN_LABELS[stored]} design comes back with Pro. Your CV shows Classic for now.`
}

export default function CVDesignSection({
  settings,
  busy,
  onPatch,
}: {
  /** Undefined while the first fetch is in flight: shown, not yet usable. */
  settings: CVSettings | undefined
  busy: boolean
  onPatch: (patch: CVSettingsPatch) => void
}) {
  const { data: entitlements } = useEntitlements()
  const userId = useAuthStore((s) => s.user?.id ?? "")
  const brandingLabelId = useId()
  const brandingDescId = useId()

  // An older payload without the field is treated as locked: the upgrade
  // sheet is a better answer than a request the server cannot understand.
  const locked = settings ? settings.designs_locked !== false : true
  const stored = cvDesignOf(settings?.design)
  const shown = locked ? cvDesignOf(settings?.effective_design) : stored
  const brandingShown = locked
    ? settings?.effective_show_branding ?? true
    : settings?.show_branding ?? true
  const ready = Boolean(settings)

  const openUpgrade = () =>
    openUpgradeForKey(CV_DESIGNS_FEATURE, entitlements, {
      name: "CV designs",
      message: "The Pitch and Minimal designs, and a CV without the Goatza mark, come with Pro.",
      account: { type: "person", id: userId },
    })

  const choose = (design: CVDesign) => {
    if (!ready || design === shown) return
    if (locked && design !== "classic") {
      openUpgrade()
      return
    }
    onPatch({ design })
  }

  const toggleBranding = () => {
    if (!ready) return
    const next = !brandingShown
    if (locked && !next) {
      openUpgrade()
      return
    }
    onPatch({ show_branding: next })
  }

  const waiting = locked && ready ? lockedDesignLine(stored) : null

  return (
    <section className={styles.section} aria-labelledby="cv-design-title">
      <h2 id="cv-design-title" className={styles.title}>
        Design
      </h2>

      <div className={styles.designs} role="radiogroup" aria-label="CV design">
        {CV_DESIGNS.map((design) => {
          const selected = design === shown
          const pro = locked && design !== "classic"
          return (
            <button
              key={design}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={!ready}
              className={`${styles.design} ${selected ? styles.designSelected : ""}`}
              onClick={() => choose(design)}
            >
              <span
                className={`${styles.preview} ${styles[`preview_${design}`]}`}
                aria-hidden="true"
              >
                <span className={styles.pvBand}>
                  <span className={styles.pvAvatar} />
                  <span className={styles.pvLines}>
                    <span className={styles.pvName} />
                    <span className={styles.pvLine} />
                  </span>
                </span>
                <span className={styles.pvChips}>
                  <span className={styles.pvChip} />
                  <span className={styles.pvChip} />
                </span>
                <span className={styles.pvRule} />
                <span className={styles.pvLine} />
                <span className={`${styles.pvLine} ${styles.pvLineShort}`} />
              </span>

              <span className={styles.designText}>
                <span className={styles.designName}>
                  {CV_DESIGN_LABELS[design]}
                  {pro && <ProBadge size="sm" />}
                </span>
                <span className={styles.designHint}>{DESIGN_HINTS[design]}</span>
              </span>

              {selected && (
                <span className={styles.check} aria-hidden="true">
                  <Icon icon="mdi:check" width={14} height={14} />
                </span>
              )}
            </button>
          )
        })}
      </div>

      {waiting && (
        <p className={styles.waiting} role="note">
          <Icon icon="mdi:information-outline" width={16} height={16} aria-hidden="true" />
          <span>{waiting}</span>
        </p>
      )}

      <div className={styles.row}>
        <span className={styles.rowIcon} aria-hidden="true">
          <Icon icon="mdi:tag-outline" width={20} height={20} />
        </span>
        <span className={styles.rowText}>
          <span className={styles.rowLabel} id={brandingLabelId}>
            Show &lsquo;Made with Goatza&rsquo;
            {locked && <ProBadge size="sm" />}
          </span>
          <span className={styles.rowDescription} id={brandingDescId}>
            A small line at the foot of your CV
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={brandingShown}
          aria-labelledby={brandingLabelId}
          aria-describedby={brandingDescId}
          disabled={!ready}
          onClick={toggleBranding}
          className={`${styles.switch} ${brandingShown ? styles.switchOn : ""} ${
            busy ? styles.switchBusy : ""
          }`}
        >
          <span className={styles.switchKnob} aria-hidden="true" />
        </button>
      </div>
    </section>
  )
}
