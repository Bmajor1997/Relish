// Which rows Home and Explore show, and in what order. One function, goal_rows, decides the rows that match a person's
// health goals, so Home's "For you" and Explore's "For your goals" always agree. "Under 500 calories" is left out while
// calories are hidden, and "Dry January" shows in January only.
import { ALCOHOL_FREE_ROWS, daily_pick, SHELVES, type HomeMix, type ShelfId } from "../recipes/shelves";
import type { CollectionDish } from "../recipes/collectionPhotos";
import { DRINKS_SECTION, FOR_YOU, FOR_YOUR_GOALS, MEALS_SECTION, ROW_TITLES } from "./copy";
import { HEALTH_GOALS, type HealthGoal } from "./goals";

/** The rows that match each goal. */
export const GOAL_ROWS: Record<HealthGoal, ShelfId[]> = {
  "more-vegetables": ["healthy-choices", "fiber-rich"],
  "more-protein": ["high-protein"],
  "less-sugar": ["low-sugar-drinks"],
  "fewer-drinks": ["alcohol-free", "dry-january"],
  "quick-cooking": ["quick"],
};

/** A row needs at least this many recipes to show, on Home and in Explore. */
export const MIN_ROW_RECIPES = 6;

export type RowOptions = { show_calories?: boolean; january?: boolean };

export const row_shown = (id: ShelfId, { show_calories = true, january = false }: RowOptions = {}): boolean =>
  (show_calories || id !== "under-500") && (january || id !== "dry-january");

/** The rows that match the person's goals, in the goals' own order (as listed in "What would you like more of?"). */
export function goal_rows(goals: readonly HealthGoal[], options: RowOptions = {}): ShelfId[] {
  const chosen = HEALTH_GOALS.filter((goal) => goals.includes(goal));
  return [...new Set(chosen.flatMap((goal) => GOAL_ROWS[goal]))].filter((id) => row_shown(id, options));
}

/** Any list of rows with the goal-matched ones first and the rest in their order. Nothing is removed but hidden rows. */
export function explore_collection_order(ids: readonly ShelfId[], goals: readonly HealthGoal[], options: RowOptions = {}): ShelfId[] {
  const shown = ids.filter((id) => row_shown(id, options));
  const first = goal_rows(goals, options).filter((id) => shown.includes(id));
  return [...first, ...shown.filter((id) => !first.includes(id))];
}

// --- Explore: "For your goals", then "Meals", then "Drinks". Each collection appears once.
const MEAL_ROWS: ShelfId[] = ["healthy-choices", "high-protein", "under-500", "fiber-rich", "quick", "weekend", "brunch", "more-meals"];
const DRINK_ROWS: ShelfId[] = ["dry-january", "alcohol-free", "low-sugar-drinks", "classics", "more-drinks"];

export type ExploreSection = { key: "goals" | "meals" | "drinks"; title: string; rows: ShelfId[] };

/**
 * Explore's sections with no search and no filters. A row under "For your goals" isn't repeated below it, and a
 * section left with no rows isn't shown. `has_enough` says whether a row has enough recipes to show.
 */
export function explore_sections(
  goals: readonly HealthGoal[],
  options: RowOptions = {},
  has_enough: (id: ShelfId) => boolean = () => true,
): ExploreSection[] {
  const mine = goal_rows(goals, options).filter(has_enough);
  const rest = (ids: ShelfId[]) => ids.filter((id) => row_shown(id, options) && !mine.includes(id) && has_enough(id));
  return [
    { key: "goals" as const, title: FOR_YOUR_GOALS, rows: mine },
    { key: "meals" as const, title: MEALS_SECTION, rows: rest(MEAL_ROWS) },
    { key: "drinks" as const, title: DRINKS_SECTION, rows: rest(DRINK_ROWS) },
  ].filter((section) => section.rows.length > 0);
}

// --- Home: "For you", then two general rows.

/** A card on Home, and whether it opens the drink's alcohol-free version. */
export type HomeCard = { dish: CollectionDish; alcohol_free: boolean };
export type HomeRow = { id: ShelfId | "for-you"; title: string; note?: string; cards: HomeCard[]; see_all?: ShelfId };

