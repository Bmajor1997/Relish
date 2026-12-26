// Older log entries, kept apart from the ones in daily use. One stored value holds the recent entries. When it gets
// long, its oldest entries move here, one stored value for each month, so the log never fills up and no single value
// grows past what Android can read back (about 2 MB). A recipe logged many times in a month is stored once.
import type { KeyValueStorage } from "../saved/savedRecipes";
import type { LogEntry } from "./portionLog";

/** Entries kept in the recent list before the oldest move to the archive, and how many stay after a move. */
export const RECENT_MAX = 500;
export const RECENT_KEPT = 250;

const MONTH = /^\d{4}-\d{2}$/;
const month_of = (entry: LogEntry) => entry.at.slice(0, 7);

/** The months that have an archive, as a JSON list. */
export const log_months_storage_name = (uid: string) => `mealsandmixers.log-months.v1.${encodeURIComponent(uid)}`;
export const log_archive_storage_name = (uid: string, month: string) => `mealsandmixers.log-archive.v1.${encodeURIComponent(uid)}.${month}`;

async function read_months(storage: KeyValueStorage, uid: string): Promise<string[]> {
  const raw = await storage.getItem(log_months_storage_name(uid));
  try {
    const months: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(months) ? months.filter((m): m is string => typeof m === "string" && MONTH.test(m)) : [];
  } catch {
    return [];
  }
}

/** Every stored name the archive uses for an account, the list of months last, for deleting the account's data. */
export async function log_archive_storage_names(storage: KeyValueStorage, uid: string): Promise<string[]> {
  const months = await read_months(storage, uid);
  return [...months.map((month) => log_archive_storage_name(uid, month)), log_months_storage_name(uid)];
}

/** One month as stored: each different recipe once, and entries that point to it by position. */
function encode_month(entries: readonly LogEntry[]): string {
  const recipes: unknown[] = [];
  const places = new Map<string, number>();
  const stored = entries.map((entry) => {
    if (entry.manual) return entry;
    const text = JSON.stringify(entry.recipe);
    let place = places.get(text);
    if (place === undefined) {
      place = recipes.push(entry.recipe) - 1;
      places.set(text, place);
    }
    return { ...entry, recipe: place };
  });
  return JSON.stringify({ recipes, entries: stored });
}

/** The entries of a stored month, or null when the value can't be read. */
function decode_month(raw: string, parse: (value: unknown) => LogEntry[]): LogEntry[] | null {
  try {
    const { recipes, entries } = JSON.parse(raw) as { recipes?: unknown; entries?: unknown };
    if (!Array.isArray(recipes) || !Array.isArray(entries)) return null;
    return parse(
      entries.map((entry: unknown) => {
        const place = (entry as { recipe?: unknown } | null)?.recipe;
        return typeof place === "number" ? { ...(entry as object), recipe: recipes[place] } : entry;
      }),
    );
  } catch {
    return null;
  }
}

const same_entries = (a: readonly LogEntry[], b: readonly LogEntry[]) => a.length === b.length && new Set([...a, ...b]).size === a.length;

export type LogContents = {
  recent: LogEntry[];
  /** Each archived month's entries, or null for a month that couldn't be read. That month is never written over. */
  months: Map<string, LogEntry[] | null>;
};

export function create_log_archive(storage: KeyValueStorage, uid: string, recent_name: string, parse: (value: unknown) => LogEntry[]) {
  // Past months rarely change, so an unchanged one isn't checked again on every read.
  const parsed = new Map<string, { raw: string; entries: LogEntry[] }>();

  async function read_month(month: string): Promise<LogEntry[] | null> {
    const raw = await storage.getItem(log_archive_storage_name(uid, month));
    if (raw === null) return [];
    const known = parsed.get(month);
    if (known?.raw === raw) return known.entries;
    const entries = decode_month(raw, parse);
    if (entries) parsed.set(month, { raw, entries });
    return entries;
  }

  return {
    // A failed read is passed on, so a change stops instead of saving over the stored data.
    async read(): Promise<LogContents> {
      const raw = await storage.getItem(recent_name);
      let recent: LogEntry[] = [];
      try {
        recent = parse(JSON.parse(raw ?? "[]"));
      } catch {
        // An unreadable list reads as empty.
      }
      const months = await read_months(storage, uid);
      const archived = await Promise.all(months.map(async (month) => [month, await read_month(month)] as const));
      return { recent, months: new Map(archived) };
    },

    /**
     * Saves `next`, the whole log after a change to `before`. Entries stay where they were stored; new ones are
     * recent. Entries that move are written to their month before they leave the recent list, so being interrupted can
     * leave an entry in both places (`all_entries` shows it once) but never in neither.
     */
    async write(before: LogContents, next: readonly LogEntry[]): Promise<void> {
      const recent_ids = new Set(before.recent.map((entry) => entry.id));
      const home = new Map<string, string>();
      for (const [month, entries] of before.months)
        for (const entry of entries ?? []) if (!recent_ids.has(entry.id)) home.set(entry.id, month);
      const months = new Map<string, LogEntry[]>();
      for (const [month, entries] of before.months) if (entries) months.set(month, []);
      const recent: LogEntry[] = [];
      for (const entry of next) (months.get(home.get(entry.id) ?? "") ?? recent).push(entry);

      if (recent.length > RECENT_MAX) {
        // An entry being added stays recent: in its month first, it would show even when the save then failed.
        const oldest = recent
          .filter((entry) => recent_ids.has(entry.id))
          .sort((a, b) => a.at.localeCompare(b.at))
          .slice(0, recent.length - RECENT_KEPT);
        const moved = new Set<LogEntry>();
        for (const entry of oldest) {
          const month = month_of(entry);
          if (before.months.get(month) === null) continue;
          months.set(month, [...(months.get(month) ?? []), entry]);
          moved.add(entry);
        }
        recent.splice(0, recent.length, ...recent.filter((entry) => !moved.has(entry)));
      }

      const added = [...months.keys()].filter((month) => !before.months.has(month));
      if (added.length) await storage.setItem(log_months_storage_name(uid), JSON.stringify([...before.months.keys(), ...added].sort()));
      for (const [month, entries] of months) {
        const old = before.months.get(month) ?? [];
        if (!same_entries(old, entries)) await storage.setItem(log_archive_storage_name(uid, month), encode_month(entries));
      }
      if (!same_entries(before.recent, recent)) await storage.setItem(recent_name, JSON.stringify(recent));
    },
  };
}

/** Every entry once. An entry still in both places after an interrupted move is taken from the recent list. */
export function all_entries({ recent, months }: LogContents): LogEntry[] {
  const seen = new Set(recent.map((entry) => entry.id));
  const all = [...recent];
  for (const entries of months.values())
    for (const entry of entries ?? [])
      if (!seen.has(entry.id)) {
        seen.add(entry.id);
        all.push(entry);
      }
  return all;
}
