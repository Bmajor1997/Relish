// Explore's healthier rows and Home's Dry January: each row has enough recipes, goals move matching rows up, Under 500
// calories leaves with "Show calories" off, and Dry January appears in January only.
import { describe, expect, it } from "vitest";
import { explore_collection_order } from "../src/health/rows";
import { home_shelves, is_dry_january, SHELVES, type ShelfId } from "../src/recipes/shelves";

const ids = Object.keys(SHELVES) as ShelfId[];

describe("the healthier rows", () => {
  it("each have 6 or more library recipes of the right kind", () => {
    for (const [id, kind] of [
      ["high-protein", "meal"],
      ["under-500", "meal"],
      ["fiber-rich", "meal"],
      ["low-sugar-drinks", "cocktail"],
      ["alcohol-free", "cocktail"],
    ] as const) {
      expect(SHELVES[id].dishes.length, id).toBeGreaterThanOrEqual(6);
      expect(
        SHELVES[id].dishes.every((d) => d.kind === kind),
        id,
      ).toBe(true);
    }
  });
  it("keep their order with no goals, and put matching rows first", () => {
    const plain = explore_collection_order(ids, [], { january: true });
    expect(plain).toEqual(ids);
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
  it("adds Dry January to Home in January, first", () => {
    expect(home_shelves(20000, 10, "both", undefined, true)[0].id).toBe("dry-january");
    expect(home_shelves(20000, 10, "both", undefined, false).map((s) => s.id)).not.toContain("dry-january");
    expect(SHELVES["alcohol-free"].title).toBe("Mocktail hour");
  });
});
