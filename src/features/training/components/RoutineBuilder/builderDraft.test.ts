/**
 * The routine builder's draft, pure: circuit groups from the "link with next"
 * flags, the checks run before saving (keyed exactly like the server's
 * errors, so both land under the same field), the payload with targets
 * converted from the player's units to kg and metres, and which error gets
 * focus first.
 */

import { describe, expect, it } from "vitest"

import type { Catalog, ExerciseItem, RoutineDetail, Units } from "../../types"
import {
  draftFromRoutine,
  draftToPayload,
  emptyDraft,
  firstErrorKey,
  groupsOf,
  itemFromExercise,
  targetFieldsFor,
  validateDraft,
  type Draft,
  type DraftItem,
} from "./builderDraft"

const KG: Units = { units_weight: "kg", units_distance: "metric" }
const LB: Units = { units_weight: "lb", units_distance: "imperial" }

const field = (key: string, min: number | null, max: number | null, decimals = 0) => ({
  key,
  label: key,
  unit: "",
  decimals,
  min,
  max,
})

const catalog = {
  measures: [
    {
      key: "weight_reps",
      label: "Weight × reps",
      fields: [field("weight_kg", 0, 500, 2), field("reps", 1, 1000)],
      optional_fields: [],
      targets: [
        { key: "reps", required: true },
        { key: "weight_kg", required: false },
      ],
      primary: "weight_kg",
      pb_metrics: [],
    },
    {
      key: "time",
      label: "Time",
      fields: [field("seconds", 1, 3600, 2)],
      optional_fields: [],
      targets: [{ key: "seconds", required: true }],
      primary: "seconds",
      pb_metrics: [],
    },
    {
      key: "distance",
      label: "Distance",
      fields: [field("distance_m", 1, 50_000)],
      optional_fields: [],
      targets: [{ key: "distance_m", required: false }],
      primary: "distance_m",
      pb_metrics: [],
    },
  ],
} as unknown as Catalog

const draftItem = (overrides: Partial<DraftItem> = {}, exercise: Partial<DraftItem["exercise"]> = {}): DraftItem => ({
  key: `k-${Math.random()}`,
  exercise: {
    id: "ex-1",
    name: "Squat",
    measure: "weight_reps",
    perSide: false,
    thumbUrl: null,
    categoryKey: "strength",
    available: true,
    ...exercise,
  },
  sets: 3,
  targets: { reps: "10" },
  rest: 60,
  notes: "",
  linkNext: false,
  ...overrides,
})

const draft = (overrides: Partial<Draft> = {}): Draft => ({
  ...emptyDraft(),
  name: "Legs",
  items: [draftItem()],
  ...overrides,
})

describe("groupsOf", () => {
  const flags = (...links: boolean[]) => links.map((linkNext) => ({ linkNext }))

  it("no links, no groups", () => {
    expect(groupsOf(flags(false, false, false))).toEqual([null, null, null])
    expect(groupsOf([])).toEqual([])
  })

  it("each linked run is one group, numbered from 1", () => {
    expect(groupsOf(flags(true, false))).toEqual([1, 1])
    expect(groupsOf(flags(true, true, false, false, true, false))).toEqual([1, 1, 1, null, 2, 2])
  })

  it("the last item's link links nothing", () => {
    expect(groupsOf(flags(false, true))).toEqual([null, null])
    expect(groupsOf(flags(true))).toEqual([null])
    expect(groupsOf(flags(true, true))).toEqual([1, 1])
  })
})

describe("targetFieldsFor", () => {
  it("the catalog's targets, in its order", () => {
    expect(targetFieldsFor(catalog, "weight_reps")).toEqual(["reps", "weight_kg"])
  })

  it("else the measure's columns that are targets", () => {
    expect(targetFieldsFor(undefined, "weight_reps")).toEqual(["weight_kg", "reps"])
    expect(targetFieldsFor(undefined, "made_attempts")).toEqual(["attempts"])
    expect(targetFieldsFor(undefined, "a_new_measure")).toEqual([])
  })
})

