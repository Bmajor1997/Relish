// The healthier-choices rules (src/health): each threshold at, above and below its line, unknown numbers never
// counting, goals that only tilt an order, the "meaningfully lighter" rule, standard drinks, the alcohol-free nights,
// the week's summary and balanced picks, "Use soon" produce, the calorie goal bounds and the weekly look-back.
import { describe, expect, it } from "vitest";
import lighter_versions from "../src/recipes/collectionLighter.json";
import recipes from "../src/recipes/collection.json";
import { built_facts, NUTRIENT_KEYS, type NutrientValues } from "../src/recipes/nutrition";
import { parse_recipe } from "../src/recipes/parse";
import type { Ingredient, Recipe } from "../src/recipes/types";
import { BADGE_LABELS, card_badges, recipe_badges } from "../src/health/badges";
import { drink_line, ingredient_ml, round_to_step, standard_drinks, standard_drinks_text, typical_abv } from "../src/health/drinks";
import type { HealthFacts } from "../src/health/facts";
import { goal_score, meets_goal, tilt_by_goals, toggle_goal } from "../src/health/goals";
import { is_meaningfully_lighter, lighter_comparison } from "../src/health/lighter";
import {
  check_calorie_goal,
  extra_part,
  extra_totals,
  fruit_veg_servings,
  main_parts,
  more_parts,
  LOW_GOAL_MESSAGE,
  monday_to_sunday,
  week_look_back,
  type DaySummary,
} from "../src/health/logFacts";
import { alcohol_free_count, alcohol_free_nights, seeded_random, suggest_alcohol_free } from "../src/health/pairing";
import { produce_kind, use_soon } from "../src/health/produce";
import * as R from "../src/health/rules";
import { is_healthy_choice, is_veggie_packed, meal_badge_count } from "../src/health/healthyChoice";
import {
  main_protein,
  needs_side_salad,
  plan_balanced_week,
  side_for,
  swap_pick,
  veggie_target,
  week_summary,
  type Protein,
  type WeekCandidate,
} from "../src/health/week";

const values = (v: Partial<NutrientValues>): NutrientValues =>
  Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, v[k] ?? null])) as NutrientValues;
const meal = (v: Partial<NutrientValues>, extra: Partial<HealthFacts> = {}): HealthFacts => ({
  kind: "meal",
  per_serving: values(v),
  at_least: [],
  veg_g: null,
  fruit_g: null,
  alcoholic: false,
  minutes: 45,
  plant_forward: false,
  ...extra,
});
const drink = (v: Partial<NutrientValues>, extra: Partial<HealthFacts> = {}): HealthFacts => ({
  ...meal(v),
  kind: "cocktail",
  alcoholic: true,
  minutes: 3,
  ...extra,
});
const line = (text: string): Ingredient => {
  const [amount, unit, item] = text.split("|");
  return { amount, unit, item };
};

