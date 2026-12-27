// The meal planner (Premium): recipes put on a day and a meal (breakfast, lunch, dinner, a snack or drinks). Kept on
// the phone for each account. Each entry keeps a copy of its recipe, so it opens, and makes a shopping list, even if
// it was never saved or was later removed from Saved; its saved or library id opens it with its own photo.
import { parse_recipe } from "../recipes/parse";
import type { Kind, Recipe } from "../recipes/types";
import type { KeyValueStorage } from "../saved/savedRecipes";
import { one_at_a_time_for } from "../saved/keyQueue";

export const MEALS = ["breakfast", "lunch", "dinner", "snack", "drinks"] as const;
export type Meal = (typeof MEALS)[number];
export const MEAL_LABELS: Record<Meal, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snack",
  drinks: "Drinks",
};

export type PlannedRecipe = {
  id: string;
  day: string;
  meal: Meal;
  kind: Kind;
  recipe: Recipe;
  /** The Saved recipe it came from, if any. */
  saved_id?: string;
  /** The library (bundled) dish it came from, if any. */
  bundled_id?: string;
  /** The servings chosen when it was planned, used for its shopping list. */
  servings?: number;
  /** Made with AI, so it reopens with the reminder to check ingredients and allergens. */
  ai?: boolean;
  /** Its second check didn't finish, so it reopens with that warning. */
  unchecked?: boolean;
  /** The person's own recipe (My Recipes), so it reopens as theirs even after it leaves Saved. */
  mine?: boolean;
};
export type PlanInput = {
  kind: Kind;
  recipe: Recipe;
  saved_id?: string | null;
  bundled_id?: string | null;
  servings?: number;
  ai?: boolean;
  unchecked?: boolean;
  mine?: boolean;
};
export type PlanTarget = { day: string; meal: Meal };

