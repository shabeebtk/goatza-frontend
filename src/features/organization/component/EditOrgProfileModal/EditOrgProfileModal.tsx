"use client"

import { useEffect, useRef, useState } from "react"
import { Controller, useForm, type SubmitHandler, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { validateUsernameFormat } from "@/shared/constants/username"
import { Icon } from "@iconify/react"
import { Input, Button, Select } from "@/shared/components/ui"
import LocationPicker from "@/shared/components/LocationPicker/LocationPicker"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import type { PlaceResult } from "@/shared/services/places.service"
import { useProfileBias } from "@/features/profile/hooks/useProfileBias"

import { 
  useUpdateOrganization, 
  useUpsertOrgLocation, 
  useDeleteOrgLocation 
} from "../../hooks/useOrganizations"
import { useCheckUsername } from "@/features/profile/hooks/useProfileQueries"
import { OrganizationDetail, OrgLocation, OrgLocationPayload } from "../../types"
import { ORG_DESCRIPTION_MAX } from "../../orgLimits"

import styles from "./EditOrgProfileModal.module.css"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import { BackdropTransition, SheetTransition } from "@/shared/components/ui/Overlay"
import { settleViewport } from "@/shared/utils/settleViewport"

// ── Zod schema ────────────────────────────────────────────────

/** The page types the server takes. A school or college team is a "team". */
const ORG_TYPES = ["club", "team", "academy"] as const

const schema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  // The SAME mirror the user form uses: organizations no longer have their own
  // charset (the dot is gone) or their own length (this said 50, which the API
  // has never accepted), because both actor types draw from one namespace.
  username: z.string().superRefine((val, ctx) => {
    const err = validateUsernameFormat(val)
    if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err })
  }),
  type: z.enum([...ORG_TYPES, ""]),
  headline: z.string().max(150).optional(),
  description: z.string().max(ORG_DESCRIPTION_MAX).optional(),
  website: z.union([z.string().url("Must be a valid URL"), z.string().length(0)]).optional(),
  level: z.enum(["youth", "amateur", "semi_professional", "professional", ""]).optional(),
})

type FormValues = z.infer<typeof schema>

// ── Username status ───────────────────────────────────────────

type UsernameStatus = "idle" | "checking" | "available" | "taken" | "invalid"

function UsernameStatusIndicator({ status }: { status: UsernameStatus }) {
  if (status === "idle") return null
  if (status === "checking") return (
    <span className={`${styles.usernameStatus} ${styles.statusChecking}`}>
      <span className={styles.miniSpinner} /> Checking…
    </span>
  )
  if (status === "available") return (
    <span className={`${styles.usernameStatus} ${styles.statusAvailable}`}>
      <Icon icon="mdi:check-circle-outline" width={13} height={13} />
      Available
    </span>
  )
  return (
    <span className={`${styles.usernameStatus} ${styles.statusTaken}`}>
      <Icon icon="mdi:close-circle-outline" width={13} height={13} />
      {status === "taken" ? "Already taken" : "Not allowed"}
    </span>
  )
}

// ── Section header ────────────────────────────────────────────

function SectionHeader({ icon, title, action }: { icon: string; title: string; action?: React.ReactNode }) {
  return (
    <div className={styles.sectionHeader}>
      <div className={styles.sectionTitleGroup}>
        <Icon icon={icon} width={16} height={16} aria-hidden="true" />
        <h3 className={styles.sectionTitle}>{title}</h3>
      </div>
      {action}
    </div>
  )
}

// ── Field wrapper ─────────────────────────────────────────────

function Field({
  label, required, error, hint, children,
}: {
  label: string; required?: boolean; error?: string; hint?: string; children: React.ReactNode
}) {
  return (
    <div className={`${styles.field} ${error ? styles.fieldError : ""}`}>
      <label className={styles.fieldLabel}>
        {label}
        {required && <span className={styles.fieldRequired} aria-hidden="true">*</span>}
      </label>
      {children}
      {error && (
        <p className={styles.fieldErrorMsg} role="alert">
          <Icon icon="mdi:alert-circle-outline" width={11} height={11} />
          {error}
        </p>
      )}
      {hint && !error && <p className={styles.fieldHint}>{hint}</p>}
    </div>
  )
}

// ── Main component ────────────────────────────────────────────

interface EditOrgProfileModalProps {
  org: OrganizationDetail
  onClose: () => void
}

