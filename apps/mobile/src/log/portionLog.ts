// The Portion log in Kitchen: an optional, private list of what a person chose to log having eaten or drunk. Nothing
// is ever logged for them: planning, saving and shopping never add an entry, only "Add to log" does.
//
// Kept on this phone for each account (like the meal plan), not synced. Each entry keeps a copy of the recipe and the
// version it was, the amount and the per-serving nutrition that was shown, so a later edit to the recipe (or an update
// to the app's numbers) never changes an entry. Drinks are logged as drinks with their version (alcohol-free stays
// alcohol-free) and never get nutrition, a health score or an alcohol figure. There are no targets.
import { parse_recipe } from "../recipes/parse";
import { NUTRIENT_KEYS, type NutrientKey, type NutrientValues } from "../recipes/nutrition";
import type { Diet, Kind, Recipe } from "../recipes/types";
import type { KeyValueStorage } from "../saved/savedRecipes";

export type LoggedNutrition = { per_serving: NutrientValues; at_least: NutrientKey[] };

export type PortionEntry = {
  id: string;
  kind: Kind;
  /** The recipe as it was when logged. */
  recipe: Recipe;
  /** The version that was open: "Regular", "Vegetarian", "Vegan", "Alcohol-free". */
  version: string;
  /** Servings for a meal, drinks for a cocktail; quarters allowed. */
  amount: number;
  /** When it was eaten or drunk, as a local date and time "YYYY-MM-DDTHH:MM". */
  at: string;
  /** The per-serving nutrition shown on the recipe page when it was logged (meals with build numbers only). */
  nutrition?: LoggedNutrition;
  bundled_id?: string;
  saved_id?: string;
  /** The person's own recipe (My Recipes), so it reopens as theirs. */
  mine?: boolean;
};

export const MIN_AMOUNT = 0.25;
export const MAX_AMOUNT = 20;
const MAX_ENTRIES = 500;
const AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export const log_storage_name = (uid: string) => `mealsandmixers.log.v1.${encodeURIComponent(uid)}`;

/** Rounds to the nearest quarter and keeps it in range. */
export function clean_amount(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.min(MAX_AMOUNT, Math.max(MIN_AMOUNT, Math.round(n * 4) / 4));
}

const FRACTIONS: Record<number, string> = { 0.25: "¼", 0.5: "½", 0.75: "¾" };

/** "1", "½", "1½", "2¼". */
export function format_amount(n: number): string {
  const whole = Math.floor(n);
  const part = FRACTIONS[Math.round((n - whole) * 100) / 100] ?? "";
  return whole ? `${whole}${part}` : part || "0";
}

/** "1½ servings", "1 drink", "½ serving". */
export function amount_label(kind: Kind, n: number): string {
  const word = kind === "cocktail" ? "drink" : "serving";
  return `${format_amount(n)} ${n > 0 && n <= 1 ? word : `${word}s`}`;
}

