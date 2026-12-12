// "Log again": up to three one-tap chips for what a person logs most, so a daily coffee or water is one tap.
//
// The rules: entries from the last 30 days count. Typed entries are grouped by name (case and spaces ignored), and
// recipe entries by recipe (kind, title and version). A group needs at least 2 uses. The most used come first; a tie
// goes to the one logged most recently. Each chip logs a copy of the group's latest entry, now, with its stored
// calories and extras. Entries still waiting for an estimate are skipped, since they have nothing to copy yet.
import { stored_extras } from "./extras";
import { entry_title } from "./logDisplay";
import { at_date, local_at, type LogEntry, type PortionLogStore } from "./portionLog";
import type { DayExtras } from "../health/logFacts";

export const QUICK_RELOG_DAYS = 30;
export const QUICK_RELOG_MIN_USES = 2;
export const QUICK_RELOG_LIMIT = 3;

export type QuickPick = { key: string; label: string; uses: number; entry: LogEntry };

/** What makes two entries "the same thing": a typed name, or a recipe and its version. */
export function relog_key(entry: LogEntry): string {
  if (entry.manual) return `name:${entry.kind}|${entry.name.trim().replace(/\s+/g, " ").toLowerCase()}`;
  return `recipe:${entry.kind}|${entry.recipe.title.trim().toLowerCase()}|${entry.version}`;
}

/** Up to three of the person's most frequent entries from the last 30 days, each used at least twice. */
export function quick_picks(entries: readonly LogEntry[], now: Date, limit = QUICK_RELOG_LIMIT): QuickPick[] {
  const since = now.getTime() - QUICK_RELOG_DAYS * 24 * 60 * 60 * 1000;
  const groups = new Map<string, { uses: number; latest: LogEntry }>();
  for (const entry of entries) {
    if (entry.manual && entry.pending) continue;
    const when = at_date(entry.at).getTime();
    if (!(when >= since) || when > now.getTime() + 60_000) continue;
    const key = relog_key(entry);
    const group = groups.get(key);
    if (!group) groups.set(key, { uses: 1, latest: entry });
    else {
      group.uses += 1;
      if (entry.at > group.latest.at) group.latest = entry;
    }
  }
  return [...groups.entries()]
    .filter(([, group]) => group.uses >= QUICK_RELOG_MIN_USES)
    .sort(([, a], [, b]) => b.uses - a.uses || b.latest.at.localeCompare(a.latest.at))
    .slice(0, limit)
    .map(([key, group]) => ({ key, label: entry_title(group.latest), uses: group.uses, entry: group.latest }));
}

/** Logs a copy of a past entry now, with its stored calories and extras. Returns the new entry. */
export async function relog(log: PortionLogStore, entry: LogEntry, now = new Date()): Promise<LogEntry> {
  const at = local_at(now);
  if (entry.manual) {
    const extras = entry.extras ? (stored_extras(entry.extras) as DayExtras) : undefined;
    return log.add_manual({
      kind: entry.kind,
      name: entry.name,
      at,
      ...(entry.calories !== undefined ? { calories: entry.calories } : {}),
      ...(entry.estimated ? { estimated: true } : {}),
      ...(extras ? { extras } : {}),
    });
  }
  const { id: _id, ...snapshot } = entry;
  return log.add({ ...snapshot, at });
}