describe("badges", () => {
  it("High protein: 25 g at the line, above and below, and only for meals", () => {
    expect(recipe_badges(meal({ protein_g: 25 }))).toContain("high-protein");
    expect(recipe_badges(meal({ protein_g: 40 }))).toContain("high-protein");
    expect(recipe_badges(meal({ protein_g: 24.9 }))).not.toContain("high-protein");
    expect(recipe_badges(drink({ protein_g: 30 }))).not.toContain("high-protein");
  });
  it("Fiber-rich: 6 g at the line, above and below", () => {
    expect(recipe_badges(meal({ fiber_g: 6 }))).toContain("fiber-rich");
    expect(recipe_badges(meal({ fiber_g: 9 }))).toContain("fiber-rich");
    expect(recipe_badges(meal({ fiber_g: 5.9 }))).not.toContain("fiber-rich");
  });
  it("Under 500 calories: under the line only, meals only, never from a minimum", () => {
    expect(recipe_badges(meal({ calories: 499 }))).toContain("under-500");
    expect(recipe_badges(meal({ calories: 500 }))).not.toContain("under-500");
    expect(recipe_badges(meal({ calories: 650 }))).not.toContain("under-500");
    expect(recipe_badges(meal({ calories: 300 }, { at_least: ["calories"] }))).not.toContain("under-500");
    expect(recipe_badges(drink({ calories: 120 }))).not.toContain("under-500");
  });
  it("Veggie-packed: about 150 g of vegetables a serving", () => {
    expect(recipe_badges(meal({}, { veg_g: 150 }))).toContain("veggie-packed");
    expect(recipe_badges(meal({}, { veg_g: 220 }))).toContain("veggie-packed");
    expect(recipe_badges(meal({}, { veg_g: 149 }))).not.toContain("veggie-packed");
  });
  it("Low sugar: drinks with 8 g or less, never from a minimum", () => {
    expect(recipe_badges(drink({ sugar_g: 8 }))).toContain("low-sugar");
    expect(recipe_badges(drink({ sugar_g: 2 }))).toContain("low-sugar");
    expect(recipe_badges(drink({ sugar_g: 8.1 }))).not.toContain("low-sugar");
    expect(recipe_badges(drink({ sugar_g: 3 }, { at_least: ["sugar_g"] }))).not.toContain("low-sugar");
    expect(recipe_badges(meal({ sugar_g: 2 }))).not.toContain("low-sugar");
  });
  it("Alcohol-free: drinks without alcohol", () => {
    expect(recipe_badges(drink({}, { alcoholic: false }))).toContain("alcohol-free");
    expect(recipe_badges(drink({}))).not.toContain("alcohol-free");
  });
  it("gives nothing from incomplete nutrition", () => {
    expect(recipe_badges({ ...meal({}), per_serving: null })).toEqual([]);
    expect(recipe_badges(meal({ protein_g: null, fiber_g: null, calories: null }))).toEqual([]);
  });
  it("leaves out calorie badges when calories are hidden", () => {
    expect(recipe_badges(meal({ calories: 400, protein_g: 30 }), false)).toEqual(["high-protein"]);
  });
  it("on a card: Healthy choice or Alcohol-free first, then the person's goals; one in a row, two in a grid", () => {
    const all = recipe_badges(meal({ protein_g: 30, fiber_g: 8, calories: 420, saturated_fat_g: 4, sodium_mg: 500 }, { veg_g: 200 }));
    expect(all).toEqual(["healthy-choice", "high-protein", "fiber-rich", "under-500", "veggie-packed"]);
    expect(card_badges(all, [])).toEqual(["healthy-choice"]);
    expect(card_badges(all, [], R.ROW_CARD_BADGE_LIMIT)).toEqual(["healthy-choice"]);
    expect(card_badges(all, ["more-vegetables"])).toEqual(["healthy-choice", "veggie-packed"]);
    expect(card_badges(all, ["more-vegetables"], R.ROW_CARD_BADGE_LIMIT)).toEqual(["healthy-choice"]);
    const protein_only = recipe_badges(meal({ protein_g: 30, calories: 700, fiber_g: 1 }));
    expect(card_badges(protein_only, [])).toEqual([]);
    expect(card_badges(protein_only, ["more-protein"], R.ROW_CARD_BADGE_LIMIT)).toEqual(["high-protein"]);
    expect(card_badges(recipe_badges(drink({}, { alcoholic: false })), ["less-sugar"], R.GRID_CARD_BADGE_LIMIT)[0]).toBe("alcohol-free");
    expect(R.ROW_CARD_BADGE_LIMIT).toBe(1);
    expect(R.GRID_CARD_BADGE_LIMIT).toBe(2);
  });
  it("says what it means in words, with no judging words", () => {
    for (const label of Object.values(BADGE_LABELS)) expect(label).not.toMatch(/good|bad|clean|junk|guilt|unhealthy|healthier/i);
    // "Healthy" only ever as the one named idea, never as a judgment of other food.
    expect(Object.values(BADGE_LABELS).filter((label) => /healthy/i.test(label))).toEqual(["Healthy choice"]);
  });
});

