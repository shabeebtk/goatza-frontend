"use client"

/**
 * OrgVerificationsPage — the acting organization's review queue.
 *
 * TWO DOMAINS, ONE SCREEN. The page owns the title and a Career / Achievements
 * tab; each domain then renders its own Requests / History tabs and list below.
 * They are separate queues against separate endpoints and the row shapes differ
 * (a career reviewer reads dates and positions, an achievement reviewer reads a
 * proof image), so this is a tab rather than a merged list.
 *
 * The career half below is unchanged from when it was the whole page.
 *
 * Every career row is a player claiming a stint at this org. Verify puts a check
 * mark on their profile carrying this org's name; Reject leaves the entry on
 * their profile marked rejected (never deletes it) and sends them the optional
 * note.
 *
 * PERMISSIONS: the API needs verifications.review. The member's role
 * is not exposed to the client anywhere today — `OrganizationMini` carries no
 * role and there is no membership endpoint — so the actions cannot be hidden
 * ahead of time. Instead the queue request itself 403s for a COACH/STAFF member
 * and that is rendered as an explicit "needs an owner" state rather than
 * a generic failure.
 */

import { useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Icon } from "@iconify/react"
import { isAxiosError } from "axios"
import { useToast } from "@/shared/components/ui/Toast/Toast"

import OrgAchievementVerifications from "@/features/achievements/components/OrgAchievementVerifications/OrgAchievementVerifications"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import { useSquads } from "@/features/squads/hooks/useSquads"
import type { SquadListItem } from "@/features/squads/types"
import VerifyIntoSquadSheet from "@/features/squads/components/VerifyIntoSquadSheet/VerifyIntoSquadSheet"
import { ORG_PERMISSIONS, useOrgPermission } from "@/shared/permissions/orgPermissions"
import { OverlayPresence } from "@/shared/components/ui/Overlay"
import { CAREER_SQUAD_LEVEL_LABELS } from "../../careerMeta"
import {
    useActingOrganizationId,
    useRejectCareerEntry,
    useVerificationRequests,
    useVerifyCareerEntry,
} from "../../hooks/useCareerQueries"
import type { CareerReviewTab, CareerVerificationRequest } from "../../types"
import { careerDuration, formatCareerRange } from "../../utils/careerDates"
import styles from "./OrgVerificationsPage.module.css"

const MAX_REASON = 200

// ── Reject confirm ────────────────────────────────────────────

function RejectConfirm({
    request,
    pending,
    onCancel,
    onConfirm,
}: {
    request: CareerVerificationRequest
    pending: boolean
    onCancel: () => void
    onConfirm: (reason: string) => void
}) {
    const [reason, setReason] = useState("")

    return (
        <div className={styles.rejectConfirm}>
            <p className={styles.rejectText}>
                Reject <strong>{request.title}</strong> claimed by{" "}
                <strong>{request.user.name || request.user.username}</strong>?
            </p>
            <p className={styles.rejectHint}>
                The entry stays on their profile marked as not verified — it
                isn&apos;t deleted, and they can edit it and ask again.
            </p>

            <label className={styles.reasonLabel} htmlFor={`reason-${request.id}`}>
                Reason (optional)
            </label>
            <input
                id={`reason-${request.id}`}
                className={styles.reasonInput}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={MAX_REASON}
                placeholder="e.g. No record of this player in our squad lists"
                disabled={pending}
            />
            <p className={styles.reasonCount}>
                {reason.length}/{MAX_REASON} — they&apos;ll see this in their
                notification.
            </p>

            <div className={styles.rejectActions}>
                <button
                    className={styles.secondaryBtn}
                    onClick={onCancel}
                    type="button"
                    disabled={pending}
                >
                    Cancel
                </button>
                <button
                    className={styles.dangerBtn}
                    onClick={() => onConfirm(reason.trim())}
                    type="button"
                    disabled={pending}
                >
                    {pending ? (
                        <>
                            <span className={styles.miniSpinner} aria-hidden="true" />
                            Rejecting…
                        </>
                    ) : (
                        "Reject"
                    )}
                </button>
            </div>
        </div>
    )
}

// ── Request row ───────────────────────────────────────────────

