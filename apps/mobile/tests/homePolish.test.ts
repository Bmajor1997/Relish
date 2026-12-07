import { DARK_COLORS, LIGHT_COLORS } from "../src/ui/palette";
import { expect, it, vi } from "vitest";
import { first_name, home_question, planned_home_recipe } from "../src/home/homeCopy";
import { create_meal_plan, day_key, PlanFullError } from "../src/planner/mealPlan";
import { explore_entries } from "../src/recipes/exploreCatalog";
// eslint-disable-next-line @typescript-eslint/naming-convention -- Expo API
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
const now = new Date(2026, 11, 7, 13);
const today = day_key(now);
it.each([
  [4, 59, "Dinner or a drink?"],
  [5, 0, "What's for breakfast?"],
  [10, 59, "What's for breakfast?"],
  [11, 0, "What are you having?"],
  [15, 59, "What are you having?"],
  [16, 0, "What's for dinner?"],
  [20, 59, "What's for dinner?"],
  [21, 0, "Dinner or a drink?"],
  [0, 0, "Dinner or a drink?"],
])("uses the phone's local time at %s:%s", (hour, minute, question) => {
  expect(home_question(new Date(2026, 11, 7, Number(hour), Number(minute)))).toBe(question);
});
it("takes a first name from display name, then name, with no email fallback", () => {
  expect(first_name({ displayName: " Ben Major ", name: "Other Name" })).toBe("Ben");
  expect(first_name({ displayName: " ", name: "Ada Lovelace" })).toBe("Ada");
  expect(first_name({ email: "ben@example.com" })).toBeNull();
  expect(first_name({ displayName: "ben@example.com" })).toBeNull();
  expect(first_name({ name: "ben@example.com" })).toBeNull();
  expect(first_name(null)).toBeNull();
});
const memory = () => {
  const map = new Map<string, string>();
  return {
    getItem: async (key: string) => map.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: async (key: string) => {
      map.delete(key);
    },
  };
};
const candidates = explore_entries(null)
  .slice(0, 8)
  .map((entry) => ({ kind: entry.dish.kind, recipe: entry.recipe, bundled_id: entry.dish.id }));
it("adds a pairing atomically, deduplicates existing entries and undoes only its own unchanged additions", async () => {
  const plan = create_meal_plan(memory(), "test", { now: () => now });
  const target = { day: today, meal: "dinner" as const };
  await plan.add(target, candidates[0]);
  const receipt = await plan.add_many(target, candidates.slice(0, 2));
  expect(receipt.entries).toHaveLength(2);
  expect(receipt.added).toHaveLength(1);
  await plan.add(target, candidates[2]);
  await plan.remove_unchanged(receipt.added);
  expect((await plan.list()).map((entry) => entry.recipe.title)).toEqual([candidates[0].recipe.title, candidates[2].recipe.title]);
  const added = await plan.add_many(target, [candidates[3]]);
  await plan.move(added.added[0].id, { ...target, meal: "lunch" });
  await plan.remove_unchanged(added.added);
  expect((await plan.list()).find((entry) => entry.id === added.added[0].id)?.meal).toBe("lunch");
});
it("leaves the entire plan unchanged when the pairing would exceed a meal's limit", async () => {
  const plan = create_meal_plan(memory(), "limit", { now: () => now });
  const target = { day: today, meal: "dinner" as const };
  await plan.add_many(target, candidates.slice(0, 5));
  const before = await plan.list();
  await expect(plan.add_many(target, candidates.slice(5, 7))).rejects.toBeInstanceOf(PlanFullError);
  expect(await plan.list()).toEqual(before);
});
it("prefers today's dinner, otherwise the next planned meal, and never yesterday's plan", async () => {
  const plan = create_meal_plan(memory(), "choose", { now: () => now });
  await plan.add({ day: today, meal: "breakfast" }, candidates[0]);
  await plan.add({ day: today, meal: "snack" }, candidates[1]);
  expect(planned_home_recipe(await plan.list(), now)?.meal).toBe("snack");
  await plan.add({ day: today, meal: "dinner" }, candidates[2]);
  expect(planned_home_recipe(await plan.list(), now)?.meal).toBe("dinner");
  expect(planned_home_recipe(await plan.list(), new Date(2026, 11, 8))).toBeNull();
});
it("keeps white hero titles above 4.5:1 over even a completely white photo", () => {
  for (const colors of [DARK_COLORS, LIGHT_COLORS]) {
    const match = colors.photoShade.match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/)!;
    expect(match).toBeTruthy();
    const alpha = Number(match[4]);
    const background = [1, 2, 3].map((index) => (Number(match[index]) * alpha + 255 * (1 - alpha)) / 255);
    const linear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    const luminance = background.reduce((sum, value, index) => sum + linear(value) * [0.2126, 0.7152, 0.0722][index], 0);
    expect(colors.photoText).toBe("#FFFFFF");
    expect(1.05 / (luminance + 0.05)).toBeGreaterThanOrEqual(4.5);
  }
});
