import { opening_recipe } from "./cardLabel";
import { COLLECTION, type CollectionDish } from "./collectionPhotos";
import { bundled_diet_profile } from "./dietProfile";
import { diet_profile } from "./diets";
import { BADGE_SHELVES, SHELVES, type ShelfId } from "./shelves";
import { recipe_badges } from "../health/badges";
import { health_facts } from "../health/facts";
import { is_healthy_choice, is_veggie_packed } from "../health/healthyChoice";
import { filter_spirits, type Spirit } from "./spirits";
import { search_words, type SearchIndex, type Term, query_terms, term_matches, terms_match, word_root } from "./textSearch";
import type { Diet, Kind, Recipe } from "./types";

export { SPIRITS, type Spirit } from "./spirits";
export type AlcoholFilter = "alcoholic" | "alcohol-free" | "adaptable";
export type ExploreFilters = {
  kind: "all" | Kind;
  quick: boolean;
  /** The "Veggie-packed" filter (the badge: mostly plants, or about a cup of vegetables a serving). */
  plant: boolean;
  diet: "vegetarian" | "vegan" | "gluten-free" | "dairy-free" | "nut-free" | null;
  /** The diet chosen for meals, kept while drinks are shown. */
  diet_aside?: ExploreFilters["diet"];
  max_minutes?: number | null;
  spirit: Spirit | null;
  alcohol: AlcoholFilter | null;
  collection: ShelfId | null;
  sort: "recommended" | "name" | "quickest";
};
export const DEFAULT_EXPLORE_FILTERS: ExploreFilters = {
  kind: "all",
  quick: false,
  plant: false,
  diet: null,
  spirit: null,
  alcohol: null,
  collection: null,
  sort: "recommended",
  max_minutes: null,
};
export type ExploreEntry = {
  dish: CollectionDish;
  recipe: Recipe;
  version: Diet | null;
  minutes: number | null;
  /** The recipe that opens is a Healthy choice (health/healthyChoice.ts). */
  healthy: boolean;
  /** ...and earns the Veggie-packed badge. */
  veggie: boolean;
  vegetarian: boolean;
  vegan: boolean;
  fits?: readonly Diet[];
  spirits: Spirit[];
  names: string[];
  ingredients: string;
  /** The words of each name and alias, and of the ingredient list, for word-aware search (textSearch.ts). */
  name_words: string[][];
  ingredient_words: string[];
};
export type ExploreResult = ExploreEntry & { rank: number; ingredient_match: boolean };

/** Explore display wording only; bundled identities, opening and storage keep their original names. */
export const explore_title = (title: string): string =>
  title.replace(
    /\bcocktail(s)?\b/gi,
    (word, plural: string | undefined) => `${word[0] === word[0].toUpperCase() ? "Drink" : "drink"}${plural ? "s" : ""}`,
  );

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

/** Match listed spirits, never a drink's name (spirits.ts, shared with Related). Multi-spirit drinks match each. */
export function recipe_spirits(recipe: Recipe): Spirit[] {
  return filter_spirits(recipe.ingredients.map((i) => i.item));
}

const cache = new Map<string, ExploreEntry | null>();
/** Bundled data is immutable during a session. Cache parsing and diet checks rather than repeating them on each keypress. */
export function explore_entries(diet: Diet | null): ExploreEntry[] {
  return COLLECTION.flatMap((dish) => {
    const key = `${dish.id}|${diet ?? ""}`;
    if (!cache.has(key)) {
      const opened = opening_recipe(dish, diet);
      if (!opened) cache.set(key, null);
      else {
        const profile = opened.diet ? diet_profile(opened.recipe, dish.kind) : bundled_diet_profile(dish.id, opened.recipe, dish.kind);
        cache.set(key, {
          dish,
          recipe: opened.recipe,
          version: opened.diet,
          minutes: recipe_minutes(opened.recipe),
          healthy: is_healthy_choice(health_facts(opened.recipe, dish.kind)),
          veggie: is_veggie_packed(health_facts(opened.recipe, dish.kind)),
          vegetarian: profile.fits.includes("vegetarian"),
          vegan: profile.fits.includes("vegan"),
          fits: profile.fits,
          spirits: dish.kind === "cocktail" ? recipe_spirits(opened.recipe) : [],
          names: [dish.name, explore_title(dish.name), ...dish.aliases, opened.recipe.title].map(search_text),
          ingredients: search_text(opened.recipe.ingredients.map((i) => i.item).join(" ")),
          name_words: [dish.name, explore_title(dish.name), ...dish.aliases, opened.recipe.title].map(search_words),
          ingredient_words: opened.recipe.ingredients.flatMap((i) => search_words(i.item)),
        });
      }
    }
    const entry = cache.get(key);
    return entry ? [entry] : [];
  });
}

