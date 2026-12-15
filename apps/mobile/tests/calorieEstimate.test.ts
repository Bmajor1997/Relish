import { expect, it, vi } from "vitest";
import { create_portion_log } from "../src/log/portionLog";
import { parse_estimate, scale_estimate, guess_log_kind, portion_choices, estimate_extras, selected_portion } from "../src/log/estimate";
import { fill_pending } from "../src/log/pendingEstimates";
import { calorie_summary } from "../src/log/calories";
import type { Api } from "../src/api/client";
const answer = {
  items: [{ name: "Gatorade", quantity: 1, unit: "bottle", grams_or_ml: 591, calories: 130, confidence: "medium" as const }],
  total_calories: 130,
  understood_as: "1 bottle Gatorade",
};
function store() {
  const data = new Map<string, string>();
  return create_portion_log(
    {
      getItem: async (k) => data.get(k) ?? null,
      setItem: async (k, v) => {
        data.set(k, v);
      },
      removeItem: async (k) => {
        data.delete(k);
      },
    },
    "alice",
  );
}
it("validates estimates and scales sensible portions without another request", () => {
  expect(parse_estimate(answer)).toEqual(answer);
  expect(scale_estimate(answer, 0.5)).toBe(65);
  expect(portion_choices(answer).map((x) => x.label)).toEqual(["½ bottle", "1 bottle", "2 bottles"]);
  expect(() => parse_estimate({ ...answer, total_calories: 200 })).toThrow();
  expect(guess_log_kind("20 oz Gatorade")).toBe("cocktail");
});
it("pending survives storage, completes after closing, and never overwrites edits or resurrects deleted entries", async () => {
  const log = store();
  let finish!: (value: typeof answer) => void;
  const api = {
    calorie_estimate: vi.fn(
      () =>
        new Promise<typeof answer>((resolve) => {
          finish = resolve;
        }),
    ),
  } as unknown as Api;
  const entry = await log.add_manual({
    name: "Gatorade",
    kind: "cocktail",
    at: "2026-12-09T12:00",
    pending: { text: "20 oz Gatorade", kind: "drink", token: "first", multiplier: 2 },
  });
  expect((await log.list())[0]).toMatchObject({ pending: { token: "first" } });
  expect(calorie_summary(await log.list()).missing).toBe(1);
  const completion = fill_pending(log, api, "alice", entry);
  finish(answer);
  await completion;
  expect((await log.list())[0]).toMatchObject({ calories: 260, estimated: true });
  expect(calorie_summary(await log.list())).toMatchObject({ total: 260, estimated: true, missing: 0 });
  const other = await log.add_manual({
    name: "Other",
    kind: "meal",
    at: entry.at,
    pending: { text: "other", kind: "food", token: "second", multiplier: 1 },
  });
  await log.update(other.id, { calories: 99 });
  await log.fill_estimate(other.id, "second", 400, { protein_g: 12, fiber_g: null });
  expect(await log.get(other.id)).toMatchObject({ calories: 99, extras: { protein_g: 12 } });
  expect(await log.get(other.id)).not.toHaveProperty("estimated");
  expect(await log.get(other.id)).not.toHaveProperty("pending");
  const renamed = await log.add_manual({
    name: "Eggs",
    kind: "meal",
    at: entry.at,
    calories: 75,
    pending: { text: "Eggs", kind: "food", token: "rename", multiplier: 1 },
  });
  await log.update(renamed.id, { name: "Toast" });
  await log.fill_estimate(renamed.id, "rename", 72, { protein_g: 6, fiber_g: null });
  expect(await log.get(renamed.id)).toMatchObject({ name: "Toast", calories: 75 });
  expect(await log.get(renamed.id)).not.toHaveProperty("extras");
  await log.remove(entry.id);
  await log.fill_estimate(entry.id, "first", 999);
  expect(await log.get(entry.id)).toBeNull();
});

it("preserves estimated calories on time-only edits, including unchanged submitted values", async () => {
  const log = store();
  const entry = await log.add_manual({ name: "Soup", kind: "meal", at: "2026-12-09T12:00", calories: 200, estimated: true });
  await log.update(entry.id, { at: "2026-12-09T13:00", calories: 200, name: "Soup" });
  expect(await log.get(entry.id)).toMatchObject({ estimated: true, calories: 200 });
  expect(calorie_summary(await log.list()).estimated).toBe(true);
  await log.update(entry.id, { calories: 190 });
  expect(await log.get(entry.id)).not.toHaveProperty("estimated");
});

