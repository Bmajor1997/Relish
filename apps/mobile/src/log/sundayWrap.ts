import { on_target } from "../health/logFacts";
import { days_ahead } from "../planner/mealPlan";
import { calorie_summary } from "./calories";
import { day_extras } from "./extras";
import type { LogEntry, WaterDay } from "./portionLog";

export const WRAP_RELEASE = { weekday: 0, hour: 6 };
export const wrap_available = (date: Date) => date.getDay() === WRAP_RELEASE.weekday && date.getHours() >= WRAP_RELEASE.hour;
export const wrap_seen_storage_name = (uid: string) => `relish.wrap-seen.v1.${encodeURIComponent(uid)}`;

export function wrap_dates(date: Date): string[] {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 7);
  return days_ahead(start, 7);
}

export function sunday_wrap(entries: readonly LogEntry[], date: Date, goal: number | null, water: Record<string, WaterDay> = {}) {
  if (!wrap_available(date)) return null;
  const dates = wrap_dates(date);
  const by_day = new Map<string, LogEntry[]>(dates.map((day) => [day, []]));
  for (const entry of entries) by_day.get(entry.at.slice(0, 10))?.push(entry);
  const days = Array.from(by_day, ([date, entries]) => {
    const calories = calorie_summary(entries);
    const known = entries.length > calories.missing;
    return {
      date,
      count: entries.length,
      calories: known ? calories.total : null,
      partial: known && (calories.missing > 0 || calories.at_least),
      estimated: calories.estimated,
    };
  });
  const logged_days = days.filter((day) => day.count > 0);
  const measured = logged_days.filter((day) => day.calories !== null && !day.partial);
  const known = logged_days.filter((day) => day.calories !== null);
  const logged = Array.from(by_day.values()).flat();
  const totals = day_extras(logged);
  const favorites = new Map<string, { title: string; count: number }>();
  const recipes = new Map<string, { title: string; id: string | undefined; kind: LogEntry["kind"] }>();
  for (const entry of logged) {
    const title = entry.manual ? entry.name : entry.recipe.title;
    const key = title.trim().toLowerCase();
    const favorite = favorites.get(key);
    if (favorite) favorite.count += 1;
    else favorites.set(key, { title, count: 1 });
    if (!entry.manual && !entry.mine) recipes.set(key, { title, id: entry.bundled_id, kind: entry.kind });
  }
  const most_logged = logged_days.reduce<(typeof days)[number] | null>((best, day) => (!best || day.count > best.count ? day : best), null);
  return {
    days,
    logged_days: logged_days.length,
    total: known.length ? known.reduce((sum, day) => sum + (day.calories ?? 0), 0) : null,
    total_estimated: known.some((day) => day.estimated),
    total_partial: logged_days.length !== measured.length,
    average: measured.length ? Math.round(measured.reduce((sum, day) => sum + (day.calories ?? 0), 0) / measured.length) : null,
    average_estimated: measured.some((day) => day.estimated),
    complete_days: measured.length,
    goal,
    on_track: goal === null ? null : measured.filter((day) => on_target(day.calories ?? 0, goal)).length,
    macros: (["protein_g", "carbs_g", "fat_g"] as const).map((key) => ({
      key,
      grams: totals.known[key] ? totals[key] : null,
      partial: totals.known[key] < logged.length,
    })),
    favorite: [...favorites.values()].sort((a, b) => b.count - a.count)[0] ?? null,
    recipes: [...recipes.values()],
    most_logged,
    water_fl_oz: dates.reduce((sum, day) => sum + (water[day]?.fl_oz ?? 0), 0),
    // Fruit is added day by day: each day's 100% juice counts once, up to one serving.
    fruit: totals.known.fruit_servings ? Array.from(by_day.values()).reduce((sum, day) => sum + day_extras(day).fruit_servings, 0) : null,
    fruit_partial: totals.known.fruit_servings < logged.length,
    veg: totals.known.veg_servings ? totals.veg_servings : null,
    veg_partial: totals.known.veg_servings < logged.length,
  };
}

export type SundayWrap = NonNullable<ReturnType<typeof sunday_wrap>>;
