// The account’s local log preserves recipe snapshots and accepts manual entries alongside them.
import { parse_recipe } from "../recipes/parse";
import { NUTRIENT_KEYS, type NutrientKey, type NutrientValues } from "../recipes/nutrition";
import type { Diet, Kind, Recipe } from "../recipes/types";
import type { KeyValueStorage } from "../saved/savedRecipes";
import { valid_calories } from "./calories";
import { one_at_a_time_for } from "../saved/keyQueue";
import { daily_from_weekly, EXTRA_KEYS, type CalorieGoals, type DayExtras, type ExtraKey } from "../health/logFacts";
import {
  CALORIE_GOAL_MAX,
  CALORIE_GOAL_MIN,
  ESTIMATE_MAX_CARBS_G,
  ESTIMATE_MAX_FAT_G,
  ESTIMATE_MAX_FIBER_G,
  ESTIMATE_MAX_FRUIT_VEG_SERVINGS,
  ESTIMATE_MAX_PROTEIN_G,
  ESTIMATE_MAX_SATURATED_FAT_G,
  ESTIMATE_MAX_SODIUM_MG,
  ESTIMATE_MAX_SUGAR_G,
  is_water_glass,
  WATER_GLASS_FL_OZ,
  type WaterGlass,
} from "../health/rules";

export type LoggedNutrition = { per_serving: NutrientValues; at_least: NutrientKey[] };

type EntryBase = {
  id: string;
  kind: Kind;
  /** When it was eaten or drunk, as a local date and time "YYYY-MM-DDTHH:MM". */
  at: string;
};

export type ManualEntry = EntryBase & {
  manual: true;
  name: string;
  calories?: number;
  estimated?: boolean;
  /** Protein, carbs, fat and the rest for what was had, from the estimate (null where unknown). */
  extras?: DayExtras;
  /**
   * Nutrition still on its way: the estimate fills it in when it arrives. `keep_calories`: the person typed their own
   * calories, so the fill adds protein, carbs, fat and the rest without changing them.
   */
  pending?: { text: string; kind: "food" | "drink"; multiplier: number; token: string; keep_calories?: boolean };
};

export type PortionEntry = EntryBase & {
  manual?: never;
  /** The recipe as it was when logged. */
  recipe: Recipe;
  /** The version that was open: "Regular", "Vegetarian", "Vegan", "Alcohol-free". */
  version: string;
  /** Servings for a meal, drinks for a cocktail; quarters allowed. */
  amount: number;
  /** The per-serving nutrition shown on the recipe page when it was logged (meals and drinks with build numbers). */
  nutrition?: LoggedNutrition;
  /** An estimate already displayed by the recipe's nutrition panel. */
  calories_per_serving?: number;
  /** A person-entered total for this portion, independent of serving changes. */
  calories?: number;
  bundled_id?: string;
  saved_id?: string;
  /** The person's own recipe (My Recipes), so it reopens as theirs. */
  mine?: boolean;
};

export type LogEntry = PortionEntry | ManualEntry;

export const MIN_AMOUNT = 0.25;
export const MAX_AMOUNT = 20;
const MAX_ENTRIES = 500;
const AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export const log_storage_name = (uid: string) => `mealsandmixers.log.v1.${encodeURIComponent(uid)}`;
export const calorie_goal_storage_name = (uid: string) => `mealsandmixers.calorie-goal.v1.${encodeURIComponent(uid)}`;
/**
 * Where an older version kept a weekly goal. Only read once, to move someone who had just a weekly goal onto a daily
 * one (weekly ÷ 7), then removed. Deleting an account removes it too.
 */
export const weekly_goal_storage_name = (uid: string) => `mealsandmixers.calorie-goal-week.v1.${encodeURIComponent(uid)}`;
/**
 * Water by local day ("YYYY-MM-DD"), kept for the last few weeks: each glass's size in fl oz, in the order added, so a
 * later change to the glass size in Settings never rewrites what was already logged. A bare number is an older count
 * of 8 fl oz glasses.
 */