describe("validateDraft", () => {
  it("a good draft has no errors", () => {
    expect(validateDraft(draft(), catalog, KG)).toEqual({})
  })

  it("checks the name, folder and description", () => {
    expect(validateDraft(draft({ name: " a " }), catalog, KG).name).toBe("Give it a name (at least 2 characters).")
    expect(validateDraft(draft({ name: "x".repeat(81) }), catalog, KG).name).toBe("At most 80 characters.")
    expect(validateDraft(draft({ folder: "f".repeat(41) }), catalog, KG).folder).toBe("At most 40 characters.")
    expect(validateDraft(draft({ description: "d".repeat(501) }), catalog, KG).description).toBe("At most 500 characters.")
  })

  it("needs at least one exercise and at most 30", () => {
    expect(validateDraft(draft({ items: [] }), catalog, KG).items).toBe("Add at least one exercise.")
    const many = Array.from({ length: 31 }, () => draftItem())
    expect(validateDraft(draft({ items: many }), catalog, KG).items).toBe("A routine can have up to 30 exercises.")
  })

  it("keys each target problem like the server: items[i].field", () => {
    const errors = validateDraft(
      draft({
        items: [
          draftItem({ targets: { reps: "" } }),
          draftItem({ targets: { reps: "ten" } }),
          draftItem({ targets: { reps: "-1" } }),
          draftItem({ targets: { reps: "2.5" } }),
          draftItem({ targets: { reps: "5000" } }),
          draftItem({ targets: { reps: "10", weight_kg: "600" } }),
          draftItem({ targets: {} }, { measure: "time" }),
          draftItem({ targets: { reps: "8" }, notes: "n".repeat(201) }),
        ],
      }),
      catalog,
      KG
    )
    expect(errors).toEqual({
      "items[0].reps": "Required",
      "items[1].reps": "Enter a number",
      "items[2].reps": "Can't be negative",
      "items[3].reps": "Whole numbers only",
      "items[4].reps": "At most 1,000",
      "items[5].weight_kg": "At most 500 kg",
      "items[6].seconds": "Required",
      "items[7].notes": "At most 200 characters.",
    })
  })

  it("checks the range in the player's units", () => {
    // 1200 lb is about 544 kg, over the 500 kg ceiling, said in lb.
    const errors = validateDraft(draft({ items: [draftItem({ targets: { reps: "5", weight_kg: "1200" } })] }), catalog, LB)
    expect(errors["items[0].weight_kg"]).toBe("At most 1,102.3 lb")
  })
})

describe("draftToPayload", () => {
  it("trims the text, numbers the circuits and keeps sets, rest and notes", () => {
    const payload = draftToPayload(
      draft({
        name: "  Legs  ",
        folder: " Pre-season ",
        description: " Heavy ",
        sportIds: ["football"],
        items: [
          draftItem({ linkNext: true, notes: "  slow  ", rest: 0, sets: 4 }, { id: "a" }),
          draftItem({ linkNext: false }, { id: "b" }),
          draftItem({}, { id: "c" }),
        ],
      }),
      catalog,
      KG
    )
    expect(payload.name).toBe("Legs")
    expect(payload.folder).toBe("Pre-season")
    expect(payload.description).toBe("Heavy")
    expect(payload.sport_ids).toEqual(["football"])
    expect(payload.items.map((item) => [item.exercise_id, item.group])).toEqual([
      ["a", 1],
      ["b", 1],
      ["c", null],
    ])
    expect(payload.items[0]).toEqual({ exercise_id: "a", group: 1, sets: 4, rest_seconds: 0, notes: "slow", reps: 10 })
  })

  it("converts the targets to kg and metres, and leaves out empty or unreadable ones", () => {
    const payload = draftToPayload(
      draft({
        items: [
          draftItem({ targets: { reps: "8", weight_kg: "100" } }),
          draftItem({ targets: { distance_m: "100" } }, { measure: "distance" }),
          draftItem({ targets: { reps: "", weight_kg: "heavy" } }),
        ],
      }),
      catalog,
      LB
    )
    expect(payload.items[0]).toMatchObject({ reps: 8, weight_kg: 45.36 })
    expect(payload.items[1].distance_m).toBe(91)
    expect("reps" in payload.items[2]).toBe(false)
    expect("weight_kg" in payload.items[2]).toBe(false)
  })

  it("in kg and metres nothing changes", () => {
    const payload = draftToPayload(draft({ items: [draftItem({ targets: { reps: "8", weight_kg: "62.5" } })] }), catalog, KG)
    expect(payload.items[0]).toMatchObject({ reps: 8, weight_kg: 62.5 })
  })
})

