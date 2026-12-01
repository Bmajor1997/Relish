// "Related" on a recipe: up to FAMILY_IN_RELATED of its family first (families.ts), then reviewed meal-and-drink pairings, then close matches of the same
// kind from shared key ingredients, then the next most alike until there are MIN_RELATED to swipe through. Never the
// dish itself, never twice, never more than MAX_RELATED, never across base spirits or between desserts and savory.
import { expect, it } from "vitest";
import { COLLECTION } from "../src/recipes/collectionPhotos";
import { family_of, RECIPE_FAMILIES } from "../src/recipes/families";
import { FAMILY_IN_RELATED, key_words, likeness, MAX_RELATED, MIN_MATCH, MIN_RELATED, related_dishes } from "../src/recipes/related";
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

it("puts the recipe's family first: all of a small family, the nearest few of a big one", () => {
  for (const family of RECIPE_FAMILIES) {
    for (const id of family.members) {
      const others = family.members.filter((x) => x !== id);
      const shown = Math.min(others.length, FAMILY_IN_RELATED);
      const first = ids(id).slice(0, shown);
      for (const x of first) expect(others, `${id} → ${x}`).toContain(x);
      expect(new Set(first).size, id).toBe(shown);
      // The nearest in the family's order come first.
      const at = family.members.indexOf(id);
      const distance = (x: string) => Math.abs(family.members.indexOf(x) - at);
      const farthest_shown = Math.max(...first.map(distance));
      for (const x of others) if (distance(x) < farthest_shown) expect(first, `${id} should show ${x}`).toContain(x);
    }
  }
  expect(ids("margarita").slice(0, 3).sort()).toEqual(["grand-margarita", "mango-chile-margarita", "tommy-s-margarita"]);
  expect(ids("shakshuka")[0]).toBe("chickpea-spinach-shakshuka");
  // A big family still leaves room for other recipes.
  expect(ids("strawberry-basil-tequila-sour").filter((x) => family_of(x)?.id === "fruit-herb-sours")).toHaveLength(FAMILY_IN_RELATED);
});

it("shows a meal's reviewed cocktail and a cocktail's reviewed meal", () => {
  expect(ALL_PAIRINGS.length).toBeGreaterThanOrEqual(30);
  for (const p of ALL_PAIRINGS) {
    expect(ids(p.meal.id), p.meal.id).toContain(p.drink.id);
    expect(ids(p.drink.id), p.drink.id).toContain(p.meal.id);
  }
  expect(ids("fish-tacos")).toContain("margarita");
});

it("adds the close matches of the same kind, then fills the row to MIN_RELATED with the next most alike", () => {
  const paired = new Set(ALL_PAIRINGS.flatMap((p) => [p.meal.id, p.drink.id]));
  const grouped = new Set(RECIPE_FAMILIES.flatMap((f) => f.members));
  for (const d of COLLECTION) {
    if (paired.has(d.id) || grouped.has(d.id)) continue;
    const list = related_dishes(d.id);
    const scores = list.map((o) => likeness(d, o));
    const close = COLLECTION.filter((o) => o.id !== d.id && likeness(d, o) >= MIN_MATCH[d.kind]).length;
    for (const [i, o] of list.entries()) {
      expect(o.kind, `${d.id} → ${o.id}`).toBe(d.kind);
      expect(scores[i], `${d.id} → ${o.id}`).toBeGreaterThan(0);
      if (i) expect(scores[i], d.id).toBeLessThanOrEqual(scores[i - 1]);
      // Past the close matches, only to fill the row.
      if (scores[i] < MIN_MATCH[d.kind]) expect(i, `${d.id} → ${o.id}`).toBeLessThan(MIN_RELATED);
    }
    const any = COLLECTION.filter((o) => o.id !== d.id && likeness(d, o) > 0).length;
    const expected = close >= MIN_RELATED ? Math.min(close, MAX_RELATED) : Math.min(MIN_RELATED, any);
    expect(list.length, d.id).toBe(expected);
  }
});

it("gives nearly every recipe a full row to swipe through", () => {
  const short = COLLECTION.filter((d) => related_dishes(d.id).length < MIN_RELATED);
  expect(short.length).toBeLessThanOrEqual(5);
  for (const d of short) expect(related_dishes(d.id).length, d.id).toBeGreaterThanOrEqual(4);
});

it("keeps desserts with desserts and savory dishes with savory ones", () => {
  const sweet = ["tiramisu", "cheesecake", "brownies", "chocolate-cake", "carrot-cake", "churros"];
  for (const id of sweet)
    for (const o of related_dishes(id)) expect(sweet.includes(o.id) || likeness(dish(id), o) > 0, `${id} → ${o.id}`).toBe(true);
  expect(ids("tiramisu")).not.toContain("cod-in-coconut-tomato-broth");
  expect(ids("cheesecake")).not.toContain("romanian-tripe-soup");
  expect(ids("cheesecake")).not.toContain("chicken-paprikash");
  expect(likeness(dish("tiramisu"), dish("cod-in-coconut-tomato-broth"))).toBe(0);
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
