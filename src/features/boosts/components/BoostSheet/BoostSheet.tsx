"use client"

/**
 * The Boost sheet: what is being boosted (and how it will look, labelled
 * Promoted), for how long, who sees it, about how many people that is, and
 * the price against the balance. Bottom sheet on a phone, dialog from 768px;
 * the one scroll lock, one history entry (back closes it), focus kept inside,
 * Escape closes. Drawn by BoostSheetGate; mounted only while open.
 *
 * What the server says decides: the estimate's `eligible` + `reason`, the
 * price, the balance, and every refusal's sentence.
 */

import { useEffect, useId, useMemo, useRef, useState } from "react"
import { Icon } from "@iconify/react"
import { useQueryClient } from "@tanstack/react-query"

import { useFocusTrap } from "@/features/onboarding/hooks/useFocusTrap"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import { BackdropTransition, SheetTransition } from "@/shared/components/ui/Overlay"
import Portal from "@/shared/components/ui/Portal/Portal"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { useBackToClose } from "@/shared/hooks/useBackToClose"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"

import {
  BOOST_DAYS,
  DEFAULT_DAYS,
  DEFAULT_RADIUS_KM,
  FIXED_WHO_LINE,
  RANKING_LINE,
  WHO_CHOICES,
  WHO_DEFAULT,
  boostErrorCode,
  boostErrorSentence,
  daysLabel,
  estimateLine,
  noMatchLine,
  formatCount,
  radiusLabel,
  shortLine,
  shortfallOf,
  sportSwitchLabel,
  walletHref,
} from "../../boosts"
import {
  boostKeys,
  useBoostAvailability,
  useBoostEstimate,
  useStartBoost,
} from "../../hooks/useBoosts"
import type { BoostDays, BoostSheetRequest, BoostWho } from "../../types"
import PromotedLabel from "../PromotedLabel/PromotedLabel"
import styles from "./BoostSheet.module.css"

const FALLBACK_RADII = [25, 50, 100, 250]