function RequestRow({
    request,
    busy,
    tab,
    onVerify,
    onVerifyIntoSquad,
    onReject,
}: {
    request: CareerVerificationRequest
    busy: boolean
    tab: CareerReviewTab
    onVerify: () => void
    /** "Verify and add to squad": only on a pending claim, and only when offered. */
    onVerifyIntoSquad?: () => void
    onReject: () => void
}) {
    const decided = tab === "decided"
    const isVerified = request.verification_status === "verified"
    const range = formatCareerRange(request)
    const duration = careerDuration(request)

    const squadLevel = request.squad_level
        ? CAREER_SQUAD_LEVEL_LABELS[request.squad_level]
        : null
    const squadLine = [squadLevel, request.age_group].filter(Boolean).join(" · ")

    return (
        <article className={styles.row}>
            <div className={styles.rowHeader}>
                <Avatar
                    src={request.user.profile_photo || undefined}
                    initials={
                        (request.user.name || request.user.username || "?")
                            .slice(0, 2)
                            .toUpperCase()
                    }
                    alt={request.user.name ?? ""}
                    size="md"
                />
                <div className={styles.rowHeaderText}>
                    <p className={styles.claimantName}>
                        {request.user.name || request.user.username}
                    </p>
                    <p className={styles.claimantMeta}>
                        {request.user.username && `@${request.user.username}`}
                        {request.user.role && (
                            <span className={styles.roleChip}>{request.user.role}</span>
                        )}
                    </p>
                </div>
            </div>

            <div className={styles.claim}>
                <p className={styles.claimTitle}>{request.title}</p>
                <p className={styles.claimDates}>
                    {range}
                    {duration && <span> · {duration}</span>}
                </p>
            </div>

            <div className={styles.chipRow}>
                <span className={styles.sportChip}>
                    {request.sport.icon_name && (
                        <Icon
                            icon={request.sport.icon_name}
                            width={12}
                            height={12}
                            aria-hidden="true"
                        />
                    )}
                    {request.sport.name}
                </span>
                {squadLine && <span className={styles.chip}>{squadLine}</span>}
                {request.positions.map((position) => (
                    <span key={position.id} className={styles.chip}>
                        {position.name}
                    </span>
                ))}
            </div>

            {request.description && (
                <p className={styles.claimDescription}>{request.description}</p>
            )}

            {/* History rows carry the call that was made, and the way to
                change it — clubs learn things after the fact. */}
            {decided && (
                <span
                    className={
                        isVerified ? styles.statusVerified : styles.statusRejected
                    }
                >
                    <Icon
                        icon={isVerified ? "mdi:check-decagram" : "mdi:close-circle-outline"}
                        width={13}
                        height={13}
                    />
                    {isVerified ? "Verified" : "Rejected"}
                </span>
            )}

            <div
                className={`${styles.rowActions} ${
                    !decided && onVerifyIntoSquad ? styles.rowActionsSquad : ""
                }`}
            >
                {/* In history only the OPPOSITE action is offered — re-doing the
                    decision you already made is a no-op the API refuses. */}
                {!isVerified && (
                    <button
                        className={decided ? styles.secondaryBtn : styles.primaryBtn}
                        onClick={onVerify}
                        type="button"
                        disabled={busy}
                    >
                        {busy ? (
                            <>
                                <span className={styles.miniSpinner} aria-hidden="true" />
                                Verifying…
                            </>
                        ) : (
                            <>
                                <Icon icon="mdi:check-decagram" width={16} height={16} />
                                {decided ? "Verify instead" : "Verify"}
                            </>
                        )}
                    </button>
                )}

                {!decided && onVerifyIntoSquad && (
                    <button
                        className={styles.secondaryBtn}
                        onClick={onVerifyIntoSquad}
                        type="button"
                        disabled={busy}
                        // The phone shows the short label; the name stays whole.
                        aria-label="Verify and add to squad"
                    >
                        <Icon icon="mdi:shield-account-outline" width={16} height={16} />
                        <span className={styles.labelFull}>Verify and add to squad</span>
                        <span className={styles.labelShort} aria-hidden="true">
                            Add to squad
                        </span>
                    </button>
                )}

                {(!decided || isVerified) && (
                    <button
                        className={`${styles.secondaryBtn} ${styles.rejectBtn}`}
                        onClick={onReject}
                        type="button"
                        disabled={busy}
                    >
                        {decided ? "Withdraw" : "Reject"}
                    </button>
                )}
            </div>
        </article>
    )
}

// ── Page ──────────────────────────────────────────────────────

/** Which review queue the page is showing. */
type ReviewDomain = "career" | "achievements"

