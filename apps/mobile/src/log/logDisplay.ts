import { day_key, day_label } from "../planner/mealPlan";
import type { LogEntry } from "./portionLog";

export const entry_title = (entry: LogEntry) => (entry.manual ? entry.name : entry.recipe.title);

export function added_message(entry: LogEntry, now = new Date()) {
  const day = entry.at.slice(0, 10);
  const where = day === day_key(now) ? "today’s log" : `your log for ${day_label(day, now)}`;
  return `${entry_title(entry)} added to ${where}.`;
}