export default function BoostSheet({
  request,
  onClose,
}: {
  request: BoostSheetRequest
  onClose: () => void
}) {
  const { targetType, targetId, account, preview } = request
  useBodyScrollLock(true)
  const { requestClose, navigateAway } = useBackToClose(onClose)
  const sheetRef = useRef<HTMLDivElement>(null)
  useFocusTrap(sheetRef, true)
  const titleId = useId()
  const toast = useToast()
  const queryClient = useQueryClient()

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      event.stopPropagation()
      requestClose()
    }
    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [requestClose])

  const { data: availability } = useBoostAvailability(account)

  const [days, setDays] = useState<BoostDays>(DEFAULT_DAYS)
  const [radius, setRadius] = useState(DEFAULT_RADIUS_KM)
  const [sameSport, setSameSport] = useState(true)
  const [who, setWho] = useState<BoostWho>(WHO_DEFAULT[targetType])
  const [error, setError] = useState<string | null>(null)
  const [shortfall, setShortfall] = useState<{ balance: number; needed: number } | null>(null)

  const whoChoices = WHO_CHOICES[targetType]
  const params = useMemo(
    () => ({
      target_type: targetType,
      target_id: targetId,
      radius_km: radius,
      // A trial is always shown to players of its own sport.
      same_sport: targetType === "trial" ? true : sameSport,
      ...(whoChoices ? { who } : {}),
    }),
    [targetType, targetId, radius, sameSport, who, whoChoices]
  )

  const estimate = useBoostEstimate(account, params)
  const start = useStartBoost(account)

  const prices = estimate.data?.price ?? availability?.prices?.[targetType]
  const price = prices?.[String(days) as "3" | "7" | "14"]
  const balance = shortfall?.balance ?? estimate.data?.balance ?? availability?.balance ?? 0
  const short = price != null && balance < price
  const notEligible = estimate.data ? !estimate.data.eligible : false
  const radii = availability?.radius_choices?.length ? availability.radius_choices : FALLBACK_RADII
  const sportName = estimate.data?.sport_name

  const change = (apply: () => void) => {
    setError(null)
    apply()
  }

  const onStart = () => {
    if (price == null || start.isPending) return
    setError(null)
    start.mutate(
      { ...params, days },
      {
        onSuccess: () => {
          toast.show({ title: `Boosted for ${days} days`, variant: "success" })
          requestClose()
        },
        onError: (err) => {
          const numbers = shortfallOf(err)
          if (numbers) {
            setShortfall(numbers)
            return
          }
          setError(boostErrorSentence(err))
          if (boostErrorCode(err) === "already_boosted") {
            void queryClient.invalidateQueries({
              queryKey: boostKeys.forTarget(account, targetType, targetId),
            })
          }
        },
      }
    )
  }

  const startDisabled =
    price == null || !estimate.data || notEligible || start.isPending

  return (
    <Portal>
      <BackdropTransition
        className={styles.backdrop}
        onClick={(event) => {
          if (event.target === event.currentTarget) requestClose()
        }}
      >
        <SheetTransition
          modalFrom={768}
          ref={sheetRef}
          className={styles.sheet}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
        >
          <div className={styles.handle} aria-hidden="true" />
          <header className={styles.header}>
            <h2 id={titleId} className={styles.title}>
              Boost
            </h2>
            <button
              type="button"
              className={styles.close}
              onClick={requestClose}
              aria-label="Close"
            >
              <Icon icon="mdi:close" width={22} height={22} />
            </button>
          </header>

          <div className={styles.scroll}>
            {/* What is being boosted, as it will look. */}
            <div className={styles.preview}>
              <Avatar
                src={preview.image || undefined}
                initials={preview.name.slice(0, 2).toUpperCase()}
                size="md"
              />
              <div className={styles.previewText}>
                <span className={styles.previewName}>{preview.name}</span>
                {preview.subtitle && (
                  <span className={styles.previewSubtitle}>{preview.subtitle}</span>
                )}
              </div>
              <PromotedLabel />
            </div>

            <section className={styles.block} aria-labelledby={`${titleId}-days`}>
              <h3 id={`${titleId}-days`} className={styles.blockTitle}>
                How long
              </h3>
              <div className={styles.chips} role="radiogroup" aria-labelledby={`${titleId}-days`}>
                {BOOST_DAYS.map((option) => {
                  const credits = prices?.[String(option) as "3" | "7" | "14"]
                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={days === option}
                      className={`${styles.chip} ${styles.dayChip} ${days === option ? styles.chipOn : ""}`}
                      onClick={() => change(() => setDays(option))}
                    >
                      <span className={styles.chipMain}>{daysLabel(option)}</span>
                      {credits != null && (
                        <span className={styles.chipSub}>{formatCount(credits)} credits</span>
                      )}
                    </button>
                  )
                })}
              </div>
            </section>

            <section className={styles.block} aria-labelledby={`${titleId}-who`}>
              <h3 id={`${titleId}-who`} className={styles.blockTitle}>
                Who sees it
              </h3>
              <div className={styles.chips} role="radiogroup" aria-label="Distance">
                {radii.map((km) => (
                  <button
                    key={km}
                    type="button"
                    role="radio"
                    aria-checked={radius === km}
                    className={`${styles.chip} ${radius === km ? styles.chipOn : ""}`}
                    onClick={() => change(() => setRadius(km))}
                  >
                    {radiusLabel(km)}
                  </button>
                ))}
              </div>

              {targetType !== "trial" && sportName && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={sameSport}
                  className={styles.switchRow}
                  onClick={() => change(() => setSameSport((on) => !on))}
                >
                  <span>{sportSwitchLabel(sportName)}</span>
                  <span className={`${styles.track} ${sameSport ? styles.trackOn : ""}`} aria-hidden="true">
                    <span className={styles.thumb} />
                  </span>
                </button>
              )}

              {whoChoices ? (
                <div className={styles.chips} role="radiogroup" aria-label="Who">
                  {whoChoices.map((choice) => (
                    <button
                      key={choice.value}
                      type="button"
                      role="radio"
                      aria-checked={who === choice.value}
                      className={`${styles.chip} ${who === choice.value ? styles.chipOn : ""}`}
                      onClick={() => change(() => setWho(choice.value))}
                    >
                      {choice.label}
                    </button>
                  ))}
                </div>
              ) : (
                <p className={styles.fixedLine}>
                  <Icon icon="mdi:account-group-outline" width={18} height={18} aria-hidden="true" />
                  {FIXED_WHO_LINE[targetType]}
                </p>
              )}
            </section>

            <div className={styles.estimate} aria-live="polite">
              {!estimate.data ? (
                <span className={styles.estimateLoading}>Working out who that reaches…</span>
              ) : notEligible ? (
                <p className={styles.reason} role="alert">
                  <Icon icon="mdi:information-outline" width={18} height={18} aria-hidden="true" />
                  {estimate.data.reason}
                </p>
              ) : estimate.data.people === 0 ? (
                // Counted right now and can grow: a note, never a block.
                <p className={styles.noMatch} role="status">
                  <Icon icon="mdi:alert-outline" width={18} height={18} aria-hidden="true" />
                  {noMatchLine(targetType)}
                </p>
              ) : (
                <p className={styles.estimateLine}>
                  <Icon icon="mdi:account-multiple-outline" width={18} height={18} aria-hidden="true" />
                  {estimateLine(estimate.data.people, estimate.data.center_label)}
                </p>
              )}
            </div>

            <p className={styles.rankingLine}>{RANKING_LINE}</p>

            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
          </div>

          <footer className={styles.footer}>
            <span className={styles.balance}>Balance {formatCount(balance)}</span>
            {short && price != null ? (
              <div className={styles.shortWrap}>
                <span className={styles.shortLine}>
                  {shortLine(shortfall && shortfall.needed >= price ? shortfall.needed : price, balance)}
                </span>
                <a
                  className={styles.primary}
                  href={walletHref(account)}
                  onClick={(event) => {
                    event.preventDefault()
                    navigateAway(walletHref(account))
                  }}
                >
                  Get credits
                </a>
              </div>
            ) : (
              <button
                type="button"
                className={styles.primary}
                disabled={startDisabled}
                onClick={onStart}
              >
                {start.isPending
                  ? "Boosting…"
                  : price != null
                    ? `Boost for ${formatCount(price)} credits`
                    : "Boost"}
              </button>
            )}
          </footer>
        </SheetTransition>
      </BackdropTransition>
    </Portal>
  )
}