describe("Healthy choice", () => {
  const light = { saturated_fat_g: 4, sodium_mg: 500 };
  it("needs two of High protein, Fiber-rich, Under 500 and Veggie-packed", () => {
    expect(is_healthy_choice(meal({ ...light, protein_g: 30, fiber_g: 8 }))).toBe(true);
    expect(is_healthy_choice(meal({ ...light, protein_g: 30, calories: 450 }))).toBe(true);
    expect(is_healthy_choice(meal({ ...light, fiber_g: 8 }, { veg_g: 200 }))).toBe(true);
    expect(is_healthy_choice(meal({ ...light, protein_g: 30, calories: 700, fiber_g: 1 }))).toBe(false);
    expect(R.HEALTHY_CHOICE_MIN_BADGES).toBe(2);
  });
  it("leaves out meals over the saturated fat or sodium limits, or when either is unknown", () => {
    const base = { protein_g: 30, fiber_g: 8 };
    expect(
      is_healthy_choice(meal({ ...base, saturated_fat_g: R.HEALTHY_CHOICE_MAX_SAT_FAT_G, sodium_mg: R.HEALTHY_CHOICE_MAX_SODIUM_MG })),
    ).toBe(true);
    expect(is_healthy_choice(meal({ ...base, saturated_fat_g: 10.5, sodium_mg: 500 }))).toBe(false);
    expect(is_healthy_choice(meal({ ...base, saturated_fat_g: 4, sodium_mg: 801 }))).toBe(false);
    expect(is_healthy_choice(meal({ ...base, sodium_mg: 500 }))).toBe(false);
    expect(
      is_healthy_choice(
        meal(
          { ...base, saturated_fat_g: 4 },
          { at_least: ["sodium_mg"], per_serving: values({ ...base, saturated_fat_g: 4, sodium_mg: 300 }) },
        ),
      ),
    ).toBe(false);
  });
  it("counts Under 500 even while calories are hidden, but the badge itself stays off", () => {
    const facts = meal({ ...light, protein_g: 30, calories: 450 });
    expect(is_healthy_choice(facts)).toBe(true);
    expect(recipe_badges(facts, false)).toEqual(["healthy-choice", "high-protein"]);
    expect(meal_badge_count(facts)).toBe(2);
  });
  it("is for meals only", () => {
    expect(is_healthy_choice(drink({ ...light, protein_g: 30, fiber_g: 8, calories: 100 }))).toBe(false);
    expect(recipe_badges(drink({ ...light, protein_g: 30, fiber_g: 8, calories: 100 }))).not.toContain("healthy-choice");
  });
  it("counts a vegetable-forward meal as Veggie-packed", () => {
    expect(is_veggie_packed(meal({}, { plant_forward: true }))).toBe(true);
    expect(is_veggie_packed(meal({}, { veg_g: R.VEGGIE_PACKED_MIN_G }))).toBe(true);
    expect(is_veggie_packed(meal({}, { veg_g: R.VEGGIE_PACKED_MIN_G - 1 }))).toBe(false);
  });
});

describe("goal_score", () => {
  const rich = meal({ protein_g: 40, sugar_g: 4 }, { minutes: 25, veg_g: 160 });
  it("changes nothing with no goals", () => {
    expect(goal_score(rich, [])).toBe(0);
    const items = ["a", "b", "c", "d", "e", "f"];
    expect(tilt_by_goals(items, () => 0)).toEqual(items);
  });
  it("counts each goal a recipe meets", () => {
    expect(goal_score(rich, ["more-protein"])).toBe(1);
    expect(goal_score(rich, ["more-protein", "more-vegetables", "less-sugar", "quick-cooking"])).toBe(4);
    expect(goal_score(meal({ protein_g: 10 }), ["more-protein"])).toBe(0);
    expect(meets_goal(drink({}, { alcoholic: false }), "fewer-drinks")).toBe(true);
    expect(meets_goal(drink({}), "fewer-drinks")).toBe(false);
  });
  it("never counts unknown nutrition", () => {
    expect(goal_score({ ...rich, per_serving: null, veg_g: null }, ["more-protein", "more-vegetables", "less-sugar"])).toBe(0);
  });
  it("only tilts an order and never removes anything", () => {
    const items = Array.from({ length: 10 }, (_, i) => i);
    const out = tilt_by_goals(items, (i) => (i === 9 ? 1 : 0));
    expect([...out].sort((a, b) => a - b)).toEqual(items);
    expect(out.indexOf(9)).toBe(9 - R.GOAL_TILT_PLACES);
  });
  it("toggles choices, with None of these clearing them", () => {
    expect(toggle_goal([], "more-protein")).toEqual(["more-protein"]);
    expect(toggle_goal(["more-protein"], "more-protein")).toEqual([]);
    expect(toggle_goal(["more-protein", "less-sugar"], null)).toEqual([]);
  });
});

