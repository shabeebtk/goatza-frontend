"use client"

import { useState } from "react"
import CreateRecruitmentModal from "./CreateRecruitmentModal"
import { useAuthStore } from "@/store/auth.store"
import { OverlayPresence } from "@/shared/components/ui/Overlay"
import Portal from "@/shared/components/ui/Portal/Portal"
import type { RecruitmentDetail } from "../../services/recruitments.api"

interface CreateRecruitmentTriggerProps {
    /** Render-prop trigger (uncontrolled usage). */
    children?: (open: () => void) => React.ReactNode
    onCreated?: (recruitmentId: string) => void
    /** Controlled open state — when provided, the modal is driven externally. */
    open?: boolean
    onOpenChange?: (open: boolean) => void
    /** "edit" opens the modal prefilled from initialRecruitment and PATCHes on save. */
    mode?: "create" | "edit"
    initialRecruitment?: RecruitmentDetail
    onUpdated?: (recruitmentId: string, scheduleChangedFields: string[]) => void
}

export default function CreateRecruitmentTrigger({
    children,
    onCreated,
    open: controlledOpen,
    onOpenChange,
    mode = "create",
    initialRecruitment,
    onUpdated,
}: CreateRecruitmentTriggerProps) {
    const [internalOpen, setInternalOpen] = useState(false)

    const isControlled = controlledOpen !== undefined
    const open = isControlled ? controlledOpen : internalOpen
    const setOpen = (next: boolean) => {
        if (isControlled) onOpenChange?.(next)
        else setInternalOpen(next)
    }

    const user = useAuthStore(s => s.user)
    const currentOrg = useAuthStore(s => s.currentOrganization)
    const actorType = useAuthStore(s => s.actorType)

    // Only org actors can post recruitments
    if (!user || actorType !== "organization" || !currentOrg) return null

    return (
        <>
            {children?.(() => setOpen(true))}

            {/* The presence keeps the wizard mounted while it slides away. Its
                child must be an element, so the portal is the Portal
                component rather than a bare createPortal() call, which
                AnimatePresence would not count as a child. */}
            <OverlayPresence>
                {open && (
                    <Portal>
                        <CreateRecruitmentModal
                            // Recruitments are posted BY the organization, so the header
                            // identity (avatar/initials/name) comes from the active org,
                            // not the logged-in user.
                            username={currentOrg.username}
                            userAvatarUrl={currentOrg.logo}
                            userInitials={currentOrg.name?.slice(0, 2).toUpperCase() ?? currentOrg.username.slice(0, 2).toUpperCase()}
                            displayName={currentOrg.name}
                            orgId={currentOrg.id}
                            mode={mode}
                            initialRecruitment={initialRecruitment}
                            onClose={() => setOpen(false)}
                            onCreated={(id) => {
                                setOpen(false)
                                onCreated?.(id)
                            }}
                            onUpdated={(id, scheduleChangedFields) => {
                                setOpen(false)
                                onUpdated?.(id, scheduleChangedFields)
                            }}
                        />
                    </Portal>
                )}
            </OverlayPresence>
        </>
    )
}