"use client"

/**
 * "Show your season on your profile?", once. The server says when
 * (`should_prompt_showcase`), and either answer is the last time it asks.
 */

import { useMatchDiarySettings, useUpdateMatchDiarySettings } from "../../hooks/useMatchDiary"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import styles from "./ShowcasePrompt.module.css"

export default function ShowcasePrompt() {
    const { data: settings } = useMatchDiarySettings()
    const update = useUpdateMatchDiarySettings()
    const toast = useToast()

    if (!settings?.should_prompt_showcase) return null

    const showIt = () =>
        update.mutate(
            { showcase_summary: true },
            {
                onSuccess: () =>
                    toast.show({ title: "Your season is on your profile", variant: "success" }),
            }
        )

    return (
        <section className={styles.card} aria-labelledby="showcase-prompt-title">
            <div className={styles.text}>
                <h2 id="showcase-prompt-title" className={styles.title}>
                    Show your season on your profile?
                </h2>
                <p className={styles.body}>
                    Coaches see your totals and highlights. Your matches and notes stay private.
                </p>
            </div>
            <div className={styles.actions}>
                <button type="button" className={styles.yes} onClick={showIt}>
                    Show it
                </button>
                <button
                    type="button"
                    className={styles.no}
                    onClick={() => update.mutate({ dismiss_showcase_prompt: true })}
                >
                    Not now
                </button>
            </div>
        </section>
    )
}
