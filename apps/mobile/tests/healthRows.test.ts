// Which rows Home and Explore show: each healthier row has enough recipes, goals decide "For you" and "For your goals"
// the same way, Under 500 calories leaves with "Show calories" off, Dry January shows in January only, and no
// collection appears twice.
import { describe, expect, it } from "vitest";
import {
  explore_collection_order,
  explore_sections,
  for_you_rows,
  general_rows,
  goal_rows,
  home_rows,
  home_sections,
  MIN_ROW_RECIPES,
} from "../src/health/rows";
import { is_dry_january, SHELVES, type ShelfId } from "../src/recipes/shelves";

const ids = Object.keys(SHELVES) as ShelfId[];

describe("the healthier rows", () => {
  it("each have 6 or more library recipes of the right kind", () => {
    for (const [id, kind] of [
      ["healthy-choices", "meal"],
      ["high-protein", "meal"],
      ["under-500", "meal"],
      ["fiber-rich", "meal"],
      ["low-sugar-drinks", "cocktail"],
      ["alcohol-free", "cocktail"],
    ] as const) {
      expect(SHELVES[id].dishes.length, id).toBeGreaterThanOrEqual(MIN_ROW_RECIPES);
      expect(
        SHELVES[id].dishes.every((d) => d.kind === kind),
        id,
      ).toBe(true);
    }
    expect(SHELVES["alcohol-free"].title).toBe("Alcohol-free drinks");
    expect(SHELVES["more-drinks"].title).toBe("More drinks");
  });
  it("keep their order with no goals, and put matching rows first", () => {
    expect(explore_collection_order(ids, [], { january: true })).toEqual(ids);
    const protein = explore_collection_order(ids, ["more-protein"], { january: true });
    expect(protein[0]).toBe("high-protein");
    expect([...protein].sort()).toEqual([...ids].sort());
    expect(explore_collection_order(ids, ["fewer-drinks"], { january: true }).slice(0, 2)).toEqual(["alcohol-free", "dry-january"]);
  });
  it("leave out Under 500 calories while calories are hidden, and Dry January outside January", () => {
    expect(explore_collection_order(ids, [], { show_calories: false, january: true })).not.toContain("under-500");
    expect(explore_collection_order(ids, [])).not.toContain("dry-january");
    expect(is_dry_january(new Date(2027, 0, 15))).toBe(true);
    expect(is_dry_january(new Date(2026, 11, 31))).toBe(false);
    expect(is_dry_january(new Date(2027, 1, 1))).toBe(false);
  });
});

describe("goal rows", () => {
  it("follow the goals' own order, whatever order they were chosen in", () => {
    expect(goal_rows(["quick-cooking", "more-protein"])).toEqual(["high-protein", "quick"]);
    expect(goal_rows(["more-vegetables"])).toEqual(["healthy-choices", "fiber-rich"]);
    expect(goal_rows(["fewer-drinks"])).toEqual(["alcohol-free"]);
    expect(goal_rows(["fewer-drinks"], { january: true })).toEqual(["alcohol-free", "dry-january"]);
    expect(goal_rows([])).toEqual([]);
  });
  it("are the same rows on Home's For you and Explore's For your goals", () => {
    const goals = ["less-sugar", "more-protein"] as const;
    expect(for_you_rows(goals, "both")).toEqual(explore_sections(goals)[0].rows);
    expect(explore_sections(goals)[0].title).toBe("For your goals");
  });
});

describe("Explore sections", () => {
  it("shows Meals then Drinks with no goals, in the listed order", () => {
    const sections = explore_sections([]);
    expect(sections.map((s) => s.title)).toEqual(["Meals", "Drinks"]);
    expect(sections[0].rows.slice(0, 7)).toEqual([
      "healthy-choices",
      "high-protein",
      "under-500",
      "fiber-rich",
      "quick",
      "weekend",
      "brunch",
    ]);
    expect(sections[1].rows).toEqual(["alcohol-free", "low-sugar-drinks", "classics", "more-drinks"]);
  });
  it("never shows a collection twice", () => {
    for (const goals of [[], ["more-vegetables"], ["more-protein", "fewer-drinks", "quick-cooking"]] as const) {
      const rows = explore_sections(goals, { january: true }).flatMap((s) => s.rows);
      expect(new Set(rows).size, goals.join()).toBe(rows.length);
    }
  });
  it("leaves out rows without enough recipes, and empty sections", () => {
    const sections = explore_sections([], {}, (id) => SHELVES[id].dishes[0]?.kind === "meal");
    expect(sections.map((s) => s.key)).toEqual(["meals"]);
  });
});

describe("Home rows", () => {
  it("builds For you from Healthy choices and the mix when there are no goals", () => {
    expect(for_you_rows([], "both")).toEqual(["healthy-choices", "alcohol-free"]);
    expect(for_you_rows([], "meals")).toEqual(["healthy-choices"]);
    const [for_you] = home_rows(20000, [], "both");
    expect(for_you.id).toBe("for-you");
    expect(for_you.note).toBe("Healthy choices · Alcohol-free drinks");
    expect(for_you.cards).toHaveLength(10);
    expect(new Set(for_you.cards.map((c) => c.dish.id)).size).toBe(10);
  });
  it("opens the drinks in For you alcohol-free when they come from an alcohol-free row", () => {
    const [for_you] = home_rows(20000, [], "both");
    for (const card of for_you.cards) expect(card.alcohol_free).toBe(card.dish.kind === "cocktail");
    const rows = home_rows(20000, ["more-protein"], "both");
    for (const card of rows.flatMap((r) => r.cards)) expect(card.alcohol_free).toBe(false);
  });
  it("shows two general rows that For you doesn't cover", () => {
    expect(general_rows([], "both")).toEqual(["quick", "classics"]);
    expect(general_rows(["quick-cooking"], "both")).toEqual(["classics", "weekend"]);
    for (const goals of [[], ["quick-cooking"], ["more-protein", "fewer-drinks"]] as const) {
      const rows = home_rows(20000, goals, "both");
      expect(rows.length).toBe(3);
      expect(for_you_rows(goals, "both").some((id) => rows.some((r) => r.id === id))).toBe(false);
    }
  });
  it("puts Dry January in the second general place in January only", () => {
    expect(general_rows([], "both", { january: true })).toEqual(["quick", "dry-january"]);
    expect(general_rows([], "both")).not.toContain("dry-january");
    expect(general_rows(["fewer-drinks"], "both", { january: true })).not.toContain("dry-january");
  });
  it("hides a row with fewer than 6 recipes", () => {
    const rows = home_rows(20000, [], "both", {}, (id) => (id === "quick" ? SHELVES.quick.dishes.slice(0, 5) : SHELVES[id].dishes));
    expect(rows.map((r) => r.id)).toEqual(["for-you", "classics"]);
  });
  it("orders Home's sections, hiding Recently viewed and Saved while they're empty", () => {
    expect(home_sections({ for_you: true, recent: true, saved: true, rows: true })).toEqual([
      "greeting",
      "search",
      "shortcuts",
      "photo-wall",
      "tonight",
      "for-you",
      "recent",
      "saved",
      "rows",
    ]);
    expect(home_sections({ for_you: true, recent: false, saved: false, rows: true })).not.toContain("recent");
    expect(home_sections({ for_you: true, recent: false, saved: false, rows: true })).not.toContain("saved");
  });
});