export default function EditOrgProfileModal({ org, onClose }: EditOrgProfileModalProps) {
  const updateOrgData = useUpdateOrganization(org.id)
  const upsertLocation = useUpsertOrgLocation(org.id)
  const deleteLocation = useDeleteOrgLocation(org.id)
  // A PAGE's handle: the owner's own personal handle is taken here, and only
  // this org's current handle counts as free.
  const checkUsername = useCheckUsername({ for: "organization", orgId: org.id })

  const [usernameStatus, setUsernameStatus] = useState<UsernameStatus>("idle")
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Location Form state
  const [isLocationFormOpen, setIsLocationFormOpen] = useState(false)
  const [editingLocationId, setEditingLocationId] = useState<string | null>(null)
  const [locationName, setLocationName] = useState("")
  const [locationAddress, setLocationAddress] = useState("")
  const [isPrimaryLocation, setIsPrimaryLocation] = useState(false)
  const [selectedCity, setSelectedCity] = useState<PlaceResult | null>(null)
  // The actor's own coordinates, as a 50 km bias circle for place search.
  // Cache-only: never fetches, and null is a perfectly normal answer.
  const placeBias = useProfileBias()

  // Lock body scroll
  useBodyScrollLock()

  const {
    register,
    control,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isDirty, dirtyFields, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: {
      name: org.name ?? "",
      username: org.username ?? "",
      // An old cached page can still say "school": start blank rather than
      // with a value the form would refuse on Save.
      type: (ORG_TYPES as readonly string[]).includes(org.type)
        ? (org.type as FormValues["type"])
        : "",
      headline: org.headline ?? "",
      description: org.description ?? "",
      website: org.website ?? "",
      level: (org.level as FormValues["level"]) ?? "",
    },
  })

  const watchedUsername = watch("username")

  // ── Username availability debounce ────────────────────────────
  useEffect(() => {
    const current = watchedUsername?.trim()
    if (!current || current === org.username) { setUsernameStatus("idle"); return }
    // Let Zod surface the format error; don't hit the API for invalid input.
    if (validateUsernameFormat(current)) { setUsernameStatus("idle"); return }

    setUsernameStatus("checking")
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(async () => {
      const result = await checkUsername.mutateAsync(current).catch(() => null)
      if (!result || !result.valid) setUsernameStatus("invalid")
      else if (result.available) setUsernameStatus("available")
      else setUsernameStatus("taken")
    }, 500)

    return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchedUsername, org.username])

  // ── Submit Organization Profile ───────────────────────────────
  const onSubmit: SubmitHandler<FormValues> = async (values) => {
    if (usernameStatus === "taken" || usernameStatus === "invalid") {
      setError("username", { message: "Choose a different username" })
      return
    }

    const payload: Record<string, unknown> = {}

    if (dirtyFields.name) payload.name = values.name
    if (dirtyFields.username) payload.username = values.username
    if (dirtyFields.type) payload.type = values.type || null
    if (dirtyFields.headline) payload.headline = values.headline ?? ""
    if (dirtyFields.description) payload.description = values.description ?? ""
    if (dirtyFields.website) payload.website = values.website ?? ""
    if (dirtyFields.level) payload.level = values.level || null

    if (Object.keys(payload).length === 0) { void settleViewport(); onClose(); return }

    try {
      await updateOrgData.mutateAsync(payload)
      void settleViewport()
      onClose()
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object"
          ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
          : undefined
      if (msg?.toLowerCase().includes("username")) {
        setError("username", { message: msg })
      }
    }
  }

  // ── Location Handlers ─────────────────────────────────────────

  const openLocationForm = (loc?: OrgLocation) => {
    if (loc) {
      setEditingLocationId(loc.id)
      setLocationName(loc.name || "")
      setLocationAddress(loc.address || "")
      setIsPrimaryLocation(loc.is_primary || false)
      if (loc.city && loc.country_code) {
        setSelectedCity({
          provider: "google",
          place_type: "city",
          label: `${loc.city}, ${loc.country_code}`,
          name: loc.city,
          city: loc.city,
          state: loc.state || "",
          country: "",
          types: [],
          country_code: loc.country_code,
          latitude: loc.latitude ?? 0,
          longitude: loc.longitude ?? 0,
          external_id: "",
        })
      } else {
        setSelectedCity(null)
      }
    } else {
      setEditingLocationId(null)
      setLocationName("")
      setLocationAddress("")
      setIsPrimaryLocation(org.locations?.length === 0) // Default first one to primary
      setSelectedCity(null)
    }
    setIsLocationFormOpen(true)
  }

  const closeLocationForm = () => {
    setIsLocationFormOpen(false)
    setEditingLocationId(null)
    setSelectedCity(null)
  }

  const handleSaveLocation = async () => {
    if (!selectedCity) return

    const payload: OrgLocationPayload = {
      id: editingLocationId,
      // The BRANCH name and address — the org's own, never the place's.
      name: locationName,
      address: locationAddress,
      city: selectedCity.name,
      state: selectedCity.state,
      country_code: selectedCity.country_code,
      latitude: selectedCity.latitude,
      longitude: selectedCity.longitude,
      // The PLACE. `location_name` is the picked label; provider + external_id
      // are what tie this branch to the shared Location row.
      location_name: selectedCity.label,
      provider: selectedCity.provider,
      external_id: selectedCity.external_id,
      type: selectedCity.place_type,
      country: selectedCity.country,
      is_primary: isPrimaryLocation
    }

    try {
      await upsertLocation.mutateAsync(payload)
      closeLocationForm()
    } catch (err) {
      console.error("Failed to save location", err)
    }
  }

  /**
   * WHICH LOCATION IS BEING DELETED, or null. This used to be a bare
   * `confirm()`: browser chrome in the middle of a themed modal, unstyleable,
   * and on iOS it takes the page's scroll position with it. The shared
   * ConfirmDialog is the same question in the app's own voice.
   */
  const [locationToDelete, setLocationToDelete] = useState<string | null>(null)

  const handleDeleteLocation = async (id: string) => {
    setLocationToDelete(null)
    try {
      await deleteLocation.mutateAsync(id)
    } catch (err) {
      console.error("Failed to delete location", err)
    }
  }

  const handleBackdrop = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) onClose()
  }

  const headlineLen = watch("headline")?.length ?? 0
  const descriptionLen = watch("description")?.length ?? 0

  return (
    <BackdropTransition
      className={styles.backdrop}
      onClick={handleBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Edit organization"
    >
      <SheetTransition modalFrom={640} className={styles.modal}>

        {/* ── Header ── */}
        <div className={styles.header}>
          <h2 className={styles.headerTitle}>Edit Organization</h2>
          <button className={styles.closeBtn} onClick={onClose} type="button" aria-label="Close">
            <Icon icon="mdi:close" width={20} height={20} />
          </button>
        </div>

        {/* ── Form ── */}
        <div className={styles.form}>
          <div className={styles.body}>

            {/* ── Basic Info ── */}
            <form id="orgProfileForm" onSubmit={handleSubmit(onSubmit)} noValidate>
              <div className={styles.section} style={{ marginBottom: 16 }}>
                <SectionHeader icon="mdi:office-building" title="Basic Info" />

                <Field label="Organization Name" required error={errors.name?.message}>
                  <Input {...register("name")} placeholder="Organization Name" required />
                </Field>

                <Field
                  label="Username"
                  required
                  error={errors.username?.message}
                  hint="Letters, numbers and _ only."
                >
                  <div className={styles.inputWithStatus}>
                    <Input
                      {...register("username")}
                      placeholder="username"
                      leftIcon={<span style={{ color: "var(--color-text-muted)" }}>@</span>}
                      autoCapitalize="none"
                      spellCheck={false}
                    />
                    <div className={styles.inputStatusSlot}>
                      <UsernameStatusIndicator status={usernameStatus} />
                    </div>
                  </div>
                </Field>
                
                <Field label="Organization Type" error={errors.type?.message}>
                  <Controller
                    name="type"
                    control={control}
                    render={({ field }) => (
                      <Select
                        aria-label="Organization type"
                        sheetTitle="Type"
                        placeholder="Select Type"
                        searchable={false}
                        disabled={isSubmitting}
                        value={field.value ?? ""}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        options={[
                          { value: "club", label: "Club" },
                          { value: "team", label: "Team" },
                          { value: "academy", label: "Academy" },
                        ]}
                      />
                    )}
                  />
                </Field>

                <Field label="Headline" error={errors.headline?.message} hint={`${headlineLen}/150`}>
                  <Input {...register("headline")} placeholder="e.g. Passion. Pride. Performance." maxLength={150} />
                </Field>

                <Field label="Description" error={errors.description?.message} hint={`${descriptionLen}/${ORG_DESCRIPTION_MAX}`}>
                  <Input
                    as="textarea"
                    {...register("description")}
                    placeholder="Tell the world about this organization…"
                    rows={4}
                    maxLength={ORG_DESCRIPTION_MAX}
                  />
                </Field>
                
                <div className={styles.row2}>
                  <Field label="Level" error={errors.level?.message}>
                    <Controller
                      name="level"
                      control={control}
                      render={({ field }) => (
                        <Select
                          aria-label="Level"
                          sheetTitle="Level"
                          placeholder="Select Level"
                          searchable={false}
                          disabled={isSubmitting}
                          value={field.value ?? ""}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                          options={[
                            { value: "youth", label: "Youth" },
                            { value: "amateur", label: "Amateur" },
                            { value: "semi_professional", label: "Semi Professional" },
                            { value: "professional", label: "Professional" },
                          ]}
                        />
                      )}
                    />
                  </Field>
                  <Field label="Website" error={errors.website?.message}>
                    <Input {...register("website")} type="url" placeholder="https://example.com" />
                  </Field>
                </div>
              </div>
            </form>

            {/* ── Locations ── */}
            <div className={styles.section}>
              <SectionHeader 
                icon="mdi:map-marker-multiple-outline" 
                title="Locations" 
                action={
                  !isLocationFormOpen && (
                    <button type="button" className={styles.addLocationBtn} onClick={() => openLocationForm()}>
                      <Icon icon="mdi:plus" width={14} height={14} /> Add Location
                    </button>
                  )
                }
              />

              {!isLocationFormOpen && (
                <div className={styles.locationList}>
                  {org.locations?.length === 0 && (
                    <p className={styles.fieldHint}>No locations added yet.</p>
                  )}
                  {org.locations?.map(loc => (
                    <div key={loc.id} className={styles.locationItem}>
                      <div className={styles.locationInfo}>
                        <div className={styles.locationName}>
                          {loc.name || loc.city}
                          {loc.is_primary && <span className={styles.primaryBadge}>Primary</span>}
                        </div>
                        <div className={styles.locationAddress}>
                          {[loc.address, loc.city, loc.state, loc.country_code].filter(Boolean).join(", ")}
                        </div>
                      </div>
                      <div className={styles.locationActions}>
                        <button type="button" className={styles.actionIconBtn} onClick={() => openLocationForm(loc)}>
                          <Icon icon="mdi:pencil-outline" width={16} height={16} />
                        </button>
                        <button type="button" className={styles.actionIconBtn} onClick={() => setLocationToDelete(loc.id)}>
                          <Icon icon="mdi:delete-outline" width={16} height={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {isLocationFormOpen && (
                <div className={styles.locationForm}>
                  <Field label="Location Name (Optional)">
                    <Input value={locationName} onChange={e => setLocationName(e.target.value)} placeholder="e.g. Main Training Ground" />
                  </Field>
                  <Field label="City" required hint="Search and select city.">
                    <LocationPicker
                      value={selectedCity}
                      onChange={setSelectedCity}
                      placeholder="Search city…"
                      disabled={upsertLocation.isPending}
                      bias={placeBias}
                    />
                  </Field>
                  <Field label="Address (Optional)">
                    <Input value={locationAddress} onChange={e => setLocationAddress(e.target.value)} placeholder="Street address" />
                  </Field>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginTop: 8 }}>
                    <input 
                      type="checkbox" 
                      checked={isPrimaryLocation} 
                      onChange={e => setIsPrimaryLocation(e.target.checked)} 
                    />
                    Set as primary location
                  </label>
                  <div className={styles.locationFormButtons}>
                    <Button variant="outline" size="sm" onClick={closeLocationForm} disabled={upsertLocation.isPending}>
                      Cancel
                    </Button>
                    <Button size="sm" onClick={handleSaveLocation} disabled={!selectedCity || upsertLocation.isPending}>
                      {upsertLocation.isPending ? "Saving..." : "Save Location"}
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div className={styles.comingSoon}>
              <Icon icon="mdi:clock-outline" width={14} height={14} />
              Sports, members &amp; achievements — coming soon
            </div>

          </div>

          {/* ── Footer ── */}
          <div className={styles.footer}>
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="orgProfileForm"
              className={styles.saveBtn}
              disabled={!isDirty || isSubmitting}
            >
              {isSubmitting ? (
                <><span className={styles.miniSpinner} aria-hidden="true" /> Saving…</>
              ) : "Save Changes"}
            </button>
          </div>
        </div>

      </SheetTransition>

      <ConfirmDialog
        open={locationToDelete !== null}
        title="Delete this location?"
        message="It will be removed from your organization's profile. This can't be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        tone="danger"
        onConfirm={() => {
          if (locationToDelete) handleDeleteLocation(locationToDelete)
        }}
        onCancel={() => setLocationToDelete(null)}
      />
    </BackdropTransition>
  )
}
