import { COLLECTION, type CollectionDish } from "./collectionPhotos";

// Reviewed relationships, never inferred from a photo or used to merge catalog records.
export const RELATED_GROUPS: readonly (readonly string[])[] = [
  ["margarita", "grand-margarita", "tommy-s-margarita", "mango-chile-margarita"],
  ["tom-collins", "john-collins", "blueberry-lemon-gin-collins", "pear-green-tea-gin-collins"],
  ["daiquiri", "hemingway-daiquiri", "dons-special-daiquiri"],
  ["shakshuka", "chickpea-spinach-shakshuka"],
  ["mushroom-risotto", "green-pea-spinach-risotto"],
  ["chili-con-carne", "sweet-potato-kale-black-bean-chili", "roasted-red-pepper-turkey-chili"],
];

export function related_dishes(id: string | undefined): CollectionDish[] {
  if (!id) return [];
  const source = COLLECTION.find((dish) => dish.id === id);
  if (!source) return [];
  const ids = new Set(RELATED_GROUPS.filter((group) => group.includes(id)).flat());
  ids.delete(id);
  return [...ids].flatMap((key) => {
    const dish = COLLECTION.find((item) => item.id === key && item.kind === source.kind);
    return dish ? [dish] : [];
  });
}
