"use client"

/**
 * The credits wallet: /settings/billing/credits for a person,
 * /organization/admin/[id]/billing/credits for a club. Any member of a club may
 * open it; buying and monthly credits are for whoever the server says
 * `can_manage` (a person always; a club member with billing.manage).
 *
 * Top to bottom: the balance (and what expires soon), what credits are for,
 * Pro's monthly credits, Buy credits (the packs), Monthly credits (autopay),
 * Your credits (the lots) and History (the ledger). While `credits_open` is off
 * it is one calm "coming soon" state with nothing to buy.
 *
 * Every number on it is the server's: the balance, the packs and their prices,
 * the plans, the lots, the history.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { Icon } from "@iconify/react"

import { BackHeader } from "@/shared/components/ui"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { OverlayPresence } from "@/shared/components/ui/Overlay"
import { useToast } from "@/shared/components/ui/Toast/Toast"

import { billingErrorSentence, billingHref, formatDay } from "../../../billing"
import { OPENING_PAYMENT_LABEL, useCheckout } from "../../../checkout/useCheckout"
import { formatRupees } from "../../../format"
import type { BillingAccount, BillingSubscription, ScheduledSubscription } from "../../../types"
import {
  BOOSTS_LINE,
  BOOSTS_SOON_LINE,
  CREDITS_GRACE_LINE,
  KIND_LABEL,
  OWNER_ONLY_CREDITS_LINE,
  PACKS_LAST_LINE,
  PAYMENT_RECEIVED_PENDING,
  SOURCE_LABEL,
  expiringLine,
  formatCredits,
  monthlyLine,
  packSplit,
  planLine,
  signedCredits,
  stopMonthlyMessage,
} from "../../credits"
import {
  useCancelMonthlyCredits,
  useCreditHistory,
  useWallet,
  useWalletPolling,
} from "../../hooks/useCredits"
import { usePackCheckout } from "../../usePackCheckout"
import type { CreditLot, CreditPack, CreditPlanOffer, CreditTransaction, Wallet } from "../../types"
import PaymentFailedSheet from "../PaymentFailedSheet/PaymentFailedSheet"
import styles from "./WalletPage.module.css"

export default function WalletPage({ account }: { account: BillingAccount }) {
  const polling = useWalletPolling()
  const wallet = useWallet(account, { refetchInterval: polling.refetchInterval })

  return (
    <div className={styles.page}>
      <BackHeader title="Credits" fallback={billingHref(account)} />
      {wallet.data ? (
        wallet.data.credits_open ? (
          <WalletBody account={account} wallet={wallet.data} onPending={polling.start} />
        ) : (
          <ClosedState balance={wallet.data.balance} />
        )
      ) : wallet.isError ? (
        <div className={styles.errorState} role="alert">
          <p className={styles.errorText}>Couldn&rsquo;t load your credits right now.</p>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => void wallet.refetch()}
          >
            Try again
          </button>
        </div>
      ) : (
        <WalletSkeleton />
      )}
    </div>
  )
}

function WalletSkeleton() {
  return (
    <div className={styles.skeleton} aria-busy="true" aria-label="Loading your credits">
      <div className={`${styles.bone} ${styles.boneHero}`} />
      <div className={`${styles.bone} ${styles.boneLine}`} />
      <div className={styles.boneGrid}>
        <div className={`${styles.bone} ${styles.boneCard}`} />
        <div className={`${styles.bone} ${styles.boneCard}`} />
      </div>
    </div>
  )
}

function ClosedState({ balance }: { balance: number }) {
  return (
    <section className={styles.closed} aria-labelledby="credits-closed-title">
      <span className={styles.closedMark} aria-hidden="true">
        <Icon icon="mdi:circle-multiple-outline" width={32} height={32} />
      </span>
      <h2 id="credits-closed-title" className={styles.closedTitle}>
        Credits are coming soon
      </h2>
      <p className={styles.closedText}>
        Credits will pay for boosts: promote your trials, posts, page or profile.
      </p>
      {balance > 0 && (
        <p className={styles.closedText}>
          You have {formatCredits(balance)} credits waiting.
        </p>
      )}
    </section>
  )
}

/* ── The open wallet ───────────────────────────────────────── */

