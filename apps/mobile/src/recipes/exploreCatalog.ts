import { opening_recipe, card_label } from "./cardLabel";
import { COLLECTION, type CollectionDish } from "./collectionPhotos";
import { bundled_diet_profile } from "./dietProfile";
import { diet_profile } from "./diets";
import { SHELVES, type ShelfId } from "./shelves";
import type { Diet, Kind, Recipe } from "./types";

export const SPIRITS = ["Gin", "Rum", "Vodka", "Tequila", "Mezcal", "Whiskey", "Brandy", "Other"] as const;
export type Spirit = (typeof SPIRITS)[number];
export type AlcoholFilter = "alcoholic" | "alcohol-free" | "adaptable";
export type ExploreFilters = {
  kind: "all" | Kind;
  quick: boolean;
  plant: boolean;
  diet: "vegetarian" | "vegan" | null;
  spirit: Spirit | null;
  alcohol: AlcoholFilter | null;
  collection: ShelfId | null;
  sort: "name" | "quickest";
};
export const DEFAULT_EXPLORE_FILTERS: ExploreFilters = {
  kind: "all",
  quick: false,
  plant: false,
  diet: null,
  spirit: null,
  alcohol: null,
  collection: null,
  sort: "name",
};
export type ExploreEntry = {
  dish: CollectionDish;
  recipe: Recipe;
  version: Diet | null;
  minutes: number | null;
  label: string | null;
  vegetarian: boolean;
  vegan: boolean;
  spirits: Spirit[];
  names: string[];
  ingredients: string;
};
export type ExploreResult = ExploreEntry & { rank: number; ingredient_match: boolean };

export const search_text = (text: string): string =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Total elapsed time, including mandatory waiting; missing times are never assumed to be fast. */
export function recipe_minutes(recipe: Recipe): number | null {
  const parts = [recipe.prep_minutes, recipe.cook_minutes, recipe.wait_minutes ?? 0];
  return parts.every((n) => Number.isFinite(n) && n >= 0) ? parts.reduce((a, b) => a + b, 0) : null;
}

/** Match listed spirits, never a drink's name. Multi-spirit drinks may match more than one filter. */
export function recipe_spirits(recipe: Recipe): Spirit[] {
  const rules: [Spirit, RegExp][] = [
    ["Gin", /\bgin\b/],
    ["Rum", /\brum\b/],
    ["Vodka", /\bvodka\b/],
    ["Tequila", /\btequila\b/],
    ["Mezcal", /\bmezcal\b/],
    ["Whiskey", /\b(?:whiskey|whisky|bourbon|rye|scotch)\b/],
    ["Brandy", /\b(?:brandy|cognac|armagnac|pisco|calvados)\b/],
  ];
  const ingredients = recipe.ingredients
    .map((i) => search_text(i.item))
    .filter((text) => !/\b(?:non alcoholic|alcohol free|zero proof|extract|syrup|bitters|liqueur|flavou?r)\b/.test(text));
  const found = rules.filter(([, rule]) => ingredients.some((text) => rule.test(text))).map(([spirit]) => spirit);
  return found.length ? found : ["Other"];
}

const cache = new Map<string, ExploreEntry | null>();
/** Bundled data is immutable during a session. Cache parsing and diet checks rather than repeating them on each keypress. */
export function explore_entries(diet: Diet | null): ExploreEntry[] {
  return COLLECTION.flatMap((dish) => {
    const key = `${dish.id}|${diet ?? ""}`;
    if (!cache.has(key)) {
      const opened = opening_recipe(dish, dish.kind === "meal" ? diet : null);
      if (!opened) cache.set(key, null);
      else {
        const profile = opened.diet ? diet_profile(opened.recipe, dish.kind) : bundled_diet_profile(dish.id, opened.recipe, dish.kind);
        cache.set(key, {
          dish,
          recipe: opened.recipe,
          version: opened.diet,
          minutes: recipe_minutes(opened.recipe),
          label: card_label(dish, dish.kind === "meal" ? diet : null),
          vegetarian: profile.fits.includes("vegetarian"),
          vegan: profile.fits.includes("vegan"),
          spirits: dish.kind === "cocktail" ? recipe_spirits(opened.recipe) : [],
          names: [dish.name, ...dish.aliases, opened.recipe.title].map(search_text),
          ingredients: search_text(opened.recipe.ingredients.map((i) => i.item).join(" ")),
        });
      }
    }
    const entry = cache.get(key);
    return entry ? [entry] : [];
  });
}