describe("firstErrorKey", () => {
  it("the routine's own fields first, then items by index", () => {
    expect(firstErrorKey({})).toBeNull()
    expect(firstErrorKey({ "items[0].reps": "x", description: "x", name: "x" })).toBe("name")
    expect(firstErrorKey({ items: "x", folder: "x" })).toBe("folder")
    expect(firstErrorKey({ "items[10].reps": "x", "items[2].seconds": "x", items: "x" })).toBe("items")
    expect(firstErrorKey({ "items[10].reps": "x", "items[2].seconds": "x" })).toBe("items[2].seconds")
    expect(firstErrorKey({ sport_ids: "x" })).toBe("sport_ids")
  })
})

describe("building items", () => {
  const exercise = {
    id: "ex-9",
    name: "Deadlift",
    measure: "weight_reps",
    per_side: true,
    thumb_url: "t.jpg",
    category: { key: "strength", name: "", icon: "" },
    defaults: { sets: 25, reps: 5, seconds: null, count: null, distance_m: null, attempts: null, weight_kg: 45.36, rest_seconds: 180 },
  } as unknown as ExerciseItem

  it("itemFromExercise: the player's rest, at most 20 sets, targets as text in their units", () => {
    const made = itemFromExercise(exercise, 75, LB)
    expect(made.rest).toBe(75)
    expect(made.sets).toBe(20)
    expect(made.targets).toEqual({ reps: "5", weight_kg: "100" })
    expect(made.exercise).toEqual({
      id: "ex-9",
      name: "Deadlift",
      measure: "weight_reps",
      perSide: true,
      thumbUrl: "t.jpg",
      categoryKey: "strength",
      available: true,
    })
    expect(made.linkNext).toBe(false)
    expect(itemFromExercise(exercise, 75, LB).key).not.toBe(made.key)
  })

  it("draftFromRoutine links an item to the next one in its group", () => {
    const entry = (id: string, group: number | null) => ({
      id,
      exercise: { id: `ex-${id}`, name: id, measure: "time", per_side: false, category_key: "", thumb_url: null, locked: false, available: id !== "c" },
      order: 0,
      group,
      sets: 2,
      reps: null,
      seconds: 30,
      count: null,
      distance_m: null,
      attempts: null,
      weight_kg: null,
      rest_seconds: 45,
      notes: "n",
    })
    const routine = {
      name: "R",
      folder: "F",
      description: "D",
      sport_ids: ["football"],
      items: [entry("a", 1), entry("b", 1), entry("c", 2), entry("d", null)],
    } as unknown as RoutineDetail
    const made = draftFromRoutine(routine, KG)
    expect(made.items.map((item) => item.linkNext)).toEqual([true, false, false, false])
    expect(made.items[0]).toMatchObject({ sets: 2, rest: 45, notes: "n", targets: { seconds: "30" } })
    expect(made.items[2].exercise.available).toBe(false)
    expect(groupsOf(made.items)).toEqual([1, 1, null, null])
  })
})
