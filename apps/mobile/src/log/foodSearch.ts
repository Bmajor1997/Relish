import { COLLECTION, type CollectionDish } from "../recipes/collectionPhotos";
import { search_text } from "../recipes/exploreCatalog";
import type { Kind } from "../recipes/types";
import foods from "./foodDirectory.json";

type DirectoryFood = (typeof foods)[number] & { kind: Kind };
export type FoodMatch =
  | { type: "food"; id: string; title: string; aliases: string[]; food: DirectoryFood }
  | { type: "recipe"; id: string; title: string; aliases: readonly string[]; dish: CollectionDish };

// Values come from the repository's USDA SR Legacy subset and the identified FoodData Central records.
// Generic foods and exact Revel recipes stay separate so their nutrition does not get mixed up.
const catalog: FoodMatch[] = [
  ...(foods as DirectoryFood[]).map((food): FoodMatch => ({ type: "food", id: food.id, title: food.title, aliases: food.aliases, food })),
  ...COLLECTION.map((dish): FoodMatch => ({ type: "recipe", id: dish.id, title: dish.name, aliases: dish.aliases, dish })),
];
const index = catalog.map((item) => ({ item, names: [item.title, ...item.aliases].map(search_text) }));

export function search_log_food(query: string): FoodMatch[] {
  const key = search_text(query);
  if (!key) return [];
  const words = key.split(" ");
  return index
    .flatMap(({ item, names }) => {
      function rank_name(name: string) {
        if (name === key) return 0;
        if (name.startsWith(key)) return 1;
        const parts = name.split(" ");
        return words.every((word) => parts.some((part) => part.startsWith(word))) ? 2 : 3;
      }
      const rank = Math.min(...names.map(rank_name));
      return rank < 3 ? [{ item, rank }] : [];
    })
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 10)
    .map(({ item }) => item);
}
