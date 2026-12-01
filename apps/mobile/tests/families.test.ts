// Recipe families (families.ts): the reviewed list approved on 2026-12-01. Every member is a real recipe of the
// family's kind, no recipe is in two families, and the doubtful groups the owner dropped stay out.
import { describe, expect, it } from "vitest";
import { COLLECTION } from "../src/recipes/collectionPhotos";
import { family_members, family_of, RECIPE_FAMILIES, short_label } from "../src/recipes/families";

const dish = (id: string) => COLLECTION.find((d) => d.id === id)!;

describe("the family list", () => {
  it("has 30 families, each with a unique id and title and at least two members", () => {
    expect(RECIPE_FAMILIES).toHaveLength(30);
    expect(new Set(RECIPE_FAMILIES.map((f) => f.id)).size).toBe(30);
    expect(new Set(RECIPE_FAMILIES.map((f) => f.title)).size).toBe(30);
    for (const f of RECIPE_FAMILIES) expect(f.members.length, f.id).toBeGreaterThanOrEqual(2);
  });

  it("lists only real recipes of the family's own kind, each in one family", () => {
    const seen = new Map<string, string>();
    for (const f of RECIPE_FAMILIES) {
      for (const id of f.members) {
        expect(dish(id), `${f.id}: ${id}`).toBeDefined();
        expect(dish(id).kind, `${f.id}: ${id}`).toBe(f.kind);
        expect(seen.get(id), `${id} is in ${seen.get(id)} and ${f.id}`).toBeUndefined();
        seen.set(id, f.id);
      }
      expect(family_members(f).map((d) => d.id)).toEqual([...f.members]);
    }
  });

  it("keeps out what was left out on review", () => {
    for (const id of [
      "sweet-and-sour-pork",
      "russian-spring-punch",
      "sweet-chili-salmon-noodle-salad",
      "planters-punch",
      "chicken-enchiladas",
      "beef-burrito",
      "club-sandwich",
      "cheeseburger",
      "mojito",
    ])
      expect(family_of(id), id).toBeNull();
  });

  it("finds a recipe's family, and none for a recipe outside the collection", () => {
    expect(family_of("tommy-s-margarita")?.title).toBe("Margaritas");
    expect(family_of("boulevardier")?.title).toBe("Negronis");
    expect(family_of("espresso-martini")?.id).toBe("tini-drinks");
    expect(family_of("martini")?.id).toBe("martinis");
    for (const id of [undefined, "", "not-a-recipe"]) expect(family_of(id)).toBeNull();
  });
});

describe("short labels on the switcher", () => {
  const label = (id: string) => short_label(family_of(id)!, dish(id));
  it("leaves off the family's word, calls the plain one Classic, and keeps other names whole", () => {
    expect(label("margarita")).toBe("Classic");
    expect(label("tommy-s-margarita")).toBe("Tommy's");
    expect(label("whiskey-sour")).toBe("Whiskey");
    expect(label("old-fashioned")).toBe("Classic");
    expect(label("oaxaca-old-fashioned")).toBe("Oaxaca");
    expect(label("tacos-al-pastor")).toBe("Tacos al Pastor");
    expect(label("ramen")).toBe("Ramen");
    expect(label("boulevardier")).toBe("Boulevardier");
    expect(label("french-toast")).toBe("French Toast");
  });

  it("never gives an empty label or two members the same one", () => {
    for (const f of RECIPE_FAMILIES) {
      const labels = family_members(f).map((d) => short_label(f, d));
      for (const l of labels) expect(l.trim().length, f.id).toBeGreaterThan(0);
      expect(new Set(labels).size, `${f.id}: ${labels.join(", ")}`).toBe(labels.length);
    }
  });
});
