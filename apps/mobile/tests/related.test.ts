// "Related" on a recipe: reviewed groups first, then reviewed meal-and-drink pairings, then close matches of the same
// kind from shared key ingredients. Never the dish itself, never twice, never more than MAX_RELATED, and a weak match
// is left out rather than padding the list.
import { expect, it } from "vitest";
import { COLLECTION } from "../src/recipes/collectionPhotos";
import { key_words, likeness, MAX_RELATED, MIN_MATCH, RELATED_GROUPS, related_dishes } from "../src/recipes/related";
import { ALL_PAIRINGS } from "../src/recipes/shelves";

const ids = (id: string) => related_dishes(id).map((d) => d.id);
const dish = (id: string) => COLLECTION.find((d) => d.id === id)!;

it("never lists the dish itself or the same recipe twice, and stays short", () => {
  for (const d of COLLECTION) {
    const list = ids(d.id);
    expect(list, d.id).not.toContain(d.id);
    expect(new Set(list).size, d.id).toBe(list.length);
    expect(list.length, d.id).toBeLessThanOrEqual(MAX_RELATED);
  }
});

it("puts the reviewed groups first, linked both ways", () => {
  for (const group of RELATED_GROUPS) {
    expect(new Set(group).size).toBe(group.length);
    for (const id of group) {
      expect(
        COLLECTION.find((d) => d.id === id),
        id,
      ).toBeDefined();
      const others = group.filter((x) => x !== id);
      expect(ids(id).slice(0, others.length).sort(), id).toEqual([...others].sort());
    }
  }
  expect(ids("margarita")).toEqual(expect.arrayContaining(["grand-margarita", "tommy-s-margarita"]));
  expect(ids("shakshuka")[0]).toBe("chickpea-spinach-shakshuka");
});

it("shows a meal's reviewed cocktail and a cocktail's reviewed meal", () => {
  expect(ALL_PAIRINGS.length).toBeGreaterThanOrEqual(30);
  for (const p of ALL_PAIRINGS) {
    expect(ids(p.meal.id), p.meal.id).toContain(p.drink.id);
    expect(ids(p.drink.id), p.drink.id).toContain(p.meal.id);
  }
  expect(dish(ids("fish-tacos")[0]).kind).toBe("cocktail");
});

it("adds close matches of the same kind only, best first and above the bar", () => {
  const paired = new Set(ALL_PAIRINGS.flatMap((p) => [p.meal.id, p.drink.id]));
  const grouped = new Set(RELATED_GROUPS.flat());
  for (const d of COLLECTION) {
    if (paired.has(d.id) || grouped.has(d.id)) continue;
    const list = related_dishes(d.id);
    const scores = list.map((o) => likeness(d, o));
    for (const [i, o] of list.entries()) {
      expect(o.kind, `${d.id} → ${o.id}`).toBe(d.kind);
      expect(scores[i], `${d.id} → ${o.id}`).toBeGreaterThanOrEqual(MIN_MATCH[d.kind]);
      if (i) expect(scores[i], d.id).toBeLessThanOrEqual(scores[i - 1]);
    }
  }
});

it("finds sensible matches in the real collection", () => {
  expect(ids("manhattan")).toEqual(expect.arrayContaining(["perfect-manhattan", "dry-manhattan"]));
  expect(ids("pina-colada")).toContain("painkiller");
  expect(ids("chana-masala")).toContain("indian-aloo-gobi");
  expect(ids("hummus")).toContain("falafel-plate");
  // Most recipes have something related; the rest show no section rather than a weak pick.
  const with_some = COLLECTION.filter((d) => related_dishes(d.id).length > 0).length;
  expect(with_some / COLLECTION.length).toBeGreaterThan(0.7);
});

it("never matches cocktails across base spirits", () => {
  // Bourbon and vodka share bitters-and-citrus words, but not a spirit.
  expect(likeness(dish("old-fashioned"), dish("cosmopolitan"))).toBe(0);
  expect(ids("old-fashioned")).not.toContain("cosmopolitan");
  expect(ids("old-fashioned")).not.toContain("blue-hawaii");
});

it("compares key ingredients, not how they are cut or bought", () => {
  expect(key_words("2 large boneless skinless chicken thighs, cut into pieces")).toEqual(["chicken", "thigh"]);
  expect(key_words("bourbon or rye whiskey")).toEqual(["bourbon"]);
  expect(key_words("kosher salt and freshly ground black pepper")).toEqual([]);
});

it("has nothing for recipes outside the collection", () => {
  for (const id of [undefined, "", "not-a-recipe"]) expect(related_dishes(id)).toEqual([]);
});