describe("the Lighter version", () => {
  const regular = values({ calories: 600, protein_g: 30, saturated_fat_g: 10, sugar_g: 10, fiber_g: 4 });
  it("needs 15% fewer calories, or 30% less saturated fat or sugar", () => {
    expect(is_meaningfully_lighter(regular, { ...regular, calories: 510 })).toBe(true);
    expect(is_meaningfully_lighter(regular, { ...regular, calories: 511 })).toBe(false);
    expect(is_meaningfully_lighter(regular, { ...regular, saturated_fat_g: 7 })).toBe(true);
    expect(is_meaningfully_lighter(regular, { ...regular, saturated_fat_g: 7.1 })).toBe(false);
    expect(is_meaningfully_lighter(regular, { ...regular, sugar_g: 7 })).toBe(true);
  });
  it("without losing more than 20% of the protein", () => {
    expect(is_meaningfully_lighter(regular, { ...regular, calories: 400, protein_g: 24 })).toBe(true);
    expect(is_meaningfully_lighter(regular, { ...regular, calories: 400, protein_g: 23.9 })).toBe(false);
  });
  it("never counts unknown numbers", () => {
    expect(is_meaningfully_lighter(regular, { ...regular, calories: null })).toBe(false);
    expect(is_meaningfully_lighter(regular, { ...regular, calories: 300, protein_g: null })).toBe(false);
  });
  it("says what changed", () => {
    const light = { ...regular, calories: 420, fiber_g: 7, saturated_fat_g: 4 };
    expect(lighter_comparison(regular, light)).toBe("Lighter: 420 calories (was 600) · 3 g more fiber");
    expect(lighter_comparison(regular, light, false)).toBe("Lighter: 6 g less saturated fat · 3 g more fiber");
  });
  it("every written lighter version is meaningfully lighter by the build's own numbers", () => {
    const written = lighter_versions as Record<string, unknown>;
    expect(Object.keys(written).length).toBeGreaterThanOrEqual(10);
    for (const [id, raw] of Object.entries(written)) {
      const before = built_facts(parse_recipe((recipes as Record<string, unknown>)[id]))?.nutrition?.per_serving;
      const after = built_facts(parse_recipe(raw))?.nutrition?.per_serving;
      expect(before, `${id} regular numbers`).toBeTruthy();
      expect(after, `${id} lighter numbers`).toBeTruthy();
      expect(is_meaningfully_lighter(before!, after!), id).toBe(true);
    }
  });
});