const shelf_ids = new Map(Object.entries(SHELVES).map(([id, shelf]) => [id, new Set(shelf.dishes.map((dish) => dish.id))]));

export function explore_results(entries: ExploreEntry[], filters: ExploreFilters, query: string): ExploreResult[] {
  const normalized = search_text(query);
  const words = normalized.split(" ").filter(Boolean);
  const results: ExploreResult[] = [];
  for (const entry of entries) {
    const { dish, recipe } = entry;
    if (filters.kind !== "all" && dish.kind !== filters.kind) continue;
    if (filters.collection === "vegetable-forward" && !entry.label) continue;
    if (filters.collection === "quick" && (dish.kind !== "meal" || entry.minutes === null || entry.minutes > 30)) continue;
    if (
      filters.collection &&
      !["vegetable-forward", "quick"].includes(filters.collection) &&
      !shelf_ids.get(filters.collection)?.has(dish.id)
    )
      continue;
    if (filters.quick && (dish.kind !== "meal" || entry.minutes === null || entry.minutes > 30)) continue;
    if (filters.plant && (dish.kind !== "meal" || !entry.label)) continue;
    if (filters.diet && (dish.kind !== "meal" || !entry[filters.diet])) continue;
    if (filters.spirit && (dish.kind !== "cocktail" || !entry.spirits.includes(filters.spirit))) continue;
    if (filters.alcohol) {
      if (dish.kind !== "cocktail" || !recipe.cocktail) continue;
      if (filters.alcohol === "alcoholic" && !recipe.cocktail.alcoholic) continue;
      if (filters.alcohol === "alcohol-free" && recipe.cocktail.alcoholic) continue;
      if (filters.alcohol === "adaptable" && (!recipe.cocktail.alcoholic || !recipe.cocktail.non_alcoholic_version?.trim())) continue;
    }
    const name_words = entry.names.join(" ");
    const name_match = words.every((word) => name_words.includes(word));
    if (!name_match && !words.every((word) => `${name_words} ${entry.ingredients}`.includes(word))) continue;
    const rank = !normalized
      ? 0
      : entry.names.includes(normalized)
        ? 0
        : entry.names.some((name) => name.startsWith(normalized))
          ? 1
          : name_match
            ? 2
            : 3;
    results.push({ ...entry, rank, ingredient_match: !name_match });
  }
  return results.sort(
    (a, b) =>
      a.rank - b.rank ||
      (filters.sort === "quickest" ? (a.minutes ?? Infinity) - (b.minutes ?? Infinity) : 0) ||
      a.dish.name.localeCompare(b.dish.name) ||
      a.dish.id.localeCompare(b.dish.id),
  );
}

/** Explicit kind changes discard filters that could silently constrain the other tab. */
export const filters_for_kind = (filters: ExploreFilters, kind: ExploreFilters["kind"]): ExploreFilters => ({
  ...DEFAULT_EXPLORE_FILTERS,
  sort: filters.sort,
  kind,
});

export function filters_for_collection(filters: ExploreFilters, collection: ShelfId): ExploreFilters {
  const kinds = new Set(SHELVES[collection].dishes.map((dish) => dish.kind));
  const kind = kinds.size === 1 ? [...kinds][0] : "all";
  return { ...DEFAULT_EXPLORE_FILTERS, sort: filters.sort, collection, kind };
}
