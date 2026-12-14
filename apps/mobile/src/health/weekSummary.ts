// The Sunday weekly summary on Home: last week, Sunday to Saturday on the phone's own calendar, a line a day, the bars
// and the averages over the days that were logged. Pure functions, so the days and the wording are tested on their own.
import { calorie_summary } from "../log/calories";
import { day_extras } from "../log/extras";
import type { LogEntry, WaterDay } from "../log/portionLog";
import { week_chart, week_stats, type ChartDay, type WeekStat } from "./logFacts";

const p = (n: number) => String(n).padStart(2, "0");
const key_of = (d: Date) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
/** "2026-12-06" → that day at local noon (noon, so a daylight-saving change never moves it to another day). */
const date_of = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};

/** True on Sunday, by the phone's local calendar. */
export const is_sunday = (now: Date) => now.getDay() === 0;

/**
 * The last whole week, Sunday to Saturday, before the week that holds `now` (local calendar). On Sunday 2026-12-13
 * that is 2026-12-06 to 2026-12-12.
 */
export function previous_week(now: Date): string[] {
  const this_sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay(), 12);
  return Array.from({ length: 7 }, (_, i) =>
    key_of(new Date(this_sunday.getFullYear(), this_sunday.getMonth(), this_sunday.getDate() - 7 + i, 12)),
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_SPOKEN = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Dec 6 – 12", "Nov 29 – Dec 5", "Dec 28, 2025 – Jan 3, 2026", and how a screen reader says it. */
export function week_range(days: readonly string[]): { label: string; spoken: string } {
  const first = date_of(days[0]);
  const last = date_of(days[days.length - 1]);
  const same_year = first.getFullYear() === last.getFullYear();
  const same_month = same_year && first.getMonth() === last.getMonth();
  const start = `${MONTHS[first.getMonth()]} ${first.getDate()}${same_year ? "" : `, ${first.getFullYear()}`}`;
  const end = `${same_month ? "" : `${MONTHS[last.getMonth()]} `}${last.getDate()}${same_year ? "" : `, ${last.getFullYear()}`}`;
  const spoken = `${WEEKDAYS[first.getDay()]}, ${MONTHS_SPOKEN[first.getMonth()]} ${first.getDate()}, to ${WEEKDAYS[last.getDay()]}, ${MONTHS_SPOKEN[last.getMonth()]} ${last.getDate()}`;
  return { label: `${start} – ${end}`, spoken };
}

export type WeekDayRow = { day: string; name: string; date: string; text: string; spoken: string; logged: boolean };

export type WeekSummary = {
  days: string[];
  range: { label: string; spoken: string };
  rows: WeekDayRow[];
  week: { headline: string | null; stats: WeekStat[] };
  chart: { metric: "calories" | "protein"; days: ChartDay[]; on_target: string | null; partial_note: string | null; goal: number | null };
};

const n = (value: number) => Math.round(value).toLocaleString("en-US");

/**
 * Last week from the log: each day on its own line, unlogged days said as such, and calories (or protein, with
 * calories hidden) that are only partly known said as minimums or "not known", never as full totals or zero. Entries
 * belong to the day in their own `at` ("YYYY-MM-DDTHH:MM", local), never the day they were looked at.
 */
export function week_summary(
  entries: readonly LogEntry[],
  water: Record<string, WaterDay>,
  days: readonly string[],
  options: { goal: number | null; show_calories: boolean },
): WeekSummary {
  const by_day = days.map((day) => ({ day, on_day: entries.filter((entry) => entry.at.slice(0, 10) === day) }));
  // Every day of last week has happened, so "today" for the chart is the day after its Saturday.
  const after = key_of(new Date(date_of(days[days.length - 1]).getTime() + 24 * 3600 * 1000));
  const week = week_stats(
    by_day.map(({ day, on_day }) => {
      const calories = calorie_summary(on_day);
      return {
        day,
        entries: on_day.length,
        calories: on_day.length && calories.missing === 0 && !calories.at_least ? calories.total : null,
        extras: day_extras(on_day),
        water: water[day]?.glasses ?? 0,
      };
    }),
    options.show_calories,
  );
  const chart_days = by_day.map(({ day, on_day }) => {
    if (!on_day.length) return { day, value: null };
    if (!options.show_calories) {
      const extras = day_extras(on_day);
      const known = extras.known.protein_g;
      return { day, logged: true, value: known ? extras.protein_g : null, partial: known > 0 && known < on_day.length };
    }
    const calories = calorie_summary(on_day);
    const known = calories.missing < on_day.length;
    return { day, logged: true, value: known ? calories.total : null, partial: known && (calories.missing > 0 || calories.at_least) };
  });
  const chart = week_chart(chart_days, { today: after, goal: options.goal, show_calories: options.show_calories });
  const rows = by_day.map(({ day, on_day }, i): WeekDayRow => {
    const date = date_of(day);
    const name = WEEKDAYS[date.getDay()];
    const label = `${MONTHS[date.getMonth()]} ${date.getDate()}`;
    const count = `${on_day.length} ${on_day.length === 1 ? "entry" : "entries"}`;
    const glasses = water[day]?.glasses ?? 0;
    const water_text = glasses ? ` · ${glasses} ${glasses === 1 ? "glass" : "glasses"} of water` : "";
    let text: string;
    if (!on_day.length) text = glasses ? `No food or drink logged${water_text}` : "Nothing logged";
    else {
      const bar = chart_days[i];
      const what =
        bar.value === null
          ? options.show_calories
            ? "calories not known"
            : "protein not known"
          : options.show_calories
            ? `${bar.partial ? "at least " : ""}${n(bar.value)} calories`
            : `${bar.partial ? "at least " : ""}${n(bar.value)} g protein`;
      const note = bar.partial ? ` (some entries have no ${options.show_calories ? "calories" : "protein"})` : "";
      text = `${count} · ${what}${note}${water_text}`;
    }
    return {
      day,
      name,
      date: label,
      text,
      spoken: `${name}, ${MONTHS_SPOKEN[date.getMonth()]} ${date.getDate()}: ${text}`,
      logged: on_day.length > 0,
    };
  });
  return { days: [...days], range: week_range(days), rows, week, chart: { ...chart, goal: options.show_calories ? options.goal : null } };
}