describe("standard drinks", () => {
  const recipe = (lines: string[], alcoholic = true, servings = 1): Recipe =>
    ({ servings, ingredients: lines.map(line), cocktail: { alcoholic } }) as unknown as Recipe;
  it("works alcohol out from volume and a typical strength", () => {
    // 2 oz at 40%: 59.1 ml × 0.4 × 0.789 = 18.7 g, 1.33 standard drinks, shown as 1.5.
    expect(standard_drinks(recipe(["2|oz|vodka", "4|oz|ginger beer", "1/2|oz|fresh lime juice"]))).toEqual({
      alcohol_free: false,
      value: 1.5,
      at_least: false,
    });
    expect(typical_abv("London dry gin")).toBe(0.4);
    expect(typical_abv("sweet vermouth")).toBe(0.17);
    expect(typical_abv("dry white wine")).toBe(0.12);
    expect(typical_abv("cold beer")).toBe(0.05);
    expect(typical_abv("ginger beer")).toBe(0);
    expect(typical_abv("non-alcoholic gin")).toBe(0);
    expect(typical_abv("vanilla extract")).toBe(0);
  });
  it("rounds to the nearest half", () => {
    expect(round_to_step(1.24)).toBe(1);
    expect(round_to_step(1.25)).toBe(1.5);
    expect(round_to_step(1.74)).toBe(1.5);
    expect(round_to_step(0.2)).toBe(0);
  });
  it("divides by the servings, reads bottle sizes and marks unmeasured pours", () => {
    expect(ingredient_ml(line("1|bottle (12 oz)|Mexican lager"))).toBeCloseTo(354.9, 0);
    expect(standard_drinks(recipe(["6|oz|gin"], true, 3))).toMatchObject({ value: 1.5 });
    expect(standard_drinks(recipe(["1|oz|gin", "|top with|champagne"]))).toMatchObject({ at_least: true });
  });
  it("calls an alcohol-free drink Alcohol-free", () => {
    expect(standard_drinks(recipe(["4|oz|ginger beer"], false))).toEqual({ alcohol_free: true });
    expect(standard_drinks_text({ alcohol_free: true })).toBe("Alcohol-free");
    expect(standard_drinks_text({ alcohol_free: false, value: 1, at_least: false })).toBe("1 standard drink");
    expect(standard_drinks_text({ alcohol_free: false, value: 0, at_least: false })).toBe("Less than half a standard drink");
    expect(drink_line(182.4, { alcohol_free: false, value: 1.5, at_least: false })).toBe("182 calories · 1.5 standard drinks");
    expect(drink_line(182.4, { alcohol_free: false, value: 1.5, at_least: false }, false)).toBe("1.5 standard drinks");
  });
});

describe("alcohol-free nights", () => {
  it("picks exactly the given number of nights from a seeded random source", () => {
    const a = alcohol_free_nights(seeded_random(42), 2);
    expect(a.size).toBe(2);
    expect(alcohol_free_nights(seeded_random(42), 2)).toEqual(a);
    for (const n of a) expect(n).toBeGreaterThanOrEqual(0);
  });
  it("suggests alcohol-free on 2 nights in 7, or 5 with Fewer drinks, every week", () => {
    expect(alcohol_free_count([])).toBe(R.ALCOHOL_FREE_NIGHTS);
    expect(alcohol_free_count(["fewer-drinks"])).toBe(R.ALCOHOL_FREE_NIGHTS_FEWER_DRINKS);
    for (let week = 0; week < 20; week++) {
      const days = Array.from({ length: 7 }, (_, i) => (week + 3000) * 7 + i);
      expect(days.filter((d) => suggest_alcohol_free(d, [])).length).toBe(2);
      expect(days.filter((d) => suggest_alcohol_free(d, ["fewer-drinks"])).length).toBe(5);
    }
  });
});

