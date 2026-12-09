// The log's stored extras and water: values out of range are dropped as unknown, water never goes below zero or
// above its cap, and a recipe portion's extras scale with the amount logged.
import { describe, expect, it, vi } from "vitest";
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own class name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
const { create_portion_log, parse_extras } = await import("../src/log/portionLog");
const { entry_extras } = await import("../src/log/extras");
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
    expect(parse_extras({ protein_g: 20, fiber_g: -1, fruit_veg_servings: "2" })).toEqual({
      protein_g: 20,
      fiber_g: null,
      fruit_veg_servings: null,
    });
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
  it("scales a recipe portion's extras with the amount", () => {
    const recipe = parse_recipe(recipes["chana-masala"]);
    const one = entry_extras({ id: "a", kind: "meal", at: "2026-12-07T12:00", recipe, version: "Regular", amount: 1 });
    const two = entry_extras({ id: "b", kind: "meal", at: "2026-12-07T12:00", recipe, version: "Regular", amount: 2 });
    expect(one.protein_g).toBeGreaterThan(5);
    expect(two.protein_g).toBeCloseTo(one.protein_g! * 2, 0);
    expect(one.fruit_veg_servings).toBeGreaterThan(0);
  });
});
