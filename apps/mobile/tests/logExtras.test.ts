// The log's stored extras and water: values out of range are dropped as unknown, water never goes below zero or
// above its cap, and a recipe portion's extras scale with the amount logged.
import { describe, expect, it, vi } from "vitest";
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own class name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
const { create_portion_log, parse_extras } = await import("../src/log/portionLog");
const { entry_extras, serving_extras, day_extras } = await import("../src/log/extras");
const { parse_recipe } = await import("../src/recipes/parse");
const recipes = (await import("../src/recipes/collection.json")).default as unknown as Record<string, unknown>;

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
};

describe("log extras and water", () => {
  it("keeps valid extras and reads bad ones as unknown", () => {
    expect(parse_extras({ protein_g: 20, fiber_g: -1, veg_servings: "2", fruit_servings: 1 })).toEqual({
      protein_g: 20,
      fiber_g: null,
      fruit_servings: 1,
    });
    // An entry saved when fruit and veg were one number: it can't be split, so neither is known.
    expect(parse_extras({ protein_g: 5, fiber_g: 1, fruit_veg_servings: 2 })).toEqual({ protein_g: 5, fiber_g: 1 });
    expect(parse_extras({ protein_g: Number.NaN })).toBeUndefined();
    expect(parse_extras(null)).toBeUndefined();
  });
  it("counts water by day, never below zero", async () => {
    const log = create_portion_log(memory(), "u");
    expect(await log.change_water("2026-12-07", 1)).toBe(1);
    expect(await log.change_water("2026-12-07", -1)).toBe(0);
    expect(await log.change_water("2026-12-07", -1)).toBe(0);
    for (let i = 0; i < 45; i++) await log.change_water("2026-12-08", 1);
    expect(await log.water(["2026-12-07", "2026-12-08"])).toEqual({ "2026-12-07": 0, "2026-12-08": 40 });
    expect(() => log.change_water("today", 1)).toThrow();
  });
  it("keeps each glass at the size it was logged at, so a new glass size never rewrites earlier water", async () => {
    const storage = memory();
    const log = create_portion_log(storage, "u");
    await log.change_water("2026-12-07", 1, 8);
    await log.change_water("2026-12-07", 1, 8);
    expect(await log.water_days(["2026-12-07"])).toEqual({ "2026-12-07": { glasses: 2, fl_oz: 16 } });
    // Settings now says 16 fl oz: the two 8 fl oz glasses stay 16 fl oz, and the next glass adds 16.
    await log.change_water("2026-12-07", 1, 16);
    expect(await log.water_days(["2026-12-07"])).toEqual({ "2026-12-07": { glasses: 3, fl_oz: 32 } });
    // Undo takes off the glass it added, at its own size.
    await log.change_water("2026-12-07", -1);
    expect(await log.water_days(["2026-12-07", "2026-12-08"])).toEqual({
      "2026-12-07": { glasses: 2, fl_oz: 16 },
      "2026-12-08": { glasses: 0, fl_oz: 0 },
    });
    expect(() => log.change_water("2026-12-07", 1, 10 as 8)).toThrow();
  });
  it("reads an older stored count as that many 8 fl oz glasses", async () => {
    const storage = memory();
    await storage.setItem("mealsandmixers.water.v1.u", JSON.stringify({ "2026-12-07": 3, "2026-12-08": [12, 99, 16], bad: 2 }));
    const log = create_portion_log(storage, "u");
    expect(await log.water_days(["2026-12-07", "2026-12-08"])).toEqual({
      "2026-12-07": { glasses: 3, fl_oz: 24 },
      "2026-12-08": { glasses: 2, fl_oz: 28 },
    });
    expect(await log.water(["2026-12-07"])).toEqual({ "2026-12-07": 3 });
  });
  it("scales a recipe portion's extras with the amount", () => {
    const recipe = parse_recipe(recipes["chana-masala"]);
    const one = entry_extras({ id: "a", kind: "meal", at: "2026-12-07T12:00", recipe, version: "Regular", amount: 1 });
    const two = entry_extras({ id: "b", kind: "meal", at: "2026-12-07T12:00", recipe, version: "Regular", amount: 2 });
    expect(one.protein_g).toBeGreaterThan(5);
    expect(two.protein_g).toBeCloseTo(one.protein_g! * 2, 0);
    expect(one.veg_servings).toBeGreaterThan(0);
    expect(two.veg_servings).toBeCloseTo(one.veg_servings! * 2, 0);
  });
});

it("keeps bundled nutrient minimums incomplete across servings and stored snapshots", async () => {
  const recipe = parse_recipe(recipes["beef-wellington"]);
  const { log_entry_for } = await import("../src/log/logEntry");
  expect(serving_extras(recipe, "meal")).toMatchObject({ protein_g: null, fiber_g: null });
  const storage = memory();
  const log = create_portion_log(storage, "u");
  await log.add(log_entry_for("meal", recipe, { diet: null, amount: 2, at: "2026-12-07T12:00" }));
  const entries = await create_portion_log(storage, "u").list();
  expect(entry_extras(entries[0])).toMatchObject({ protein_g: null, fiber_g: null });
  const totals = day_extras(entries);
  expect(totals.known).toMatchObject({ protein_g: 0, fiber_g: 0 });
  const portion = entries[0];
  if (portion.manual) throw new Error("Expected a recipe portion");
  const nutrition = portion.nutrition!;
  const changed = { ...portion, nutrition: { ...nutrition, at_least: ["fiber_g" as const] } };
  expect(entry_extras(changed).protein_g).toBeCloseTo(nutrition.per_serving.protein_g! * 2, 0);
  expect(entry_extras(changed).fiber_g).toBeNull();
});