function WalletBody({
  account,
  wallet,
  onPending,
}: {
  account: BillingAccount
  wallet: Wallet
  onPending: (fromBalance: number) => void
}) {
  const { show } = useToast()
  const [failure, setFailure] = useState<string | null>(null)

  // The balance when a payment went in: polling stops once it grows.
  const balanceRef = useRef(wallet.balance)
  useEffect(() => {
    balanceRef.current = wallet.balance
  }, [wallet.balance])
  const startPolling = useCallback(() => onPending(balanceRef.current), [onPending])
  const showFailure = useCallback((reason: string) => setFailure(reason), [])

  const packs = usePackCheckout(account, { onPending: startPolling, onFailed: showFailure })
  const autopay = useCheckout(account, {
    onDone: (answered) => {
      show({
        title: answered ? "Monthly credits are on" : PAYMENT_RECEIVED_PENDING,
        message: answered ? "Your first credits arrive in a moment." : undefined,
        variant: answered ? "success" : "info",
      })
      startPolling()
    },
    onFailed: showFailure,
  })
  const busy = packs.busy || autopay.busy

  return (
    <div className={styles.body}>
      <BalanceHeader wallet={wallet} />

      {wallet.monthly && (
        <p className={styles.monthlyLine}>
          <Icon icon="mdi:star-circle-outline" width={18} height={18} aria-hidden="true" />
          <span>{monthlyLine(wallet.monthly)}</span>
        </p>
      )}

      {wallet.packs.length > 0 && (
        <section className={styles.section} aria-labelledby="credits-buy">
          <h2 id="credits-buy" className={styles.sectionTitle}>
            Buy credits
          </h2>
          <ul className={styles.packs}>
            {wallet.packs.map((pack) => (
              <PackCard
                key={pack.key}
                pack={pack}
                canManage={wallet.can_manage}
                busy={busy}
                opening={packs.busyKey === pack.key}
                onBuy={() => void packs.buy(pack)}
              />
            ))}
          </ul>
          {!wallet.can_manage && <p className={styles.ownerOnly}>{OWNER_ONLY_CREDITS_LINE}</p>}
          <p className={styles.muted}>{PACKS_LAST_LINE}</p>
        </section>
      )}

      {(wallet.plans.length > 0 || wallet.subscription) && (
        <MonthlySection
          account={account}
          wallet={wallet}
          busy={busy}
          opening={autopay.busy}
          onSubscribe={(plan) => void autopay.start(plan.key, "month")}
          onResume={() => void autopay.startResume("credits")}
          onCancelError={(error) => show({ title: billingErrorSentence(error), variant: "error" })}
        />
      )}

      {wallet.lots.length > 0 && <LotsSection lots={wallet.lots} />}

      <HistorySection account={account} />

      <OverlayPresence>
        {failure !== null && (
          <PaymentFailedSheet reason={failure} onClose={() => setFailure(null)} />
        )}
      </OverlayPresence>
    </div>
  )
}

function BalanceHeader({ wallet }: { wallet: Wallet }) {
  const expiring = expiringLine(wallet)
  return (
    <section className={styles.hero} aria-labelledby="credits-balance">
      <p id="credits-balance" className={styles.heroEyebrow}>
        Your balance
      </p>
      <p className={styles.balance}>
        <span className={styles.balanceNumber}>{formatCredits(wallet.balance)}</span>
        <span className={styles.balanceUnit}>credits</span>
      </p>
      {expiring && (
        <p className={styles.expiring}>
          <Icon icon="mdi:clock-alert-outline" width={18} height={18} aria-hidden="true" />
          <span>{expiring}</span>
        </p>
      )}
      <p className={styles.heroNote}>
        {BOOSTS_LINE}
        {!wallet.boosts_open && ` ${BOOSTS_SOON_LINE}`}
      </p>
    </section>
  )
}