/** "For you" with no goals: Healthy choices, and alcohol-free drinks for anyone who wants drinks. */
const FOR_YOU_WITHOUT_GOALS: Record<HomeMix, ShelfId[]> = {
  meals: ["healthy-choices"],
  both: ["healthy-choices", "alcohol-free"],
  cocktails: ["alcohol-free", "healthy-choices"],
};

/** The general rows each mix can show, best first; Home shows two that "For you" doesn't already cover. */
const GENERAL_ROWS: Record<HomeMix, ShelfId[]> = {
  both: ["quick", "classics", "weekend", "brunch"],
  meals: ["quick", "weekend", "brunch", "more-meals"],
  cocktails: ["classics", "more-drinks", "brunch"],
};
export const GENERAL_ROW_COUNT = 2;

/** The rows "For you" is built from: the goal rows (the same as Explore's), or Healthy choices and the mix. */
export function for_you_rows(goals: readonly HealthGoal[], mix: HomeMix, options: RowOptions = {}): ShelfId[] {
  const mine = goal_rows(goals, options);
  return mine.length ? mine : FOR_YOU_WITHOUT_GOALS[mix];
}

/** The two general rows: chosen by the mix, never one "For you" covers, and in January Dry January in the second place. */
export function general_rows(goals: readonly HealthGoal[], mix: HomeMix, options: RowOptions = {}): ShelfId[] {
  const covered = for_you_rows(goals, mix, options);
  const picks = GENERAL_ROWS[mix].filter((id) => !covered.includes(id)).slice(0, GENERAL_ROW_COUNT);
  if (options.january && !covered.includes("dry-january")) return [...picks.slice(0, GENERAL_ROW_COUNT - 1), "dry-january"];
  return picks;
}

/**
 * Home's rows: "For you" (mixed from its rows, a few from each in turn) and the two general rows, each with up to
 * `size` dishes in the day's order. `dishes_of` gives a row's dishes for this person (a Premium vegetarian or vegan's
 * Healthy choices are worked out from the versions they open). Rows with too few recipes are left out.
 */
export function home_rows(
  day: number,
  goals: readonly HealthGoal[],
  mix: HomeMix,
  options: RowOptions = {},
  dishes_of: (id: ShelfId) => readonly CollectionDish[] = (id) => SHELVES[id].dishes,
  size = 10,
): HomeRow[] {
  const card = (id: ShelfId) => (dish: CollectionDish) => ({
    dish,
    alcohol_free: dish.kind === "cocktail" && ALCOHOL_FREE_ROWS.includes(id),
  });
  const sources = for_you_rows(goals, mix, options).map((id) => daily_pick(dishes_of(id), id, day, size).map(card(id)));
  const mixed: HomeCard[] = [];
  for (let i = 0; mixed.length < size && sources.some((cards) => i < cards.length); i++)
    for (const cards of sources) if (cards[i] && !mixed.some((c) => c.dish.id === cards[i].dish.id)) mixed.push(cards[i]);
  const for_you: HomeRow = {
    id: "for-you",
    title: FOR_YOU,
    note: for_you_rows(goals, mix, options)
      .map((id) => ROW_TITLES[id])
      .join(" · "),
    cards: mixed.slice(0, size),
  };
  const general = general_rows(goals, mix, options).map((id): HomeRow => ({
    id,
    title: SHELVES[id].title,
    note: SHELVES[id].note,
    cards: daily_pick(dishes_of(id), id, day, size).map(card(id)),
    see_all: id,
  }));
  return [for_you, ...general].filter((row) => row.cards.length >= MIN_ROW_RECIPES);
}

/** Home's sections, top to bottom. Recently viewed and Saved show only once there is something in them. */
export type HomeSection = "greeting" | "search" | "shortcuts" | "photo-wall" | "tonight" | "for-you" | "recent" | "saved" | "rows";
export function home_sections({
  for_you,
  recent,
  saved,
  rows,
}: {
  for_you: boolean;
  recent: boolean;
  saved: boolean;
  rows: boolean;
}): HomeSection[] {
  return [
    "greeting",
    "search",
    "shortcuts",
    "photo-wall",
    "tonight",
    ...(for_you ? (["for-you"] as const) : []),
    ...(recent ? (["recent"] as const) : []),
    ...(saved ? (["saved"] as const) : []),
    ...(rows ? (["rows"] as const) : []),
  ];
}
