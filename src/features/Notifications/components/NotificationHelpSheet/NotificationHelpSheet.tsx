"use client"

import { useMemo } from "react"

import { currentPlatform, isStandalone } from "@/core/pwa/platform"
import InstallSheet from "@/features/install/components/InstallSheet/InstallSheet"
import { INSTALL_PATH } from "@/features/install/installLinks"
import { Button } from "@/shared/components/ui"
import { helpSectionsFor } from "../../notificationHelp"
import styles from "./NotificationHelpSheet.module.css"

/**
 * "How to turn on notifications", for a browser that has blocked them. It
 * replaces a native alert(): unstyled, blocking, and listing Chrome, Safari and
 * Firefox steps to a phone that runs one of them. This device's steps come
 * first; the rest stay below for when the guess is wrong. Mount it only while
 * open — it reads the user agent, so it is client only.
 *
 * Stands on InstallSheet, the app's bottom sheet / dialog, for its scroll lock
 * and back-to-close.
 */
export default function NotificationHelpSheet({ onClose }: { onClose: () => void }) {
  const sections = useMemo(() => helpSectionsFor(currentPlatform(), isStandalone()), [])

  return (
    <InstallSheet
      title="Turn on notifications"
      onClose={onClose}
      footer={(close) => (
        <Button variant="primary" fullWidth onClick={close}>
          Got it
        </Button>
      )}
    >
      {(_close, navigateAway) => (
        <div className={styles.body}>
          <p className={styles.intro}>
            Your browser is blocking Goatza&apos;s notifications, so only you can turn them back on.
          </p>
          {sections.map((section, index) => (
            <section
              key={section.platform}
              className={styles.section}
              data-first={index === 0 ? "" : undefined}
              aria-labelledby={`notif-help-${section.platform}`}
            >
              <h3 id={`notif-help-${section.platform}`} className={styles.sectionTitle}>
                {section.title}
                {index === 0 && <span className={styles.thisDevice}>This device</span>}
              </h3>
              <ol className={styles.steps}>
                {section.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              {section.installLink && (
                <button type="button" className={styles.installLink} onClick={() => navigateAway(INSTALL_PATH)}>
                  How to install Goatza
                </button>
              )}
            </section>
          ))}
        </div>
      )}
    </InstallSheet>
  )
}