function PackCard({
  pack,
  canManage,
  busy,
  opening,
  onBuy,
}: {
  pack: CreditPack
  canManage: boolean
  busy: boolean
  opening: boolean
  onBuy: () => void
}) {
  const split = packSplit(pack)
  const titleId = `credits-pack-${pack.key}`
  return (
    <li className={styles.pack} aria-labelledby={titleId}>
      {pack.highlight && <span className={styles.chip}>{pack.highlight}</span>}
      <p id={titleId} className={styles.packTotal}>
        {formatCredits(pack.total)}
        <span className={styles.packUnit}> credits</span>
      </p>
      {split && <p className={styles.packSplit}>{split}</p>}
      <p className={styles.packPrice}>{formatRupees(pack.amount)}</p>
      {canManage && (
        <button
          type="button"
          className={styles.primaryButton}
          disabled={busy}
          aria-busy={opening}
          aria-label={opening ? OPENING_PAYMENT_LABEL : `Buy ${formatCredits(pack.total)} credits`}
          onClick={onBuy}
        >
          {opening ? OPENING_PAYMENT_LABEL : "Buy"}
        </button>
      )}
    </li>
  )
}

/* ── Monthly credits (autopay) ─────────────────────────────── */

function cancellable(sub: BillingSubscription): boolean {
  return !sub.cancel_at_period_end && ["authenticated", "active", "pending"].includes(sub.status)
}