export const water_storage_name = (uid: string) => `mealsandmixers.water.v1.${encodeURIComponent(uid)}`;
const MAX_GLASSES = 40;
/** A day's water: how many glasses, and their fl oz at the sizes they were logged at. */
export type WaterDay = { glasses: number; fl_oz: number };
const water_day = (sizes: readonly number[]): WaterDay => ({ glasses: sizes.length, fl_oz: sizes.reduce((a, b) => a + b, 0) });
const WATER_DAYS_KEPT = 35;

const STORED_CAPS: Record<ExtraKey | "alcohol_g", number> = {
  alcohol_g: 430,
  protein_g: ESTIMATE_MAX_PROTEIN_G,
  carbs_g: ESTIMATE_MAX_CARBS_G,
  fat_g: ESTIMATE_MAX_FAT_G,
  sugar_g: ESTIMATE_MAX_SUGAR_G,
  fiber_g: ESTIMATE_MAX_FIBER_G,
  saturated_fat_g: ESTIMATE_MAX_SATURATED_FAT_G,
  sodium_mg: ESTIMATE_MAX_SODIUM_MG,
  fruit_veg_servings: ESTIMATE_MAX_FRUIT_VEG_SERVINGS,
};

/**
 * The extras as stored: each a number in range or null. Anything else is dropped. The nutrients added after protein,
 * fiber and fruit and veg are kept only when present, so older entries stay exactly as they were.
 */
export function parse_extras(v: unknown): DayExtras | undefined {
  if (!v || typeof v !== "object") return undefined;
  const x = v as Record<string, unknown>;
  const one = (n: unknown, max: number) => (typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max ? n : null);
  const out: DayExtras = { protein_g: null, fiber_g: null, fruit_veg_servings: null };
  for (const key of [...EXTRA_KEYS, "alcohol_g"] as const) {
    const value = one(x[key], STORED_CAPS[key] * MAX_AMOUNT);
    if (value !== null || key === "protein_g" || key === "fiber_g" || key === "fruit_veg_servings") out[key] = value;
  }
  return ([...EXTRA_KEYS, "alcohol_g"] as const).every((key) => out[key] == null) ? undefined : out;
}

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