describe("the planner", () => {
  const facts = (extra: Partial<HealthFacts> = {}, v: Partial<NutrientValues> = {}) => meal(v, extra);
  it("finds a dinner's main protein from its ingredients, not its sauce or broth", () => {
    expect(main_protein({ ingredients: [line("2|tbsp|fish sauce"), line("1|lb|chicken thighs")] })).toBe("chicken");
    expect(main_protein({ ingredients: [line("4|cups|chicken broth"), line("1|can|chickpeas")] })).toBe("beans");
    expect(main_protein({ ingredients: [line("1|lb|shrimp")] })).toBe("seafood");
    expect(main_protein({ ingredients: [line("4||eggs")] })).toBe("eggs");
    expect(main_protein({ ingredients: [line("1|head|broccoli")] })).toBeNull();
  });
  it("summarizes only what is there, counting Healthy choice dinners in the badge's own words", () => {
    const light = { saturated_fat_g: 3, sodium_mg: 500 };
    expect(
      week_summary([
        { facts: facts({ veg_g: 200 }, { ...light, fiber_g: 8 }), protein: "beans" },
        { facts: facts({ plant_forward: true }), protein: null },
        { facts: facts({}, { ...light, protein_g: 35, calories: 450 }), protein: "fish" },
        { facts: facts({}, { protein_g: 30 }), protein: "chicken" },
        { facts: facts({ veg_g: 155 }, { ...light, calories: 400 }), protein: "tofu" },
      ]),
    ).toBe("This week: 3 healthy-choice dinners, 1 fish, 2 high-protein");
    expect(week_summary([{ facts: facts({ veg_g: 200 }, { ...light, fiber_g: 8 }), protein: null }])).toBe(
      "This week: 1 healthy-choice dinner",
    );
    // Vegetables alone aren't a Healthy choice, and the summary never says "vegetable-rich".
    expect(week_summary([{ facts: facts({ veg_g: 200 }), protein: null }])).toBeNull();
    expect(week_summary([{ facts: facts(), protein: "beef" }])).toBeNull();
    expect(week_summary([])).toBeNull();
  });
  const candidates: WeekCandidate<string>[] = [
    ...["a", "b", "c", "d"].map((k) => ({ item: k, key: k, protein: "chicken" as Protein, veggie_forward: false, score: 0 })),
    ...["e", "f"].map((k) => ({ item: k, key: k, protein: "beef" as Protein, veggie_forward: false, score: 0 })),
    ...["g", "h", "i"].map((k) => ({ item: k, key: k, protein: "beans" as Protein, veggie_forward: true, score: 0 })),
    { item: "j", key: "j", protein: null, veggie_forward: true, score: 0 },
  ];
  const none = { keys: [], proteins: [], veggie_forward: 0 };
  const days = ["d1", "d2", "d3", "d4", "d5", "d6", "d7"];
  it("fills empty days with no repeats, at most 2 of a protein and at least 2 vegetable-rich dinners", () => {
    for (let seed = 1; seed < 30; seed++) {
      const picks = plan_balanced_week(days, candidates, none, seeded_random(seed));
      expect(picks.length).toBe(7);
      expect(new Set(picks.map((p) => p.pick.key)).size).toBe(7);
      const per: Record<string, number> = {};
      for (const p of picks) if (p.pick.protein) per[p.pick.protein] = (per[p.pick.protein] ?? 0) + 1;
      expect(Math.max(...Object.values(per))).toBeLessThanOrEqual(R.MAX_SAME_PROTEIN);
      expect(picks.filter((p) => p.pick.veggie_forward).length).toBeGreaterThanOrEqual(R.MIN_VEGGIE_FORWARD_DINNERS);
      expect(picks.map((p) => p.day)).toEqual(days);
    }
  });
  it("counts what's already planned and leaves a day empty when nothing fits", () => {
    const so_far = { keys: ["a", "g"], proteins: ["chicken", "chicken"] as Protein[], veggie_forward: 1 };
    const picks = plan_balanced_week(days, candidates, so_far, seeded_random(3));
    expect(picks.some((p) => p.pick.protein === "chicken")).toBe(false);
    expect(picks.some((p) => ["a", "g"].includes(p.pick.key))).toBe(false);
    expect(picks.length).toBeLessThan(7);
    expect(veggie_target(1, none)).toBe(0);
    expect(veggie_target(4, none)).toBe(2);
    expect(veggie_target(7, so_far)).toBe(1);
  });
  it("only picks from the candidates it's given, so diet settings filter them first", () => {
    const vegetarian = candidates.filter((c) => c.protein === "beans" || c.protein === null);
    const picks = plan_balanced_week(days, vegetarian, none, seeded_random(9));
    expect(picks.every((p) => vegetarian.includes(p.pick))).toBe(true);
  });
  it("swaps one pick for another that keeps the rules", () => {
    const picks = plan_balanced_week(days.slice(0, 3), candidates, none, seeded_random(5)).map((p) => p.pick);
    const swapped = swap_pick(picks, 0, candidates, none, 3, seeded_random(6))!;
    expect(picks.map((p) => p.key)).not.toContain(swapped.key);
    if (picks[0].veggie_forward && picks.filter((p) => p.veggie_forward).length <= veggie_target(3, none))
      expect(swapped.veggie_forward).toBe(true);
  });
  it("offers a side salad only under a dinner with few vegetables, the same one each time", () => {
    expect(needs_side_salad(facts({ veg_g: 40 }))).toBe(true);
    expect(needs_side_salad(facts({ veg_g: 75 }))).toBe(false);
    expect(needs_side_salad(facts({ veg_g: null }))).toBe(false);
    expect(needs_side_salad(facts({ veg_g: 10, plant_forward: true }))).toBe(false);
    expect(side_for("lasagna", ["x", "y", "z"])).toBe(side_for("lasagna", ["x", "y", "z"]));
    expect(side_for("lasagna", [])).toBeNull();
  });
});

