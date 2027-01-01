// The Home screen's shelves: tonight's meal-and-drink pairing and the rows of photos. Everything comes from the
// bundled collection, so Home works offline. Picks change once a day and are the same all day.
import recipes from "./collection.json";
import { COLLECTION, type CollectionDish } from "./collectionPhotos";
import { dish_by_id } from "./dishById";
import { recipe_badges, type Badge } from "../health/badges";
import { ROW_TITLES } from "../health/copy";
import { is_healthy_choice } from "../health/healthyChoice";
import { health_facts } from "../health/facts";
import { curated_non_alcoholic } from "./curatedVersions";
import { everyday_drink, type EverydayDrink } from "./everydayDrinks";
import { parse_recipe } from "./parse";
import type { Recipe } from "./types";

type BundledRecipe = {
  prep_minutes: number;
  cook_minutes: number;
  wait_minutes?: number;
  cocktail: { non_alcoholic_version: string | null } | null;
};
const RECIPES = recipes as Record<string, BundledRecipe>;
const BY_ID = new Map(COLLECTION.map((dish) => [dish.id, dish]));

export const dish_minutes = (dish: CollectionDish): number => {
  const r = RECIPES[dish.id];
  return r ? r.prep_minutes + r.cook_minutes + (r.wait_minutes ?? 0) : 0;
};

/** Days since 1 January 1970 in the phone's own time zone, so picks change at local midnight. */
export function local_day(now = new Date()): number {
  return Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 86400000);
}