export const MAX_PER_MEAL = 6;
const MAX_ENTRIES = 120;
const KEEP_PAST_DAYS = 14;
export const PLAN_AHEAD_DAYS = 28;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The phone's local date as YYYY-MM-DD. */
export function day_key(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** `count` days from today, as day keys. */
export function days_ahead(today: Date, count: number): string[] {
  return Array.from({ length: count }, (_, i) => day_key(new Date(today.getFullYear(), today.getMonth(), today.getDate() + i)));
}
/** Today and the six days after it. */
export const week_ahead = (today: Date) => days_ahead(today, 7);
/** Every day a recipe can be planned for: today and the four weeks after it. The planner shows all of them. */
export const plan_days = (today: Date) => days_ahead(today, PLAN_AHEAD_DAYS + 1);

/** "Today", "Tomorrow", or the weekday and date ("Wed, Dec 3"). */
export function day_label(key: string, today: Date): string {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const diff = Math.round((date.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/**
 * The day inside a sentence: "today" and "tomorrow" in lowercase, a date as a date ("Add a dinner for Wed, Dec 2",
 * not "wed, dec 2").
 */
export function day_in_sentence(key: string, today: Date): string {
  const label = day_label(key, today);
  return ["Today", "Tomorrow", "Yesterday"].includes(label) ? label.toLowerCase() : label;
}

/** A meal that suits the recipe, for the "Add to plan" default: drinks for a cocktail, dinner otherwise. */
export const default_meal = (kind: Kind): Meal => (kind === "cocktail" ? "drinks" : "dinner");

function parse_entries(v: unknown, oldest: string): PlannedRecipe[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((e): PlannedRecipe[] => {
    if (!e || typeof e !== "object") return [];
    const x = e as Record<string, unknown>;
    if (typeof x.id !== "string" || typeof x.day !== "string" || !DAY.test(x.day) || x.day < oldest) return [];
    if (!MEALS.includes(x.meal as Meal) || (x.kind !== "meal" && x.kind !== "cocktail")) return [];
    try {
      return [
        {
          id: x.id,
          day: x.day,
          meal: x.meal as Meal,
          kind: x.kind,
          recipe: parse_recipe(x.recipe),
          ...(typeof x.saved_id === "string" ? { saved_id: x.saved_id } : {}),
          ...(typeof x.bundled_id === "string" ? { bundled_id: x.bundled_id } : {}),
          ...(Number.isInteger(x.servings) && (x.servings as number) >= 1 && (x.servings as number) <= 50
            ? { servings: x.servings as number }
            : {}),
          ...(x.ai === true ? { ai: true } : {}),
          ...(x.unchecked === true ? { unchecked: true } : {}),
          ...(x.mine === true ? { mine: true } : {}),
        },
      ];
    } catch {
      return [];
    }
  });
}

/** Entries in day order, then meal order (breakfast first), then the order they were added. */
export function sort_plan(entries: PlannedRecipe[]): PlannedRecipe[] {
  return entries
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.day.localeCompare(b.e.day) || MEALS.indexOf(a.e.meal) - MEALS.indexOf(b.e.meal) || a.i - b.i)
    .map(({ e }) => e);
}

export const plan_storage_name = (uid: string) => `mealsandmixers.plan.v2.${encodeURIComponent(uid)}`;

export class PlanFullError extends Error {}

export function create_meal_plan(
  storage: KeyValueStorage,
  uid: string,
  { now = () => new Date(), new_id = random_id }: { now?: () => Date; new_id?: () => string } = {},
) {
  const name = plan_storage_name(uid);
  // Shared with every other store object for this account's list (see keyQueue.ts).
  const one_at_a_time = one_at_a_time_for(storage, name);
  const bounds = () => {
    const t = now();
    return {
      oldest: day_key(new Date(t.getFullYear(), t.getMonth(), t.getDate() - KEEP_PAST_DAYS)),
      latest: day_key(new Date(t.getFullYear(), t.getMonth(), t.getDate() + PLAN_AHEAD_DAYS)),
    };
  };
  async function read(): Promise<PlannedRecipe[]> {
    // A failed read is passed on, so a change stops instead of saving over the stored data; only data that can't be
    // parsed (damaged) is read as empty.
    const raw = await storage.getItem(name);
    try {
      return sort_plan(parse_entries(JSON.parse(raw ?? "[]"), bounds().oldest));
    } catch {
      return [];
    }
  }
  const change = (fn: (entries: PlannedRecipe[]) => PlannedRecipe[]) =>
    one_at_a_time(async () => {
      const next = sort_plan(fn(await read()));
      await storage.setItem(name, JSON.stringify(next));
      return next;
    });
  const check_target = ({ day, meal }: PlanTarget, entries: PlannedRecipe[], moving?: string) => {
    const { oldest, latest } = bounds();
    if (!DAY.test(day) || day < oldest || day > latest) throw new Error("Choose a day in the next four weeks.");
    if (!MEALS.includes(meal)) throw new Error("Choose a meal.");
    if (entries.filter((e) => e.day === day && e.meal === meal && e.id !== moving).length >= MAX_PER_MEAL)
      throw new PlanFullError(`${MEAL_LABELS[meal]} already has ${MAX_PER_MEAL} recipes that day.`);
  };
  function append_entry(entries: PlannedRecipe[], target: PlanTarget, item: PlanInput): PlannedRecipe[] {
    const title = item.recipe.title.trim().toLowerCase();
    if (entries.some((e) => e.day === target.day && e.meal === target.meal && e.recipe.title.trim().toLowerCase() === title))
      return entries;
    check_target(target, entries);
    if (entries.length >= MAX_ENTRIES) throw new PlanFullError(`The plan can hold up to ${MAX_ENTRIES} recipes. Remove some first.`);
    return [
      ...entries,
      {
        id: new_id(),
        ...target,
        kind: item.kind,
        recipe: item.recipe,
        ...(item.saved_id ? { saved_id: item.saved_id } : {}),
        ...(item.bundled_id ? { bundled_id: item.bundled_id } : {}),
        ...(item.servings && Number.isInteger(item.servings) && item.servings !== item.recipe.servings
          ? { servings: Math.min(50, Math.max(1, item.servings)) }
          : {}),
        ...(item.ai ? { ai: true } : {}),
        ...(item.unchecked ? { unchecked: true } : {}),
        ...(item.mine ? { mine: true } : {}),
      },
    ];
  }
  return {
    list: () => one_at_a_time(read),
    /** Adds a recipe to a day and meal. The same recipe twice in one meal is kept once. */
    add: (target: PlanTarget, item: PlanInput) => change((entries) => append_entry(entries, target, item)),
    /** One write: a pairing either fits completely, or nothing is changed. */
    add_many(target: PlanTarget, items: PlanInput[]) {
      let added: PlannedRecipe[] = [];
      return change((entries) => {
        const after = items.reduce((next, item) => append_entry(next, target, item), entries);
        const existing = new Set(entries.map((entry) => entry.id));
        added = after.filter((entry) => !existing.has(entry.id));
        return after;
      }).then((entries) => ({ entries, added }));
    },
    /** One write for several days ("Plan a balanced week"): every pick is added, or nothing is changed. */
    add_to_days(picks: { target: PlanTarget; item: PlanInput }[]) {
      let added: PlannedRecipe[] = [];
      return change((entries) => {
        const after = picks.reduce((next, pick) => append_entry(next, pick.target, pick.item), entries);
        const existing = new Set(entries.map((entry) => entry.id));
        added = after.filter((entry) => !existing.has(entry.id));
        return after;
      }).then((entries) => ({ entries, added }));
    },
    /** Undo only entries this action added, and leave any later move or edit untouched. */
    remove_unchanged: (snapshots: PlannedRecipe[]) =>
      change((entries) =>
        entries.filter(
          (entry) =>
            !snapshots.some(
              (snapshot) =>
                entry.id === snapshot.id &&
                entry.day === snapshot.day &&
                entry.meal === snapshot.meal &&
                entry.kind === snapshot.kind &&
                entry.servings === snapshot.servings &&
                entry.saved_id === snapshot.saved_id &&
                entry.bundled_id === snapshot.bundled_id &&
                entry.ai === snapshot.ai &&
                entry.mine === snapshot.mine &&
                JSON.stringify(entry.recipe) === JSON.stringify(snapshot.recipe),
            ),
        ),
      ),
    /** Swap recipes in the same slot. A new identity lets its ingredients be added independently of the old recipe. */
    replace(id: string, item: Pick<PlannedRecipe, "kind" | "recipe" | "saved_id" | "bundled_id" | "ai" | "mine" | "servings">) {
      return change((entries) =>
        entries.map((entry) => {
          if (entry.id !== id) return entry;
          if (
            entries.some(
              (other) =>
                other.id !== id &&
                other.day === entry.day &&
                other.meal === entry.meal &&
                other.recipe.title.trim().toLowerCase() === item.recipe.title.trim().toLowerCase(),
            )
          )
            throw new Error("That recipe is already planned for this meal.");
          if (JSON.stringify(entry.recipe) === JSON.stringify(item.recipe) && entry.servings === item.servings) return entry;
          return { ...item, id: new_id(), day: entry.day, meal: entry.meal };
        }),
      );
    },
    /** Moves an entry to another day or meal. */
    move(id: string, target: PlanTarget) {
      return change((entries) => {
        if (!entries.some((e) => e.id === id)) return entries;
        check_target(target, entries, id);
        return entries.map((e) => (e.id === id ? { ...e, ...target } : e));
      });
    },
    restore(entry: PlannedRecipe) {
      return change((entries) => {
        if (entries.some((e) => e.id === entry.id)) return entries;
        check_target(entry, entries);
        if (entries.length >= MAX_ENTRIES) throw new PlanFullError("The plan is full. Remove a recipe first.");
        return [...entries, entry];
      });
    },
    remove: (id: string) => change((entries) => entries.filter((e) => e.id !== id)),
  };
}

export type MealPlanStore = ReturnType<typeof create_meal_plan>;

function random_id(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