export default function OrgVerificationsPage() {
    const toast = useToast()
    const organizationId = useActingOrganizationId()
    const searchParams = useSearchParams()

    // `?tab=achievements` is what the achievement_verification_request push and
    // in-app notification deep-link to, so the page has to honour it on first
    // paint. Read once as the initial value rather than kept in sync — after
    // that the tab is the user's to change without the URL fighting them.
    const [domain, setDomain] = useState<ReviewDomain>(
        searchParams.get("tab") === "achievements" ? "achievements" : "career"
    )

    const [tab, setTab] = useState<CareerReviewTab>("pending")

    const {
        data,
        isLoading,
        isError,
        error,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        // Idle while the achievements tab is showing — the career queue is a
        // separate request and there is no reason to fire it for a list nobody
        // is looking at.
    } = useVerificationRequests(tab, { enabled: domain === "career" })

    const verify = useVerifyCareerEntry()
    const reject = useRejectCareerEntry()

    // "Verify and add to squad" needs both permissions, and a live squad of the
    // claim's sport. One list for the whole queue, grouped by sport here.
    const canVerify = useOrgPermission(ORG_PERMISSIONS.VERIFICATIONS_REVIEW)
    const canReviewSquads = useOrgPermission(ORG_PERMISSIONS.SQUADS_REVIEW)
    const offerSquads = canVerify && canReviewSquads && domain === "career"
    const { data: squads } = useSquads(organizationId ?? "", { enabled: offerSquads })
    const squadsBySport = useMemo(() => {
        const bySport = new Map<string, SquadListItem[]>()
        for (const squad of offerSquads ? (squads ?? []) : []) {
            bySport.set(squad.sport.id, [...(bySport.get(squad.sport.id) ?? []), squad])
        }
        return bySport
    }, [offerSquads, squads])
    const [verifyingInto, setVerifyingInto] = useState<CareerVerificationRequest | null>(null)

    const [rejectingId, setRejectingId] = useState<string | null>(null)
    const [actingId, setActingId] = useState<string | null>(null)

    const handleVerify = async (request: CareerVerificationRequest) => {
        setActingId(request.id)
        try {
            await verify.mutateAsync({
                entryId: request.id,
                userId: request.user.id,
                tab,
            })
            toast.show({
                title: `Verified — ${request.user.name || request.user.username}'s entry now shows your check mark`,
                variant: "success",
            })
        } catch {
            // The hook restores the row and toasts the server's message.
        } finally {
            setActingId(null)
        }
    }

    const handleReject = async (
        request: CareerVerificationRequest,
        reason: string
    ) => {
        setActingId(request.id)
        try {
            await reject.mutateAsync({
                entryId: request.id,
                userId: request.user.id,
                reason: reason || undefined,
                tab,
            })
            toast.show({
                title:
                    request.verification_status === "verified"
                        ? "Verification withdrawn — they've been told"
                        : "Rejected — they've been told",
                variant: "success",
            })
            setRejectingId(null)
        } catch {
            // Same: the hook restores the row and surfaces the message.
        } finally {
            setActingId(null)
        }
    }

    /** Career ⇄ Achievements. Rendered on every branch below the title. */
    const domainTabs = (
        <div className={styles.domainTabs} role="tablist">
            {(
                [
                    ["career", "Career"],
                    ["achievements", "Achievements"],
                ] as const
            ).map(([value, label]) => (
                <button
                    key={value}
                    role="tab"
                    type="button"
                    aria-selected={domain === value}
                    className={`${styles.domainTab} ${domain === value ? styles.domainTabActive : ""
                        }`}
                    onClick={() => {
                        setDomain(value)
                        // The other domain's half-open reject form and status
                        // tab belong to a list that is no longer on screen.
                        setRejectingId(null)
                        setTab("pending")
                    }}
                >
                    {label}
                </button>
            ))}
        </div>
    )

    const tabs = (
        <div className={styles.tabs} role="tablist">
            {(
                [
                    ["pending", "Requests"],
                    ["decided", "History"],
                ] as const
            ).map(([value, label]) => (
                <button
                    key={value}
                    role="tab"
                    type="button"
                    aria-selected={tab === value}
                    className={`${styles.tab} ${tab === value ? styles.tabActive : ""}`}
                    onClick={() => {
                        setTab(value)
                        // Any half-open reject form belongs to the other tab.
                        setRejectingId(null)
                    }}
                >
                    {label}
                </button>
            ))}
        </div>
    )

    // ── No acting org ─────────────────────────────────────────
    // The query is disabled without one, and a disabled query looks exactly
    // like an empty one — so this has to be checked before the empty state,
    // or "not acting as an org" silently reads as "nothing pending".
    if (!organizationId) {
        return (
            <div className={styles.page}>
                <h1 className={styles.title}>Verifications</h1>
                <div className={styles.stateCard}>
                    <Icon icon="mdi:account-switch-outline" width={36} height={36} />
                    <p className={styles.stateTitle}>Switch to your club</p>
                    <p className={styles.stateText}>
                        Career and achievement claims are reviewed as a club. Pick
                        one from the account switcher to see its queue.
                    </p>
                </div>
            </div>
        )
    }

    // ── Achievements domain ───────────────────────────────────
    // Before the career query's loading/error branches, which describe a request
    // that is disabled while this tab is showing.
    if (domain === "achievements") {
        return (
            <div className={styles.page}>
                <h1 className={styles.title}>Verifications</h1>
                {domainTabs}
                <OrgAchievementVerifications />
            </div>
        )
    }

    // ── Loading ───────────────────────────────────────────────
    if (isLoading) {
        return (
            <div className={styles.page}>
                <h1 className={styles.title}>Verifications</h1>
                {domainTabs}
                {tabs}
                <div className={styles.skeletonList}>
                    <div className={styles.skeletonCard} />
                    <div className={styles.skeletonCard} />
                </div>
            </div>
        )
    }

    // ── Error / permission ────────────────────────────────────
    if (isError) {
        const forbidden = isAxiosError(error) && error.response?.status === 403

        return (
            <div className={styles.page}>
                <h1 className={styles.title}>Verifications</h1>
                {domainTabs}
                <div className={styles.stateCard}>
                    <Icon
                        icon={forbidden ? "mdi:lock-outline" : "mdi:cloud-off-outline"}
                        width={36}
                        height={36}
                    />
                    <p className={styles.stateTitle}>
                        {forbidden ? "Owner access needed" : "Couldn't load"}
                    </p>
                    <p className={styles.stateText}>
                        {forbidden
                            ? "Only owners can review career claims. Ask an owner to take a look."
                            : "We couldn't load the verification queue. Try again in a moment."}
                    </p>
                </div>
            </div>
        )
    }

    const requests = data?.pages.flatMap((page) => page.results) ?? []
    const total = data?.pages[0]?.count ?? 0
    const isPendingTab = tab === "pending"

    return (
        <div className={styles.page}>
            <div className={styles.header}>
                <h1 className={styles.title}>Verifications</h1>
                {total > 0 && <span className={styles.countPill}>{total}</span>}
            </div>
            {/* Domain first: the subtitle below describes the CAREER queue, so
                it has to sit under the tab that selected it. */}
            {domainTabs}

            <p className={styles.subtitle}>
                {isPendingTab
                    ? "Players who listed your club on their career and are waiting on your confirmation."
                    : "Claims you've already ruled on. You can change any of these if you learn something new."}
            </p>

            {tabs}

            {requests.length === 0 ? (
                <div className={styles.stateCard}>
                    <Icon
                        icon={isPendingTab ? "mdi:check-all" : "mdi:history"}
                        width={36}
                        height={36}
                    />
                    <p className={styles.stateTitle}>
                        {isPendingTab
                            ? "No pending verifications"
                            : "Nothing decided yet"}
                    </p>
                    <p className={styles.stateText}>
                        {isPendingTab
                            ? "New requests appear here when someone adds your club to their career."
                            : "Once you verify or reject a claim it moves here, and stays changeable."}
                    </p>
                </div>
            ) : (
                <div className={styles.list}>
                    {requests.map((request) =>
                        rejectingId === request.id ? (
                            <RejectConfirm
                                key={request.id}
                                request={request}
                                pending={actingId === request.id}
                                onCancel={() => setRejectingId(null)}
                                onConfirm={(reason) => handleReject(request, reason)}
                            />
                        ) : (
                            <RequestRow
                                key={request.id}
                                request={request}
                                busy={actingId === request.id}
                                tab={tab}
                                onVerify={() => handleVerify(request)}
                                onVerifyIntoSquad={
                                    tab === "pending" &&
                                    request.verification_status === "pending" &&
                                    squadsBySport.has(request.sport.id)
                                        ? () => setVerifyingInto(request)
                                        : undefined
                                }
                                onReject={() => setRejectingId(request.id)}
                            />
                        )
                    )}

                    {hasNextPage && (
                        <button
                            className={styles.loadMoreBtn}
                            onClick={() => fetchNextPage()}
                            type="button"
                            disabled={isFetchingNextPage}
                        >
                            {isFetchingNextPage ? (
                                <>
                                    <span className={styles.miniSpinner} aria-hidden="true" />
                                    Loading…
                                </>
                            ) : (
                                <>
                                    <Icon icon="mdi:chevron-down" width={16} height={16} />
                                    Load more
                                    <span className={styles.loadMoreCount}>
                                        {requests.length} of {total}
                                    </span>
                                </>
                            )}
                        </button>
                    )}
                </div>
            )}

            <OverlayPresence>
                {verifyingInto && organizationId && (
                    <VerifyIntoSquadSheet
                        orgId={organizationId}
                        request={verifyingInto}
                        squads={squadsBySport.get(verifyingInto.sport.id) ?? []}
                        tab={tab}
                        onClose={() => setVerifyingInto(null)}
                    />
                )}
            </OverlayPresence>
        </div>
    )
}