/** A shuffle that is the same for the same day, so Home doesn't change every time it's opened. */
function daily_shuffle<T>(items: T[], day: number): T[] {
  const out = [...items];
  let seed = (day * 2654435761) >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const pick = (ids: string[]) => ids.flatMap((id) => (BY_ID.has(id) ? [BY_ID.get(id)!] : []));

/**
 * Meals and drinks that go well together, for "Tonight's pick": each meal's cocktail and its everyday drink (iced tea,
 * lemonade). Which of the two a night suggests is decided in health/pairing.ts.
 */
const PAIRINGS: [meal: string, drink: string, everyday: string, line: string][] = [
  ["fish-tacos", "margarita", "watermelon-agua-fresca", "Crispy, bright and made for each other"],
  ["pepperoni-pizza", "negroni", "sparkling-orange-soda", "Italian classics, bitter meets savory"],
  ["chicken-tikka-masala", "gin-and-tonic", "mango-lime-cooler", "A crisp, cooling partner for warm spices"],
  ["paella", "aperol-spritz", "strawberry-lemonade", "A sunny Spanish feast with a spritz"],
  ["ribeye-steak", "old-fashioned", "lemon-iced-tea", "A steakhouse night at home"],
  ["shrimp-scampi-pasta", "french-75", "cucumber-mint-water", "Garlic, lemon and bubbles"],
  ["pad-thai", "mojito", "coconut-thai-iced-tea", "Sweet, sour and fresh with mint"],
  ["lasagna", "boulevardier", "sparkling-orange-soda", "Rich layers and a warm, bitter sip"],
  ["cheeseburger", "whiskey-sour", "iced-tea-lemonade", "Diner comfort with a frothy sour"],
  ["fish-and-chips", "tom-collins", "mint-lemonade", "Pub classic with a tall, fizzy cooler"],
  ["chicken-shawarma", "paloma", "mint-lemonade", "Spiced and juicy with grapefruit fizz"],
  ["beef-tacos", "mexican-firing-squad", "hibiscus-iced-tea", "Taco night with a tequila punch"],
  ["butter-chicken", "moscow-mule", "cucumber-lime-agua-fresca", "Creamy curry and spicy ginger"],
  ["grilled-salmon", "gimlet", "iced-green-tea", "Clean, simple and citrusy"],
  ["ramen", "japanese-cocktail", "iced-green-tea", "A cozy bowl and a nutty classic"],
  ["chicken-parmesan", "americano", "strawberry-lemonade", "Red sauce comfort with a light aperitivo"],
  ["jambalaya", "hurricane", "peach-iced-tea", "A New Orleans night in"],
  ["pulled-pork-sandwich", "mint-julep", "peach-iced-tea", "Southern barbecue and bourbon"],
  ["beef-bulgogi", "caipiroska", "iced-green-tea", "Sweet-savory beef with a lime crush"],
  ["peruvian-ceviche", "pisco-sour", "pineapple-agua-fresca", "Peru on a plate and in a glass"],
  ["trinidadian-doubles", "dark-n-stormy", "ginger-lime-soda", "Caribbean street food with ginger and rum"],
  ["eggs-benedict", "mimosa", "sparkling-orange-soda", "The brunch power couple"],
  ["spaghetti-carbonara", "martini", "cucumber-mint-water", "Rich pasta and a crisp, cold martini"],
  ["mushroom-risotto", "bamboo", "warm-spiced-apple-juice", "Earthy, creamy and a dry sherry sip"],
  ["thai-green-curry", "daiquiri", "coconut-thai-iced-tea", "Fragrant curry and a sharp, cool daiquiri"],
  ["coq-au-vin", "sidecar", "warm-spiced-apple-juice", "A French bistro dinner"],
  ["philly-cheesesteak", "salty-dog", "iced-tea-lemonade", "A hearty sandwich and a tart grapefruit cooler"],
  ["chicken-enchiladas", "tommy-s-margarita", "pineapple-agua-fresca", "Saucy enchiladas and a clean margarita"],
  ["clam-chowder", "bloody-mary", "lemon-iced-tea", "Seaside comfort with a savory sip"],
  ["gumbo", "sazerac", "hibiscus-iced-tea", "Two New Orleans legends"],
];

export type Pairing = { meal: CollectionDish; drink: CollectionDish; everyday: EverydayDrink; line: string };

export const ALL_PAIRINGS: Pairing[] = PAIRINGS.flatMap(([meal, drink, everyday, line]) => {
  const m = BY_ID.get(meal);
  const d = BY_ID.get(drink);
  const e = everyday_drink(everyday);
  return m && d && e ? [{ meal: m, drink: d, everyday: e, line }] : [];
});

export function tonights_pick(day = local_day()): Pairing {
  return ALL_PAIRINGS[((day % ALL_PAIRINGS.length) + ALL_PAIRINGS.length) % ALL_PAIRINGS.length];
}

export type ShelfId =
  | "quick"
  | "classics"
  | "healthy-choices"
  | "weekend"
  | "alcohol-free"
  | "brunch"
  | "more-drinks"
  | "more-meals"
  | "high-protein"
  | "under-500"
  | "fiber-rich"
  | "low-sugar-drinks"
  | "dry-january";

const CLASSICS = pick(
  "old-fashioned manhattan martini negroni daiquiri margarita sidecar sazerac whiskey-sour mojito gimlet tom-collins french-75 aviation last-word boulevardier mai-tai moscow-mule mint-julep cosmopolitan".split(
    " ",
  ),
);
/** The factual badges of a library dish's regular recipe (health/badges.ts), for the healthier rows. */
const badges_of = (dish: CollectionDish): Badge[] =>
  RECIPES[dish.id] ? recipe_badges(health_facts(RECIPES[dish.id] as unknown as Recipe, dish.kind)) : [];
const with_badge = (kind: CollectionDish["kind"], badge: Badge) =>
  COLLECTION.filter((d) => d.kind === kind && badges_of(d).includes(badge));
const healthy = (dish: CollectionDish): boolean =>
  !!RECIPES[dish.id] && is_healthy_choice(health_facts(RECIPES[dish.id] as unknown as Recipe, dish.kind));
/**
 * Drinks whose written alcohol-free version can be shown (curatedVersions.ts). A drink whose written version doesn't
 * work out is left out, so an alcohol-free row never opens a drink with alcohol in it.
 */
const has_alcohol_free_version = (dish: CollectionDish): boolean => {
  if (dish.kind !== "cocktail" || !RECIPES[dish.id]?.cocktail?.non_alcoholic_version) return false;
  try {
    return curated_non_alcoholic(parse_recipe(RECIPES[dish.id])) !== null;
  } catch {
    return false;
  }
};
const ALCOHOL_FREE_VERSIONS = COLLECTION.filter(has_alcohol_free_version);

/** Dry January: shown in January only (local time). */
export const is_dry_january = (now: Date): boolean => now.getMonth() === 0;

const BRUNCH = pick(
  "eggs-benedict french-toast buttermilk-pancakes belgian-waffles omelet scrambled-eggs huevos-rancheros shakshuka breakfast-burrito chilaquiles oatmeal masala-dosa jamaican-ackee-and-saltfish mimosa bellini bloody-mary bloody-caesar breakfast-martini ramos-gin-fizz irish-coffee".split(
    " ",
  ),
);

/** Every dish on a shelf, for Explore's "See all". */
export const SHELVES: Record<ShelfId, { title: string; note?: string; dishes: CollectionDish[] }> = {
  quick: { title: ROW_TITLES.quick, dishes: COLLECTION.filter((d) => d.kind === "meal" && dish_minutes(d) <= 30) },
  classics: { title: ROW_TITLES.classics, dishes: CLASSICS },
  // Meals that earn "Healthy choice" (health/healthyChoice.ts). Never drinks. Home and Explore check each card's own
  // version (a Premium vegetarian or vegan opens that one); these are the regular recipes.
  "healthy-choices": { title: ROW_TITLES["healthy-choices"], dishes: COLLECTION.filter((d) => d.kind === "meal" && healthy(d)) },
  weekend: { title: ROW_TITLES.weekend, dishes: COLLECTION.filter((d) => d.kind === "meal" && dish_minutes(d) >= 120) },
  // Drinks that have an alcohol-free version: each card opens that version (useOpenWallDish).
  "alcohol-free": { title: ROW_TITLES["alcohol-free"], dishes: ALCOHOL_FREE_VERSIONS },
  brunch: { title: ROW_TITLES.brunch, dishes: BRUNCH },
  // General rows for people who chose "Mostly cocktails" or "Mostly meals" in the first-launch tour.
  "more-drinks": { title: ROW_TITLES["more-drinks"], dishes: COLLECTION.filter((d) => d.kind === "cocktail") },
  "more-meals": { title: ROW_TITLES["more-meals"], dishes: COLLECTION.filter((d) => d.kind === "meal") },
  // The healthier rows (health/badges.ts). Explore checks each card's own version; these are the regular recipes.
  "high-protein": { title: ROW_TITLES["high-protein"], dishes: with_badge("meal", "high-protein") },
  "under-500": { title: ROW_TITLES["under-500"], dishes: with_badge("meal", "under-500") },
  "fiber-rich": { title: ROW_TITLES["fiber-rich"], dishes: with_badge("meal", "fiber-rich") },
  "low-sugar-drinks": { title: ROW_TITLES["low-sugar-drinks"], dishes: with_badge("cocktail", "low-sugar") },
  // Its drinks open their alcohol-free versions, like the "Alcohol-free drinks" row.
  "dry-january": {
    title: ROW_TITLES["dry-january"],
    note: "Alcohol-free drinks, and meals under 500 calories.",
    dishes: [...ALCOHOL_FREE_VERSIONS, ...with_badge("meal", "under-500")],
  },
};

/** Rows whose drinks open in their alcohol-free version (item: "Alcohol-free cards open alcohol-free"). */
export const ALCOHOL_FREE_ROWS: readonly ShelfId[] = ["alcohol-free", "dry-january"];

/** The rows Explore builds from the factual badges, and the badge each one needs. */
export const BADGE_SHELVES: Partial<Record<ShelfId, { kind: CollectionDish["kind"]; badge: Badge }>> = {
  "high-protein": { kind: "meal", badge: "high-protein" },
  "under-500": { kind: "meal", badge: "under-500" },
  "fiber-rich": { kind: "meal", badge: "fiber-rich" },
  "low-sugar-drinks": { kind: "cocktail", badge: "low-sugar" },
};

/** What the person wants more of (from the first-launch tour). Both kinds always show; this changes the mix. */
export type HomeMix = "cocktails" | "meals" | "both";

export const is_shelf_id = (v: unknown): v is ShelfId => typeof v === "string" && v in SHELVES;

const SHELF_SEED: Record<ShelfId, number> = {
  quick: 0,
  classics: 1,
  "healthy-choices": 7,
  weekend: 2,
  "alcohol-free": 3,
  brunch: 4,
  "more-drinks": 5,
  "more-meals": 6,
  "high-protein": 8,
  "under-500": 9,
  "fiber-rich": 10,
  "low-sugar-drinks": 11,
  "dry-january": 12,
};

/** Up to `size` dishes from a list, in a new order every day (the same all day), seeded by the row. */
export function daily_pick(dishes: readonly CollectionDish[], id: ShelfId, day: number, size: number): CollectionDish[] {
  return daily_shuffle([...dishes], day + SHELF_SEED[id] * 7919).slice(0, size);
}

export const find_collection_dish = (id: string): CollectionDish | null => dish_by_id(id);
