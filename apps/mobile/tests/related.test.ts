import { expect, it } from "vitest";
import { COLLECTION } from "../src/recipes/collectionPhotos";
import { RELATED_GROUPS, related_dishes } from "../src/recipes/related";

it("links real recipes reciprocally without including the current dish or duplicates", () => {
  for (const group of RELATED_GROUPS) {
    expect(new Set(group).size).toBe(group.length);
    for (const id of group) {
      const source = COLLECTION.find((dish) => dish.id === id);
      expect(source, id).toBeDefined();
      const related = related_dishes(id);
      expect(related.map((dish) => dish.id)).not.toContain(id);
      expect(new Set(related.map((dish) => dish.id)).size).toBe(related.length);
      for (const dish of related) {
        expect(dish.kind).toBe(source!.kind);
        expect(related_dishes(dish.id).map((item) => item.id)).toContain(id);
      }
    }
  }
});

it("includes the approved cocktail examples and related meals, with no broad fallback suggestions", () => {
  expect(related_dishes("margarita").map((dish) => dish.id)).toContain("grand-margarita");
  expect(related_dishes("margarita").map((dish) => dish.id)).toContain("tommy-s-margarita");
  expect(related_dishes("tom-collins").map((dish) => dish.id)).toContain("john-collins");
  expect(related_dishes("daiquiri").map((dish) => dish.id)).toContain("hemingway-daiquiri");
  expect(related_dishes("shakshuka").map((dish) => dish.id)).toEqual(["chickpea-spinach-shakshuka"]);
  for (const id of [undefined, "not-a-recipe", "persian-fesenjan"]) expect(related_dishes(id)).toEqual([]);
});
