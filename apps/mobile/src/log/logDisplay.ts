import { day_key, day_label } from "../planner/mealPlan";
import type { LogEntry } from "./portionLog";

export const entry_title = (entry: LogEntry) => (entry.manual ? entry.name : entry.recipe.title);

/**
 * Where an entry's numbers came from, the same words in the Log's list and on the entry's own page: "Estimated" or
 * "Entered" for a typed entry, and the recipe version ("Vegan", "Regular") for a logged recipe.
 */
export const entry_source = (entry: LogEntry) => (entry.manual ? (entry.estimated ? "Estimated" : "Entered") : entry.version);

export function added_message(entry: LogEntry, now = new Date()) {
  const day = entry.at.slice(0, 10);
  const where = day === day_key(now) ? "today’s log" : `your log for ${day_label(day, now)}`;
  return `${entry_title(entry)} added to ${where}.`;
}
