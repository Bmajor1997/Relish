import type { LogEntry, PortionEntry } from "./portionLog";

const MAX_CALORIES = 99999;

export function valid_calories(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_CALORIES;
}

/** Blank means no override. Invalid text stays distinct from blank and from a valid zero. */
export function calorie_input(text: string): number | null | undefined {
  const value = text.trim();
  if (!value) return null;
  const parsed = Number(value);
  return /^\d+$/.test(value) && valid_calories(parsed) ? parsed : undefined;
}

export function estimate_for_portion(entry: Pick<PortionEntry, "nutrition" | "calories_per_serving">, amount: number) {
  const per_serving = entry.nutrition?.per_serving.calories ?? entry.calories_per_serving;
  return per_serving == null ? null : Math.round(per_serving * amount);
}

export function entry_calories(entry: LogEntry): number | null {
  return entry.calories ?? (entry.manual ? null : estimate_for_portion(entry, entry.amount));
}

export function calorie_summary(entries: LogEntry[]) {
  let total = 0;
  let missing = 0;
  let at_least = false;
  let estimated = false;
  for (const entry of entries) {
    const value = entry_calories(entry);
    if (value === null) missing += 1;
    else total += value;
    if (entry.manual && entry.estimated && value !== null) estimated = true;
    if (!entry.manual && entry.calories === undefined && value !== null) {
      estimated = true;
      at_least ||= entry.nutrition?.at_least.includes("calories") ?? false;
    }
  }
  return { total, missing, at_least, estimated };
}

/**
 * The Today card's headline and the line under it. Unknown or pending calories never read as 0: with nothing known the
 * headline says "Calories unknown" or "Calories pending", and a total that leaves some entries out is marked partial
 * whether or not a daily goal is set.
 */
export function today_calorie_lines(entries: LogEntry[], goal: number | null) {
  const { total, missing, at_least, estimated } = calorie_summary(entries);
  const known = entries.length - missing;
  if (entries.length > 0 && known === 0) {
    const pending = entries.some((e) => e.manual && e.pending);
    return {
      known: false,
      headline: pending ? "Calories pending" : "Calories unknown",
      detail: goal != null ? `Goal ${goal.toLocaleString("en-US")} cal` : "Tap to set a daily goal",
    };
  }
  const about = at_least ? "At least " : estimated ? "About " : "";
  const amount = total.toLocaleString("en-US");
  const headline = goal != null ? `${about}${amount} of ${goal.toLocaleString("en-US")} cal` : `${about}${amount} cal`;
  const partial = missing > 0 ? " · partial" : "";
  const left = goal != null ? total_left(total, goal) : "";
  const detail =
    goal != null
      ? `${estimated ? "About " : ""}${left}${partial}`
      : missing > 0
        ? "Partial total · tap to set a goal"
        : "Tap to set a daily goal";
  return { known: true, headline, detail };
}

function total_left(total: number, goal: number) {
  const left = goal - total;
  return left >= 0 ? `${left.toLocaleString("en-US")} to go` : `${(-left).toLocaleString("en-US")} over`;
}