export function parse_entries(v: unknown): LogEntry[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((e): LogEntry[] => {
    if (!e || typeof e !== "object") return [];
    const x = e as Record<string, unknown>;
    if (typeof x.id !== "string" || (x.kind !== "meal" && x.kind !== "cocktail")) return [];
    if (typeof x.at !== "string" || !AT.test(x.at)) return [];
    if (x.manual === true) {
      if (typeof x.name !== "string" || !x.name.trim() || (x.calories !== undefined && !valid_calories(x.calories))) return [];
      return [
        {
          id: x.id,
          kind: x.kind,
          at: x.at,
          manual: true,
          name: x.name.trim().slice(0, 120),
          ...(valid_calories(x.calories) ? { calories: x.calories } : {}),
          ...(x.estimated === true ? { estimated: true } : {}),
          ...(parse_extras(x.extras) ? { extras: parse_extras(x.extras) } : {}),
          ...(valid_pending(x.pending) ? { pending: x.pending } : {}),
        },
      ];
    }
    if (typeof x.amount !== "number") return [];
    if (typeof x.version !== "string" || !x.version || x.version.length > 40) return [];
    try {
      const nutrition = parse_nutrition(x.nutrition);
      return [
        {
          id: x.id,
          kind: x.kind,
          recipe: parse_recipe(x.recipe),
          version: x.version,
          amount: clean_amount(x.amount),
          at: x.at,
          ...(nutrition ? { nutrition } : {}),
          ...(valid_calories(x.calories_per_serving) ? { calories_per_serving: x.calories_per_serving } : {}),
          ...(valid_calories(x.calories) ? { calories: x.calories } : {}),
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
export const sort_log = (entries: LogEntry[]) => [...entries].sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));

export class LogFullError extends Error {}

export type NewEntry = Omit<PortionEntry, "id">;
type NewManualEntry = Omit<ManualEntry, "id" | "manual">;
type EntryEdit = { amount?: number; at?: string; calories?: number | null; name?: string };

function valid_pending(value: unknown): value is NonNullable<ManualEntry["pending"]> {
  if (!value || typeof value !== "object") return false;
  const p = value as Record<string, unknown>;
  return (
    typeof p.text === "string" &&
    p.text.length <= 500 &&
    typeof p.token === "string" &&
    ["food", "drink"].includes(p.kind as string) &&
    typeof p.multiplier === "number" &&
    p.multiplier > 0 &&
    p.multiplier <= 20 &&
    (p.keep_calories === undefined || typeof p.keep_calories === "boolean")
  );
}
/** A fresh nutrition request for a typed entry, from its name; its own calories stay when it has them. */
function nutrition_request(entry: ManualEntry): NonNullable<ManualEntry["pending"]> {
  return {
    text: entry.name,
    kind: entry.kind === "cocktail" ? "drink" : "food",
    multiplier: 1,
    token: `${Date.now()}-${Math.random()}`,
    ...(entry.calories !== undefined ? { keep_calories: true } : {}),
  };
}
function check_calories(calories: unknown) {
  if (!valid_calories(calories)) throw new Error("Enter a whole number of calories.");
}

export function create_portion_log(storage: KeyValueStorage, uid: string, { new_id = random_id }: { new_id?: () => string } = {}) {
  const name = log_storage_name(uid);
  const listeners = new Set<() => void>();
  // Shared with every other store object for this account's list (see keyQueue.ts).
  const one_at_a_time = one_at_a_time_for(storage, name);
  async function read(): Promise<LogEntry[]> {
    // A failed read is passed on, so a change stops instead of saving over the stored data.
    const raw = await storage.getItem(name);
    try {
      return sort_log(parse_entries(JSON.parse(raw ?? "[]")));
    } catch {
      return [];
    }
  }
  const change = (fn: (entries: LogEntry[]) => LogEntry[]) =>
    one_at_a_time(async () => {
      const next = sort_log(fn(await read()));
      await storage.setItem(name, JSON.stringify(next));
      for (const listener of listeners) listener();
      return next;
    });
  function append<T extends LogEntry>(entry: T): Promise<T> {
    return change((entries) => {
      if (entries.length >= MAX_ENTRIES) throw new LogFullError(`The log holds up to ${MAX_ENTRIES} entries. Delete some first.`);
      return [...entries, entry];
    }).then(() => entry);
  }
  const goal_key = calorie_goal_storage_name(uid);
  const week_goal_key = weekly_goal_storage_name(uid);
  const daily_in_range = (goal: number | null) =>
    goal === null || (valid_calories(goal) && goal >= CALORIE_GOAL_MIN && goal <= CALORIE_GOAL_MAX);
  async function read_goals(): Promise<CalorieGoals> {
    const raw = await storage.getItem(goal_key);
    const value = raw === null ? null : Number(raw);
    let daily = valid_calories(value) && value > 0 ? value : null;
    const old = await storage.getItem(week_goal_key);
    if (old !== null) {
      // The weekly goal is gone: someone who only had a weekly goal gets weekly ÷ 7 a day, once; the old key goes.
      if (daily === null) {
        try {
          daily = daily_from_weekly((JSON.parse(old) as Record<string, unknown> | null)?.weekly);
        } catch {
          // An unreadable weekly setting reads as none.
        }
        if (daily !== null) await storage.setItem(goal_key, String(daily));
      }
      await storage.removeItem(week_goal_key);
    }
    return { daily };
  }
  const water_key = water_storage_name(uid);
  async function read_water(): Promise<Record<string, number[]>> {
    const raw = await storage.getItem(water_key);
    try {
      const x = JSON.parse(raw ?? "{}") as Record<string, unknown>;
      const out: Record<string, number[]> = {};
      for (const [day, value] of Object.entries(x ?? {})) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        const glasses =
          Number.isInteger(value) && (value as number) > 0
            ? Array<number>(Math.min(MAX_GLASSES, value as number)).fill(WATER_GLASS_FL_OZ)
            : Array.isArray(value)
              ? value.filter(is_water_glass).slice(0, MAX_GLASSES)
              : [];
        if (glasses.length) out[day] = glasses;
      }
      return out;
    } catch {
      return {};
    }
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    list: () => one_at_a_time(read),
    get: async (id: string) => (await one_at_a_time(read)).find((e) => e.id === id) ?? null,
    get_goal: () => one_at_a_time(async () => (await read_goals()).daily),
    set_goal(goal: number | null) {
      if (goal !== null && (!valid_calories(goal) || goal === 0)) throw new Error("Enter a calorie goal greater than zero.");
      // The same bounds as the goal field (health/logFacts.ts check_calorie_goal): the last valid goal stays.
      if (goal !== null && (goal < CALORIE_GOAL_MIN || goal > CALORIE_GOAL_MAX))
        throw new Error(
          `Choose a goal from ${CALORIE_GOAL_MIN.toLocaleString("en-US")} to ${CALORIE_GOAL_MAX.toLocaleString("en-US")} calories.`,
        );
      return one_at_a_time(() => (goal === null ? storage.removeItem(goal_key) : storage.setItem(goal_key, String(goal))));
    },
    /** The daily goal (moving an older weekly-only goal onto it first). */
    get_goals: () => one_at_a_time(read_goals),
    /** Saves the daily goal. An out-of-range goal is refused, and nothing changes. */
    set_goals(goals: CalorieGoals) {
      if (!daily_in_range(goals.daily))
        throw new Error(
          `Choose a goal from ${CALORIE_GOAL_MIN.toLocaleString("en-US")} to ${CALORIE_GOAL_MAX.toLocaleString("en-US")} calories.`,
        );
      return one_at_a_time(async () => {
        if (goals.daily === null) await storage.removeItem(goal_key);
        else await storage.setItem(goal_key, String(goals.daily));
        await storage.removeItem(week_goal_key);
      });
    },
    /** Glasses of water on each day asked for (0 when none). */
    water: (days: readonly string[]) =>
      one_at_a_time(async () => {
        const all = await read_water();
        return Object.fromEntries(days.map((d) => [d, all[d]?.length ?? 0])) as Record<string, number>;
      }),
    /** Glasses and fl oz of water on each day asked for, each glass at the size it was logged at. */
    water_days: (days: readonly string[]) =>
      one_at_a_time(async () => {
        const all = await read_water();
        return Object.fromEntries(days.map((d) => [d, water_day(all[d] ?? [])])) as Record<string, WaterDay>;
      }),
    /**
     * "+ 1 glass" (change 1, a glass of `fl_oz`) and its undo (change -1, which takes off the last glass added, at its
     * own size). Returns the day's new count.
     */
    change_water(day: string, change: 1 | -1, fl_oz: WaterGlass = WATER_GLASS_FL_OZ) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Choose a day.");
      if (!is_water_glass(fl_oz)) throw new Error("Choose a glass size.");
      return one_at_a_time(async () => {
        const all = await read_water();
        const glasses = all[day] ?? [];
        const next = change === 1 ? (glasses.length < MAX_GLASSES ? [...glasses, fl_oz] : glasses) : glasses.slice(0, -1);
        if (next.length) all[day] = next;
        else delete all[day];
        const kept = Object.keys(all).sort().slice(-WATER_DAYS_KEPT);
        await storage.setItem(water_key, JSON.stringify(Object.fromEntries(kept.map((d) => [d, all[d]]))));
        for (const listener of listeners) listener();
        return next.length;
      });
    },
    add(entry: NewEntry) {
      if (!AT.test(entry.at)) throw new Error("Choose a date and time.");
      if (entry.calories !== undefined) check_calories(entry.calories);
      if (entry.calories_per_serving !== undefined) check_calories(entry.calories_per_serving);
      const snapshot: PortionEntry = JSON.parse(JSON.stringify({ ...entry, id: new_id(), amount: clean_amount(entry.amount) }));
      return append(snapshot);
    },
    add_manual(entry: NewManualEntry) {
      if (!AT.test(entry.at)) throw new Error("Choose a date and time.");
      if (entry.calories !== undefined) check_calories(entry.calories);
      if (entry.pending && !valid_pending(entry.pending)) throw new Error("Invalid pending estimate.");
      const extras = parse_extras(entry.extras);
      const name = entry.name.trim().slice(0, 120);
      if (!name) throw new Error("Enter a food or drink name.");
      const { extras: _given, ...rest } = entry;
      return append({ ...rest, ...(extras ? { extras } : {}), id: new_id(), manual: true, name } satisfies ManualEntry);
    },
    fill_estimate(id: string, token: string, calories: number, extras?: DayExtras, kind?: Kind) {
      check_calories(calories);
      const kept = parse_extras(extras);
      return change((entries) =>
        entries.map((e) => {
          if (!e.manual || e.id !== id || e.pending?.token !== token) return e;
          if (e.pending.keep_calories) {
            // Their own calories stay; the estimate adds what they couldn't type.
            const next = { ...e, ...(kind ? { kind } : {}), ...(kept ? { extras: kept } : {}) };
            delete next.pending;
            return next;
          }
          if (e.calories !== undefined) return e;
          const next = { ...e, ...(kind ? { kind } : {}), calories, estimated: true, ...(kept ? { extras: kept } : {}) };
          delete next.pending;
          return next;
        }),
      );
    },
    update(id: string, edit: EntryEdit) {
      if (edit.at !== undefined && !AT.test(edit.at)) throw new Error("Choose a date and time.");
      if (edit.calories !== undefined && edit.calories !== null) check_calories(edit.calories);
      const name = edit.name?.trim().slice(0, 120);
      if (name === "") throw new Error("Enter a food or drink name.");
      return change((entries) =>
        entries.map((e) => {
          if (e.id !== id) return e;
          const at = edit.at ?? e.at;
          if (e.manual) {
            if (edit.calories === null) throw new Error("Enter calories for this item.");
            const next: ManualEntry = { ...e, at, name: name ?? e.name, calories: edit.calories ?? e.calories };
            const changed_calories = edit.calories !== undefined && edit.calories !== e.calories;
            const renamed = name !== undefined && name !== e.name;
            if (changed_calories) delete next.estimated;
            if (renamed) {
              // The nutrition described the old food: ask again for the new one, keeping any calories already there
              // unless they were the old food's estimate.
              delete next.extras;
              if (e.estimated && !changed_calories) {
                delete next.calories;
                delete next.estimated;
              }
              next.pending = nutrition_request(next);
            } else if (changed_calories && e.pending) next.pending = { ...e.pending, keep_calories: true };
            return next;
          }
          const next = { ...e, at, amount: edit.amount !== undefined ? clean_amount(edit.amount) : e.amount };
          if (edit.calories === null) delete next.calories;
          else if (edit.calories !== undefined) next.calories = edit.calories;
          return next;
        }),
      );
    },
    /**
     * Ask again for an older typed entry's nutrition (protein, carbs, fat and the rest) from its name, keeping its
     * calories when it has them. Returns the entry with its new pending request, for `fill_pending`.
     */
    async refresh_nutrition(id: string): Promise<ManualEntry | null> {
      let found: ManualEntry | null = null;
      await change((entries) =>
        entries.map((e) => {
          if (e.id !== id || !e.manual) return e;
          found = { ...e, pending: nutrition_request(e) };
          return found;
        }),
      );
      return found;
    },
    restore(entry: LogEntry) {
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