it("uses explicit recipe servings and drinks before inferring household units from the title", () => {
  const prior = {
    ...answer,
    items: [{ ...answer.items[0], name: "Red wine", unit: "drink", quantity: 2, grams_or_ml: 0 }],
    understood_as: "2 drinks Red wine",
  };
  expect(portion_choices(prior)[1]).toEqual({ label: "1 drink", multiplier: 0.5 });
});

it("keeps each nutrient unknown when any estimated item lacks it, including after pending completion and storage", async () => {
  const mixed = parse_estimate({
    ...answer,
    total_calories: 260,
    items: [
      { ...answer.items[0], protein_g: 20, fiber_g: 0, veg_servings: 2 },
      { ...answer.items[0], protein_g: null, fiber_g: 0 },
    ],
  });
  expect(estimate_extras(mixed, 2)).toMatchObject({ protein_g: null, fiber_g: 0, veg_servings: null });
  expect(estimate_extras(answer, 1)).toMatchObject({ protein_g: null, fiber_g: null, veg_servings: null });
  const complete = { ...mixed, items: mixed.items.map((i) => ({ ...i, protein_g: 20, veg_servings: 2 })) };
  expect(estimate_extras(complete, 0.5)).toMatchObject({ protein_g: 20, fiber_g: 0, veg_servings: 2 });
  const log = store();
  const entry = await log.add_manual({
    name: "Mixed meal",
    kind: "meal",
    at: "2026-12-09T12:00",
    pending: { text: "Mixed meal", kind: "food", token: "mixed", multiplier: 2 },
  });
  await fill_pending(log, { calorie_estimate: async () => mixed } as unknown as Api, "alice", entry);
  expect((await log.list())[0]).toMatchObject({
    calories: 520,
    extras: { protein_g: null, fiber_g: 0 },
  });
  // Unknown vegetables stay unknown in storage (left out), never 0.
  expect((await log.list())[0]).not.toHaveProperty("extras.veg_servings", 0);
});

it("always offers the estimate's own amount, so a portion is selected when the estimate arrives", () => {
  const one = portion_choices(answer);
  expect(selected_portion(one, 1)).toBe(1);
  expect(selected_portion(one, 2)).toBe(2);
  expect(selected_portion(one, 0.7)).toBe(-1);
  const odd = { ...answer, items: [{ ...answer.items[0], unit: "bottles", quantity: 1.5 }] };
  const choices = portion_choices(odd);
  expect(choices.map((c) => c.label)).toEqual(["½ bottle", "1 bottle", "1.5 bottles", "2 bottles"]);
  expect(choices[selected_portion(choices, 1)].label).toBe("1.5 bottles");
});

it("classifies mixed estimates as Food and stores alcohol for its own capped bar section", async () => {
  const { estimate_log_kind } = await import("../src/log/estimate");
  const { entry_alcohol_calories, entry_extras } = await import("../src/log/extras");
  const { entry_macro_calories } = await import("../src/health/macros");
  const mixed = parse_estimate({
    items: [
      { ...answer.items[0], name: "Turkey sandwich", kind: "food", calories: 300, protein_g: 20, carbs_g: 30, fat_g: 5, alcohol_g: 0 },
      { ...answer.items[0], name: "Beer", kind: "drink", calories: 97, protein_g: 0, carbs_g: 0, fat_g: 0, alcohol_g: 10 },
    ],
    total_calories: 397,
    understood_as: "Sandwich and beer",
  });
  expect(guess_log_kind("turkey sandwich and a beer")).toBe("meal");
  expect(guess_log_kind("a beer and a glass of wine")).toBe("cocktail");
  expect(estimate_log_kind(mixed)).toBe("meal");
  expect(estimate_log_kind({ ...mixed, items: [mixed.items[1]] })).toBe("cocktail");
  const log = store();
  const pending = await log.add_manual({
    kind: "cocktail",
    name: "Sandwich and beer",
    at: "2026-12-12T10:26",
    pending: { text: "Sandwich and beer", kind: "drink", multiplier: 1, token: "mixed" },
  });
  await fill_pending(log, { calorie_estimate: async () => mixed } as unknown as Api, "alice", pending);
  const entry = (await log.list())[0];
  expect(entry.kind).toBe("meal");
  const parts = entry_macro_calories(397, entry_extras(entry), entry_alcohol_calories(entry));
  expect(parts.alcohol).toBe(70);
  expect(Object.values(parts).reduce((a, b) => a + b, 0)).toBeCloseTo(397);
  expect(entry_macro_calories(50, entry_extras(entry), 1000).alcohol).toBe(0);
});