const shelf_ids = new Map(Object.entries(SHELVES).map(([id, shelf]) => [id, new Set(shelf.dishes.map((dish) => dish.id))]));

export type Recommendation = { id: string; name: string; curated_cover: boolean; collections: number; rating?: number | null };
/** No randomness or personal ratings: optional aggregate ratings only break an otherwise equal recommendation. */
export function compare_recommended(a: Recommendation, b: Recommendation): number {
  return (
    Number(b.curated_cover) - Number(a.curated_cover) ||
    b.collections - a.collections ||
    (b.rating ?? -1) - (a.rating ?? -1) ||
    a.name.localeCompare(b.name) ||
    a.id.localeCompare(b.id)
  );
}
const recommendations = new WeakMap<ExploreEntry, Recommendation>();
function recommendation(entry: ExploreEntry): Recommendation {
  const existing = recommendations.get(entry);
  if (existing) return existing;
  const value = {
    id: entry.dish.id,
    name: entry.dish.name,
    curated_cover: !!entry.dish.source,
    collections: [...shelf_ids.values()].filter((ids) => ids.has(entry.dish.id)).length,
  };
  recommendations.set(entry, value);
  return value;
}

// Every word in the entries, to tell a word typed in full from part of one. Built once per list of entries.
const indexes = new WeakMap<ExploreEntry[], SearchIndex>();
const searchable = new WeakMap<ExploreEntry, { names: string[]; words: string[]; name_roots: Set<string>; roots: Set<string> }>();

function searchable_words(entry: ExploreEntry) {
  let prepared = searchable.get(entry);
  if (!prepared) {
    const names = entry.name_words.flat();
    const words = [...names, ...entry.ingredient_words];
    const name_roots = new Set(names.map(word_root));
    const roots = new Set([...name_roots, ...entry.ingredient_words.map(word_root)]);
    prepared = { names, words, name_roots, roots };
    searchable.set(entry, prepared);
  }
  return prepared;
}

const indexed_match = (terms: Term[], roots: Set<string>, words: string[], prefix: boolean) =>
  terms.every((term) => roots.has(term.root) || ((prefix || !term.whole) && words.some((word) => word.startsWith(term.word))));
function index_of(entries: ExploreEntry[]): SearchIndex {
  let index = indexes.get(entries);
  if (!index) {
    const roots = new Set<string>();
    for (const entry of entries) for (const root of searchable_words(entry).roots) roots.add(root);
    index = { roots };
    indexes.set(entries, index);
  }
  return index;
}

/**
 * How a name matches the query: 0 the whole name, word for word; 1 the name starts with the query (a partly typed
 * last word matching the start of a word: "marg" → Margarita, "old fash" → Old Fashioned); 2 has the words; or null.
 */
function name_rank(terms: Term[], name: string[], prefix: boolean): 0 | 1 | 2 | null {
  const at = (t: Term, i: number, allow_prefix: boolean) => i < name.length && term_matches(t, [name[i]], allow_prefix);
  if (terms.length === name.length && terms.every((t, i) => at(t, i, false))) return 0;
  if (terms.every((t, i) => at(t, i, prefix || !t.whole))) return 1;
  return terms_match(terms, name, prefix || undefined) ? 2 : null;
}