describe("Use soon", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  const added = (days: number) => new Date(now.getTime() - days * 86400000).toISOString();
  it("knows the kind of produce", () => {
    expect(produce_kind("baby spinach")).toBe("leafy");
    expect(produce_kind("cilantro")).toBe("leafy");
    expect(produce_kind("strawberries")).toBe("berries");
    expect(produce_kind("zucchini")).toBe("vegetable");
    expect(produce_kind("carrots")).toBe("firm");
    expect(produce_kind("apples")).toBe("firm");
    expect(produce_kind("rice")).toBeNull();
    expect(produce_kind("frozen peas")).toBeNull();
  });
  it("says Use soon after the typical days, and not before", () => {
    for (const [name, days] of [
      ["spinach", R.USE_SOON_DAYS.leafy],
      ["blueberries", R.USE_SOON_DAYS.berries],
      ["broccoli", R.USE_SOON_DAYS.vegetable],
      ["carrots", R.USE_SOON_DAYS.firm],
    ] as const) {
      expect(use_soon({ name, added_at: added(days) }, now), `${name} at ${days}`).toBe(true);
      expect(use_soon({ name, added_at: added(days - 1) }, now), `${name} at ${days - 1}`).toBe(false);
    }
    expect(use_soon_days_are([4, 4, 7, 14])).toBe(true);
    expect(use_soon({ name: "rice", added_at: added(100) }, now)).toBe(false);
    expect(use_soon({ name: "spinach" }, now)).toBe(false);
  });
});
const use_soon_days_are = (days: number[]) =>
  JSON.stringify([R.USE_SOON_DAYS.leafy, R.USE_SOON_DAYS.berries, R.USE_SOON_DAYS.vegetable, R.USE_SOON_DAYS.firm]) ===
  JSON.stringify(days);

describe("the log", () => {
  it("keeps a calorie goal between 1,200 and 6,000", () => {
    expect(check_calorie_goal(1200)).toEqual({ ok: true, goal: 1200 });
    expect(check_calorie_goal(1199)).toEqual({ ok: false, message: LOW_GOAL_MESSAGE });
    expect(check_calorie_goal(6000)).toEqual({ ok: true, goal: 6000 });
    expect(check_calorie_goal(6001).ok).toBe(false);
    expect(check_calorie_goal(Number.NaN).ok).toBe(false);
  });
  it("adds up protein, fiber and fruit and veg, keeping unknowns apart", () => {
    const totals = extra_totals([
      { protein_g: 30, fiber_g: 5, fruit_veg_servings: 2 },
      { protein_g: null, fiber_g: null, fruit_veg_servings: null },
      { protein_g: 12.4, fiber_g: 3, fruit_veg_servings: 1.5 },
    ]);
    expect(totals).toMatchObject({
      entries: 3,
      protein_g: 42.4,
      fiber_g: 8,
      fruit_veg_servings: 3.5,
      missing: 1,
      known: { protein_g: 2, fiber_g: 2, fruit_veg_servings: 2, carbs_g: 0, fat_g: 0 },
    });
    expect([...main_parts(totals), ...more_parts(totals, 1)].map((p) => `${p.label} ${p.value}`)).toEqual([
      "Protein At least 42 g (partial)",
      "Carbs —",
      "Fat —",
      "Sugar —",
      "Fiber At least 8 g (partial)",
      "Saturated fat —",
      "Sodium —",
      "Fruit and veg At least 3.5 servings (partial)",
      "Water 1 glass",
    ]);
    expect(fruit_veg_servings(160, 0)).toBe(2);
    expect(fruit_veg_servings(null, null)).toBeNull();
  });
  it("looks back over Monday to Sunday with plain facts", () => {
    expect(monday_to_sunday(new Date(2026, 11, 9))).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
    ]);
    const day = (d: string, entries: number, calories: number | null, protein: number, water: number): DaySummary => ({
      day: d,
      entries,
      calories,
      extras: extra_totals(
        Array.from({ length: entries }, () => ({ protein_g: protein / entries, fiber_g: 10 / entries, fruit_veg_servings: 2 / entries })),
      ),
      water,
    });
    const days = [day("a", 2, 1800, 80, 4), day("b", 3, 2200, 100, 2), day("c", 0, null, 0, 0)];
    const facts = week_look_back(days);
    expect(facts).toEqual([
      "You logged something on 2 of 3 days.",
      "Calories: about 2,000 a day.",
      "Protein: about 90 g a day.",
      "Fiber: about 10 g a day.",
      "Fruit and veg: about 2 servings a day.",
      "Water: 6 glasses in all.",
    ]);
    expect(week_look_back(days, false).some((f) => /calorie/i.test(f))).toBe(false);
    for (const f of facts) expect(f).not.toMatch(/streak|score|grade|great|well done|over|under/i);
    expect(week_look_back([day("a", 0, null, 0, 0)])).toEqual([]);
  });
});