/** The local date and time as "YYYY-MM-DDTHH:MM". */
export function local_at(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}`;
}

/** The Date for a stored "YYYY-MM-DDTHH:MM" (local time). */
export function at_date(at: string): Date {
  const [d, t] = at.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [h, min] = t.split(":").map(Number);
  return new Date(y, m - 1, day, h, min);
}

/** The version a recipe page has open, as a person would name it. */
export function version_label(kind: Kind, recipe: Pick<Recipe, "cocktail">, diet: string | null): string {
  if (kind === "cocktail") return recipe.cocktail?.alcoholic === false ? "Alcohol-free" : "Regular";
  if (!diet) return "Regular";
  return diet.charAt(0).toUpperCase() + diet.slice(1);
}

/** The diet a recorded version stands for ("Vegan" -> "vegan"); Regular and Alcohol-free have none. */
export function diet_of_version(version: string | undefined): Diet | null {
  const diet = version?.toLowerCase();
  return diet === "vegetarian" || diet === "vegan" ? diet : null;
}

/** The logged version, but only while the logged recipe itself is showing: a recipe changed on the page (another
 * version, an addition) is no longer the version that was logged. */
export function logged_diet(logged: { version?: string; recipe?: unknown }, showing: unknown): Diet | null {
  if (!logged.version || !logged.recipe) return null;
  const same = logged.recipe === showing || JSON.stringify(logged.recipe) === JSON.stringify(showing);
  return same ? diet_of_version(logged.version) : null;
}

function parse_nutrition(v: unknown): LoggedNutrition | undefined {
  if (!v || typeof v !== "object") return undefined;
  const x = v as Record<string, unknown>;
  const per = x.per_serving as Record<string, unknown> | undefined;
  if (!per || typeof per !== "object") return undefined;
  const per_serving = {} as NutrientValues;
  for (const key of NUTRIENT_KEYS) {
    const n = per[key];
    per_serving[key] = typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
  }
  const at_least = Array.isArray(x.at_least) ? x.at_least.filter((k): k is NutrientKey => NUTRIENT_KEYS.includes(k as NutrientKey)) : [];
  return { per_serving, at_least };
}

export function parse_entries(v: unknown): PortionEntry[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((e): PortionEntry[] => {
    if (!e || typeof e !== "object") return [];
    const x = e as Record<string, unknown>;
    if (typeof x.id !== "string" || (x.kind !== "meal" && x.kind !== "cocktail")) return [];
    if (typeof x.at !== "string" || !AT.test(x.at) || typeof x.amount !== "number") return [];
    if (typeof x.version !== "string" || !x.version || x.version.length > 40) return [];
    try {
      const nutrition = x.kind === "meal" ? parse_nutrition(x.nutrition) : undefined;
      return [
        {
          id: x.id,
          kind: x.kind,
          recipe: parse_recipe(x.recipe),
          version: x.version,
          amount: clean_amount(x.amount),
          at: x.at,
          ...(nutrition ? { nutrition } : {}),
          ...(typeof x.bundled_id === "string" ? { bundled_id: x.bundled_id } : {}),
          ...(typeof x.saved_id === "string" ? { saved_id: x.saved_id } : {}),
          ...(x.mine === true ? { mine: true } : {}),
        },
      ];
    } catch {
      return [];
    }
  });
}

/** Newest first. */
export const sort_log = (entries: PortionEntry[]) => [...entries].sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));

export class LogFullError extends Error {}

export type NewEntry = Omit<PortionEntry, "id">;

export function create_portion_log(storage: KeyValueStorage, uid: string, { new_id = random_id }: { new_id?: () => string } = {}) {
  const name = log_storage_name(uid);
  let queue: Promise<unknown> = Promise.resolve();
  const one_at_a_time = <T>(change: () => Promise<T>): Promise<T> => {
    const run = queue.then(change);
    queue = run.catch(() => undefined);
    return run;
  };
  async function read(): Promise<PortionEntry[]> {
    // A failed read is passed on, so a change stops instead of saving over the stored data.
    const raw = await storage.getItem(name);
    try {
      return sort_log(parse_entries(JSON.parse(raw ?? "[]")));
    } catch {
      return [];
    }
  }
  const change = (fn: (entries: PortionEntry[]) => PortionEntry[]) =>
    one_at_a_time(async () => {
      const next = sort_log(fn(await read()));
      await storage.setItem(name, JSON.stringify(next));
      return next;
    });
  return {
    list: () => one_at_a_time(read),
    get: async (id: string) => (await one_at_a_time(read)).find((e) => e.id === id) ?? null,
    /** Logs a portion. Only ever called from "Add to log". */
    add(entry: NewEntry) {
      if (!AT.test(entry.at)) throw new Error("Choose a date and time.");
      const id = new_id();
      return change((entries) => {
        if (entries.length >= MAX_ENTRIES) throw new LogFullError(`The log holds up to ${MAX_ENTRIES} entries. Delete some first.`);
        const clean: PortionEntry = {
          id,
          kind: entry.kind,
          // A copy, so a later change to the recipe object never reaches the entry.
          recipe: JSON.parse(JSON.stringify(entry.recipe)) as Recipe,
          version: entry.version,
          amount: clean_amount(entry.amount),
          at: entry.at,
          ...(entry.kind === "meal" && entry.nutrition ? { nutrition: entry.nutrition } : {}),
          ...(entry.bundled_id ? { bundled_id: entry.bundled_id } : {}),
          ...(entry.saved_id ? { saved_id: entry.saved_id } : {}),
          ...(entry.mine ? { mine: true } : {}),
        };
        return [...entries, clean];
      }).then((entries) => entries.find((e) => e.id === id)!);
    },
    /** Changes an entry's amount or time; the recipe, version and nutrition it was logged with stay as they were. */
    update(id: string, edit: { amount?: number; at?: string }) {
      if (edit.at !== undefined && !AT.test(edit.at)) throw new Error("Choose a date and time.");
      return change((entries) =>
        entries.map((e) =>
          e.id === id
            ? { ...e, ...(edit.amount !== undefined ? { amount: clean_amount(edit.amount) } : {}), ...(edit.at ? { at: edit.at } : {}) }
            : e,
        ),
      );
    },
    restore(entry: PortionEntry) {
      return change((entries) => {
        if (entries.some((e) => e.id === entry.id)) return entries;
        if (entries.length >= MAX_ENTRIES) throw new LogFullError("Your log is full. Remove an entry first.");
        return [...entries, entry];
      });
    },
    remove: (id: string) => change((entries) => entries.filter((e) => e.id !== id)),
  };
}

export type PortionLogStore = ReturnType<typeof create_portion_log>;

function random_id(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