export function explore_results(entries: ExploreEntry[], filters: ExploreFilters, query: string): ExploreResult[] {
  const terms = query_terms(query, index_of(entries));
  const run = (prefix: boolean) => filtered(entries, filters, terms, prefix);
  // Whole words first ("gin" never matches "ginger"); if they find nothing, try them as the start of words.
  const results = run(false);
  return results.length || !terms.length ? results : run(true);
}

function filtered(entries: ExploreEntry[], filters: ExploreFilters, terms: Term[], prefix: boolean): ExploreResult[] {
  const results: ExploreResult[] = [];
  for (const entry of entries) {
    const { dish, recipe } = entry;
    if (filters.kind !== "all" && dish.kind !== filters.kind) continue;
    if (filters.collection === "healthy-choices" && !entry.healthy) continue;
    if (filters.collection === "quick" && (dish.kind !== "meal" || entry.minutes === null || entry.minutes > 30)) continue;
    // A healthier row checks the version that opens, so the card's badge and the row always agree.
    const badge_row = filters.collection ? BADGE_SHELVES[filters.collection] : undefined;
    if (badge_row && (dish.kind !== badge_row.kind || !recipe_badges(health_facts(recipe, dish.kind)).includes(badge_row.badge))) continue;
    if (
      filters.collection &&
      !badge_row &&
      !["healthy-choices", "quick"].includes(filters.collection) &&
      !shelf_ids.get(filters.collection)?.has(dish.id)
    )
      continue;
    if (filters.quick && (dish.kind !== "meal" || entry.minutes === null || entry.minutes > 30)) continue;
    if (filters.plant && (dish.kind !== "meal" || !entry.veggie)) continue;
    if (filters.max_minutes && (entry.minutes === null || entry.minutes > filters.max_minutes)) continue;
    if (
      filters.diet &&
      (dish.kind !== "meal" ||
        !(
          entry.fits?.includes(filters.diet) ||
          (filters.diet === "vegetarian" && entry.vegetarian) ||
          (filters.diet === "vegan" && entry.vegan)
        ))
    )
      continue;
    if (filters.spirit && (dish.kind !== "cocktail" || !entry.spirits.includes(filters.spirit))) continue;
    if (filters.alcohol) {
      if (dish.kind !== "cocktail" || !recipe.cocktail) continue;
      if (filters.alcohol === "alcoholic" && !recipe.cocktail.alcoholic) continue;
      if (filters.alcohol === "alcohol-free" && recipe.cocktail.alcoholic) continue;
      if (filters.alcohol === "adaptable" && (!recipe.cocktail.alcoholic || !recipe.cocktail.non_alcoholic_version?.trim())) continue;
    }
    if (!terms.length) {
      results.push({ ...entry, rank: 0, ingredient_match: false });
      continue;
    }
    const { names, words, name_roots, roots } = searchable_words(entry);
    if (!indexed_match(terms, roots, words, prefix)) continue;
    const name_match = indexed_match(terms, name_roots, names, prefix);
    let rank = name_match ? 2 : 3;
    if (name_match) {
      for (const name of entry.name_words) rank = Math.min(rank, name_rank(terms, name, prefix) ?? 2);
    }
    results.push({ ...entry, rank, ingredient_match: !name_match });
  }
  return results.sort(
    (a, b) =>
      a.rank - b.rank ||
      (filters.sort === "recommended" ? compare_recommended(recommendation(a), recommendation(b)) : 0) ||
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
  // Diets are checked on meals only. Leaving Meals sets one aside, and coming back puts it on again.
  diet: kind === "meal" ? (filters.diet ?? filters.diet_aside ?? null) : null,
  diet_aside: kind === "meal" ? undefined : (filters.diet ?? filters.diet_aside),
});

export function filters_for_collection(filters: ExploreFilters, collection: ShelfId): ExploreFilters {
  const kinds = new Set(SHELVES[collection].dishes.map((dish) => dish.kind));
  const kind = kinds.size === 1 ? [...kinds][0] : "all";
  return { ...DEFAULT_EXPLORE_FILTERS, sort: filters.sort, collection, kind };
}
