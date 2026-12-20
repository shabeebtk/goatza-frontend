"use client"

/**
 * The match's photos: thumbnails in a row, an "Add" tile while the plan has
 * room, and the plan's sentence once it hasn't.
 */

import { useRef } from "react"
import { Icon } from "@iconify/react"

import type { MatchFeatures } from "../../hooks/useMatchFeatures"
import { FieldError } from "./fields"
import type { MatchPhotos } from "./useMatchPhotos"
import styles from "./MatchEntrySheet.module.css"

export default function MatchPhotosField({
    photos,
    features,
    disabled,
}: {
    photos: MatchPhotos
    features: MatchFeatures
    disabled: boolean
}) {
    const inputRef = useRef<HTMLInputElement | null>(null)
    const { photoLimit } = features
    const { message, canUpgrade } = features.of("photos")
    const count = photos.items.length
    const full = count >= photoLimit
    const problem = photos.error ?? photos.items.find((item) => item.error)?.error

    return (
        <div className={styles.field}>
            <span className={styles.fieldLabel}>
                Photos
                <span className={styles.fieldOptional}>
                    {count} of {photoLimit}
                </span>
            </span>

            <ul className={styles.photoGrid}>
                {photos.items.map((item, index) => (
                    <li key={item.key} className={styles.photoTile}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={item.previewUrl} alt={`Photo ${index + 1}`} />
                        {item.status === "uploading" && (
                            <span className={styles.photoVeil}>
                                <span className={styles.miniSpinner} aria-hidden="true" />
                            </span>
                        )}
                        {item.status === "failed" && (
                            <button
                                type="button"
                                className={styles.photoVeil}
                                disabled={disabled}
                                onClick={() => photos.retry(item.key)}
                                aria-label={`Photo ${index + 1} didn't upload. Try again`}
                            >
                                <Icon icon="mdi:refresh" width={20} height={20} aria-hidden="true" />
                            </button>
                        )}
                        <button
                            type="button"
                            className={styles.photoRemove}
                            disabled={disabled}
                            onClick={() => photos.remove(item.key)}
                            aria-label={`Remove photo ${index + 1}`}
                        >
                            <Icon icon="mdi:close" width={14} height={14} aria-hidden="true" />
                        </button>
                    </li>
                ))}
                {!full && (
                    <li>
                        <button
                            type="button"
                            className={styles.photoAdd}
                            disabled={disabled}
                            onClick={() => inputRef.current?.click()}
                            aria-label="Add a photo"
                        >
                            <Icon
                                icon="mdi:camera-plus-outline"
                                width={20}
                                height={20}
                                aria-hidden="true"
                            />
                            Add
                        </button>
                    </li>
                )}
            </ul>

            <input
                ref={inputRef}
                type="file"
                accept="image/*"
                multiple={photoLimit - count > 1}
                className={styles.fileInput}
                aria-label="Choose photos"
                onChange={(event) => {
                    const picked = Array.from(event.target.files ?? [])
                    // Cleared first so picking the same file twice still fires.
                    event.target.value = ""
                    if (picked.length > 0) photos.pick(picked)
                }}
            />

            {full && (
                <p className={styles.fieldHint}>
                    {message}{" "}
                    {canUpgrade && (
                        <button
                            type="button"
                            className={styles.inlineLink}
                            onClick={() => features.openUpgrade("photos")}
                        >
                            Upgrade
                        </button>
                    )}
                </p>
            )}
            {problem && <FieldError>{problem}</FieldError>}
        </div>
    )
}