function MonthlySection({
  account,
  wallet,
  busy,
  opening,
  onSubscribe,
  onResume,
  onCancelError,
}: {
  account: BillingAccount
  wallet: Wallet
  busy: boolean
  opening: boolean
  onSubscribe: (plan: CreditPlanOffer) => void
  onResume: () => void
  onCancelError: (error: unknown) => void
}) {
  const { show } = useToast()
  const cancel = useCancelMonthlyCredits(account)
  const [asking, setAsking] = useState(false)
  const sub = wallet.subscription
  const until = formatDay(sub?.current_period_end)

  const confirmStop = () => {
    setAsking(false)
    cancel.mutate(undefined, {
      onSuccess: () =>
        show({
          title: "Monthly credits stopped",
          message: until ? `No more will arrive after ${until}.` : undefined,
          variant: "success",
        }),
      onError: onCancelError,
    })
  }

  return (
    <section className={styles.section} aria-labelledby="credits-monthly">
      <h2 id="credits-monthly" className={styles.sectionTitle}>
        Monthly credits
      </h2>

      {sub ? (
        <SubscribedCard
          sub={sub}
          scheduled={wallet.scheduled}
          canManage={wallet.can_manage}
          busy={busy}
          opening={opening}
          cancelling={cancel.isPending}
          onCancel={() => setAsking(true)}
          onResume={onResume}
        />
      ) : (
        <ul className={styles.plans}>
          {wallet.plans.map((plan) => (
            <li key={plan.key} className={styles.planRow}>
              <span className={styles.planText}>{planLine(plan)}</span>
              {wallet.can_manage && (
                <button
                  type="button"
                  className={styles.outlineButton}
                  disabled={busy}
                  aria-busy={opening}
                  onClick={() => onSubscribe(plan)}
                >
                  {opening ? OPENING_PAYMENT_LABEL : "Subscribe"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!sub && !wallet.can_manage && wallet.plans.length > 0 && (
        <p className={styles.ownerOnly}>{OWNER_ONLY_CREDITS_LINE}</p>
      )}

      <ConfirmDialog
        open={asking}
        title="Stop monthly credits?"
        message={stopMonthlyMessage(until)}
        confirmLabel="Stop monthly credits"
        cancelLabel="Keep them"
        tone="danger"
        onConfirm={confirmStop}
        onCancel={() => setAsking(false)}
      />
    </section>
  )
}

function SubscribedCard({
  sub,
  scheduled,
  canManage,
  busy,
  opening,
  cancelling,
  onCancel,
  onResume,
}: {
  sub: BillingSubscription
  scheduled: ScheduledSubscription | null
  canManage: boolean
  busy: boolean
  opening: boolean
  cancelling: boolean
  onCancel: () => void
  onResume: () => void
}) {
  const ending = sub.cancel_at_period_end && !scheduled
  const status = sub.in_grace
    ? "Payment due · retrying"
    : ending
      ? `Stops on ${formatDay(sub.current_period_end)}. You won't be charged again.`
      : sub.next_charge_at
        ? `Next charge ${formatRupees(sub.amount)} on ${formatDay(sub.next_charge_at)}`
        : ""

  return (
    <div className={styles.subCard}>
      {sub.in_grace && (
        <p className={styles.grace} role="status">
          <Icon icon="mdi:alert-circle-outline" width={20} height={20} aria-hidden="true" />
          <span>{CREDITS_GRACE_LINE}</span>
        </p>
      )}
      <p className={styles.subName}>{sub.plan_name}</p>
      {status && <p className={styles.subStatus}>{status}</p>}
      {scheduled && (
        <p className={styles.subStatus}>
          Starts again on {formatDay(scheduled.starts_at)} ({formatRupees(scheduled.amount)})
        </p>
      )}
      {sub.method_detail && <p className={styles.subMethod}>{sub.method_detail}</p>}

      {canManage && ending && (
        <button
          type="button"
          className={styles.primaryButton}
          disabled={busy}
          aria-busy={opening}
          onClick={onResume}
        >
          {opening ? OPENING_PAYMENT_LABEL : "Resume"}
        </button>
      )}
      {canManage && cancellable(sub) && (
        <button
          type="button"
          className={styles.cancelButton}
          disabled={cancelling}
          onClick={onCancel}
        >
          {cancelling ? "Stopping…" : "Cancel"}
        </button>
      )}
    </div>
  )
}

/* ── Your credits ──────────────────────────────────────────── */

function LotsSection({ lots }: { lots: CreditLot[] }) {
  return (
    <section className={styles.section} aria-labelledby="credits-lots">
      <h2 id="credits-lots" className={styles.sectionTitle}>
        Your credits
      </h2>
      <ul className={styles.list}>
        {lots.map((lot) => (
          <li key={lot.id} className={styles.lotRow}>
            <span className={styles.rowMain}>
              <span className={styles.rowTitle}>{SOURCE_LABEL[lot.source]}</span>
              <span className={styles.rowMeta}>
                {formatCredits(lot.credits_remaining)} left of {formatCredits(lot.credits_total)}
              </span>
            </span>
            <span className={styles.rowSide}>Expires {formatDay(lot.expires_at)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ── History ───────────────────────────────────────────────── */

function HistoryRow({ row }: { row: CreditTransaction }) {
  const added = row.amount > 0
  return (
    <li className={styles.historyRow}>
      <span className={styles.rowMain}>
        <span className={styles.rowTitle}>{row.reason || KIND_LABEL[row.kind]}</span>
        <span className={styles.rowMeta}>
          {KIND_LABEL[row.kind]} · {formatDay(row.created_at)}
        </span>
      </span>
      <span className={styles.rowSide}>
        <span className={`${styles.amount} ${added ? styles.amountAdded : ""}`}>
          {signedCredits(row.amount)}
        </span>
        <span className={styles.rowMeta}>Balance {formatCredits(row.balance_after)}</span>
      </span>
    </li>
  )
}

function HistorySection({ account }: { account: BillingAccount }) {
  const history = useCreditHistory(account)
  const rows = history.data?.pages.flatMap((page) => page.results) ?? []
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isError } = history

  // The list grows as its end comes into view; the button is the same, by hand.
  const [sentinel, setSentinel] = useState<HTMLElement | null>(null)
  const live = useRef({ ready: false, fetchNextPage })
  useEffect(() => {
    live.current = {
      ready: Boolean(hasNextPage) && !isFetchingNextPage && !isError,
      fetchNextPage,
    }
  })
  useEffect(() => {
    if (!sentinel || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && live.current.ready) {
          void live.current.fetchNextPage({ cancelRefetch: false })
        }
      },
      { rootMargin: "0px 0px 400px 0px" }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [sentinel])

  if (history.isPending) return null

  return (
    <section className={styles.section} aria-labelledby="credits-history">
      <h2 id="credits-history" className={styles.sectionTitle}>
        History
      </h2>
      {rows.length === 0 ? (
        <p className={styles.muted}>
          {history.isError && !history.data
            ? "Couldn't load your history right now."
            : "Nothing here yet. Credits you get and spend show up here."}
        </p>
      ) : (
        <ul className={styles.list}>
          {rows.map((row) => (
            <HistoryRow key={row.id} row={row} />
          ))}
        </ul>
      )}
      {hasNextPage && (
        <>
          <span ref={setSentinel} className={styles.sentinel} aria-hidden="true" />
          <button
            type="button"
            className={styles.secondaryButton}
            disabled={isFetchingNextPage}
            onClick={() => void fetchNextPage({ cancelRefetch: false })}
          >
            {isFetchingNextPage ? "Loading…" : "Load more"}
          </button>
        </>
      )}
    </section>
  )
}