it("omits unknown weekly nutrients and qualifies averages based only on complete days", () => {
  const summary = (
    day: string,
    items: { protein_g: number | null; fiber_g: number | null; fruit_veg_servings: number | null }[],
  ): DaySummary => ({ day, entries: items.length, calories: null, extras: extra_totals(items), water: 0 });
  const unknown = { protein_g: null, fiber_g: null, fruit_veg_servings: null };
  expect(week_look_back([summary("a", [unknown])], false)).toEqual(["You logged something on 1 of 1 day."]);
  const mixed = week_look_back([summary("a", [{ protein_g: 20, fiber_g: null, fruit_veg_servings: 0 }]), summary("b", [unknown])], false);
  expect(mixed).toContain("Protein: about 20 g a day (1 of 2 logged days with complete details).");
  expect(mixed.some((line) => line.startsWith("Fiber:"))).toBe(false);
  expect(mixed).toContain("Fruit and veg: about 0 servings a day (1 of 2 logged days with complete details).");
  expect(week_look_back([summary("a", [{ protein_g: 20, fiber_g: 5, fruit_veg_servings: 1 }, unknown])], false)).toEqual([
    "You logged something on 1 of 1 day.",
  ]);
});

it("daily nutrient displays hide unknown numbers, and keep partial and measured zero values apart", () => {
  const unknown = { protein_g: null, fiber_g: null, fruit_veg_servings: null };
  // Nothing logged today knows it: "—" on screen and "not known" for screen readers, never "0 g".
  const nothing = main_parts(extra_totals([unknown]));
  expect(nothing.map((p) => p.value)).toEqual(["—", "—", "—"]);
  expect(nothing.map((p) => p.spoken)).toEqual(["not known", "not known", "not known"]);
  expect(main_parts(extra_totals([])).map((p) => p.value)).toEqual(["—", "—", "—"]);
  const partial = extra_totals([{ protein_g: 20, fiber_g: null, fruit_veg_servings: 0 }, unknown]);
  expect(extra_part(partial, "protein_g")).toMatchObject({ value: "At least 20 g (partial)", spoken: "at least 20 grams, partial" });
  expect(more_parts(partial, 0).map((p) => p.value)).toEqual(["—", "—", "—", "—", "At least 0 servings (partial)", "0 glasses"]);
  const zero = extra_totals([{ protein_g: 0, fiber_g: 0, fruit_veg_servings: 0, carbs_g: 0, fat_g: 0, sodium_mg: 0 }]);
  expect(main_parts(zero).map((p) => p.value)).toEqual(["0 g", "0 g", "0 g"]);
  expect(extra_part(zero, "sodium_mg")).toMatchObject({ value: "0 mg", spoken: "0 milligrams" });
  expect(extra_part(extra_totals([{ ...unknown, sodium_mg: 1234.4 }]), "sodium_mg").value).toBe("1,234 mg");
});
