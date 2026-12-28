// 100% fruit juice counts as fruit, once a day: a glass is one fruit serving, and more juice that day adds nothing.
import { expect, it } from "vitest";
import { extra_totals, more_parts } from "../src/health/logFacts";
import { extras_summary } from "../src/log/extras";
import { create_portion_log } from "../src/log/portionLog";

const glass = { protein_g: 2, fiber_g: 0, fruit_servings: 0, veg_servings: 0, juice_servings: 1.6 };

it("counts a glass of 100% juice as one fruit serving, and only once a day", () => {
  expect(extra_totals([glass]).fruit_servings).toBe(1);
  // Two glasses and an apple: one serving from juice plus the apple.
  const day = extra_totals([glass, glass, { protein_g: 0, fiber_g: 4, fruit_servings: 2.3, veg_servings: 0 }]);
  expect(day.fruit_servings).toBeCloseTo(3.3);
  // Half a glass is half a serving.
  expect(extra_totals([{ ...glass, juice_servings: 0.5 }]).fruit_servings).toBe(0.5);
  // Juice never shows as its own row: just Fruit.
  expect(more_parts(extra_totals([glass]), 0).map((p) => `${p.label} ${p.value}`)).toContain("Fruit 1 serving");
  expect(more_parts(extra_totals([glass]), 0).map((p) => p.label)).not.toContain("Fruit juice");
  expect(extras_summary(glass)).toBe("About 2 g protein · 0 g fiber · 1 serving of fruit");
});

it("caps juice per day in the Weekly Wrap, not per week", async () => {
  const values = new Map<string, string>();
  let id = 0;
  const log = create_portion_log(
    {
      getItem: async (key) => values.get(key) ?? null,
      setItem: async (key, value) => void values.set(key, value),
      removeItem: async (key) => void values.delete(key),
    },
    "ben",
    { new_id: () => String(++id) },
  );
  for (const at of ["2026-12-14T08:00", "2026-12-14T12:00", "2026-12-15T08:00"])
    await log.add_manual({ kind: "cocktail", at, name: "Orange juice", calories: 110, extras: glass });
  const wrap = await log.get_sunday_wrap(new Date(2026, 11, 20, 6));
  // Monday's two glasses count once, plus Tuesday's glass.
  expect(wrap?.fruit).toBe(2);
});

it("keeps unknown fruit unknown with zero juice, and marks positive juice alone as a minimum", async () => {
  const item = { ...glass, fruit_servings: null, juice_servings: 0 };
  const fruit = (juice_servings: number) =>
    more_parts(extra_totals([{ ...item, juice_servings }]), 0).find((part) => part.key === "fruit_servings");
  expect(fruit(0)?.spoken).toBe("not known");
  expect(fruit(1)?.spoken).toBe("at least 1 serving, partial");
  const values = new Map<string, string>();
  const log = create_portion_log(
    {
      getItem: async (key) => values.get(key) ?? null,
      setItem: async (key, value) => void values.set(key, value),
      removeItem: async (key) => void values.delete(key),
    },
    "ben",
    { new_id: () => "a" },
  );
  await log.add_manual({ kind: "meal", at: "2026-12-14T08:00", name: "Fruit dessert", calories: 110, extras: item });
  expect(await log.get_sunday_wrap(new Date(2026, 11, 20, 6))).toMatchObject({ fruit: null, fruit_partial: true });
});
