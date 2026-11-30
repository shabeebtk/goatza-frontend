"use client"

/**
 * RecruitmentAdminView — org-admin recruitment page body.
 *
 * Details | Applicants (N) tabs. The active tab lives in the URL (?tab=applicants)
 * so notification deep-links land on the applicants list and the tab survives
 * refresh / share. Renders the existing owner detail (+ edit wizard) or the
 * read-only ApplicantsList.
 */

import { useEffect, useRef, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Icon } from "@iconify/react"
import RecruitmentDetail from "../RecruitmentDetail/RecruitmentDetail"
import UnavailableState, {
  isUnavailableError,
} from "@/shared/components/UnavailableState/UnavailableState"
import CreateRecruitmentTrigger from "../CreateRecruitmentModal/CreateRecruitmentTrigger"
import ApplicantsList from "../ApplicantsList/ApplicantsList"
import { useRecruitmentDetail } from "../../hooks/useRecruitments"
import AnnouncementComposer, {
    type AnnouncementPrefill,
} from "../AnnouncementComposer/AnnouncementComposer"
import { buildReschedulePrefill } from "../../announcementPrefill"
import type { RecruitmentDetail as RecruitmentDetailType } from "../../services/recruitments.api"
import BoostEntry from "@/features/boosts/components/BoostEntry/BoostEntry"
import { orgAccount } from "@/features/plans/billing"
import { ORG_PERMISSIONS, useOrgPermission } from "@/shared/permissions/orgPermissions"
import styles from "./RecruitmentAdminView.module.css"

type Tab = "details" | "applicants"

export default function RecruitmentAdminView({ recruitmentId }: { recruitmentId: string }) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const tab: Tab = searchParams.get("tab") === "applicants" ? "applicants" : "details"

  const { data: recruitment, error: recruitmentError } = useRecruitmentDetail(recruitmentId)
  // Boosting spends the club's credits: billing.manage, never a role.
  const canBoost = useOrgPermission(ORG_PERMISSIONS.BILLING_MANAGE)
  const [editOpen, setEditOpen] = useState(false)

  // The composer, opened either by the button or by an edit that moved a
  // date. `prefill` is what makes those two the same screen.
  const [composerOpen, setComposerOpen] = useState(false)
  const [prefill, setPrefill] = useState<AnnouncementPrefill | undefined>()

  // The recruitment AS THE WIZARD LOADED IT, kept so a reschedule
  // announcement can name both ends of the move — "moved from Sun 19 Oct
  // to Mon 20 Oct" is the sentence a player can act on.
  const [beforeEdit, setBeforeEdit] = useState<RecruitmentDetailType | null>(
    null,
  )

  // The freshest detail, for the post-update callback: `recruitment` is
  // captured by the closure at render time and would be the pre-edit copy.
  const latestRecruitment = useRef<RecruitmentDetailType | null>(null)
  useEffect(() => {
    latestRecruitment.current = recruitment ?? null
  }, [recruitment])

  const applicationsCount = recruitment?.applications_count ?? 0

  const setTab = (next: Tab) => {
    const params = new URLSearchParams(searchParams.toString())
    if (next === "applicants") params.set("tab", "applicants")
    else params.delete("tab")
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  // Deleted while a notification about it was still in somebody's list. No tabs:
  // there are no details or applicants left to switch between.
  if (isUnavailableError(recruitmentError)) {
    return <UnavailableState icon="mdi:bullhorn-variant-outline" />
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.tabBar} role="tablist">
        <button
          className={`${styles.tab} ${tab === "details" ? styles.tabActive : ""}`}
          onClick={() => setTab("details")}
          type="button"
          role="tab"
          aria-selected={tab === "details"}
        >
          <Icon icon="mdi:information-outline" width={16} height={16} />
          Details
        </button>
        <button
          className={`${styles.tab} ${tab === "applicants" ? styles.tabActive : ""}`}
          onClick={() => setTab("applicants")}
          type="button"
          role="tab"
          aria-selected={tab === "applicants"}
        >
          <Icon icon="mdi:account-multiple-outline" width={16} height={16} />
          Applicants
          <span className={styles.tabCount}>{applicationsCount}</span>
        </button>
      </div>

      {/* The org's own way in. recruitments.speak is enforced server-side;
          a coach pressing this gets the API's 403 verbatim. */}
      {tab === "details" && recruitment && (
        <div className={styles.ownerActions}>
          <button
            className={styles.announceBtn}
            onClick={() => {
              setPrefill(undefined)
              setComposerOpen(true)
            }}
            type="button"
          >
            <Icon icon="mdi:bullhorn-outline" width={16} height={16} />
            Post an announcement
          </button>
          {/* "Boost", or "Boosted · N days left" to its results. Renders
              nothing unless boosts are open and the server says it may be. */}
          <BoostEntry
            targetType="trial"
            targetId={recruitment.id}
            account={orgAccount(recruitment.organization.id)}
            canManage={canBoost}
            label="Boost"
            preview={{
              name: recruitment.title,
              subtitle: recruitment.organization.name,
              image: recruitment.organization.logo ?? "",
            }}
          />
        </div>
      )}

      {tab === "details" ? (
        <RecruitmentDetail
          recruitmentId={recruitmentId}
          isOrgView
          onEdit={() => setEditOpen(true)}
        />
      ) : (
        <div className={styles.applicantsPanel}>
          {/* Age groups, type and trial day ride along on the detail we
              already fetched, so the group filter, the per-type wording and
              the Result tab's "opens on" line cost no extra request. */}
          <ApplicantsList
            recruitmentId={recruitmentId}
            ageCategories={recruitment?.age_categories ?? []}
            sessions={recruitment?.sessions ?? []}
            recruitmentType={recruitment?.recruitment_type}
            eventDate={recruitment?.event_date ?? null}
            timezone={recruitment?.timezone}
            hasFee={!!recruitment?.is_paid}
            sessionMode={recruitment?.session_mode}
            recruitmentTitle={recruitment?.title}
            orgName={recruitment?.organization?.name}
            // The Position filter's list, and whose role decides Download.
            sportId={recruitment?.sport?.id}
            orgId={recruitment?.organization?.id}
          />
        </div>
      )}

      {/* Edit wizard — reuses the create flow prefilled; only mounted once the
          owner detail has loaded so it prefills correctly. */}
      {recruitment && (
        <CreateRecruitmentTrigger
          mode="edit"
          initialRecruitment={recruitment}
          open={editOpen}
          onOpenChange={(next) => {
            // Snapshot before the wizard mutates anything, so the
            // reschedule sentence has a "from" to name.
            if (next) setBeforeEdit(recruitment)
            setEditOpen(next)
          }}
          onUpdated={(_id, scheduleChangedFields) => {
            setEditOpen(false)

            // EMPTY means nothing schedule-related moved, or there is
            // nobody to tell. Either way: no prompt, silently.
            if (!scheduleChangedFields?.length || !beforeEdit) return

            // The detail query refetches on update; read the NEW dates
            // from it a tick later so the sentence names where they moved
            // TO, not where they were.
            setTimeout(() => {
              const after = latestRecruitment.current
              if (!after) return
              const built = buildReschedulePrefill(
                scheduleChangedFields, beforeEdit, after,
              )
              if (!built) return
              setPrefill(built)
              setComposerOpen(true)
            }, 600)
          }}
        />
      )}

      {recruitment && (
        <AnnouncementComposer
          recruitment={recruitment}
          open={composerOpen}
          onClose={() => setComposerOpen(false)}
          prefill={prefill}
        />
      )}
    </div>
  )
}
