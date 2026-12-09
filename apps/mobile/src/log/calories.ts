import type { FoodPortion, LogEntry, PortionEntry } from "./portionLog";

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

export function estimate_for_food(portion: FoodPortion | undefined, amount = portion?.amount): number | null {
  return portion && amount !== undefined ? Math.round(portion.calories_per_portion * amount) : null;
}

export function entry_calories(entry: LogEntry): number | null {
  return entry.calories ?? (entry.manual ? estimate_for_food(entry.food_portion) : estimate_for_portion(entry, entry.amount));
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
    if (entry.calories === undefined && value !== null) {
      estimated = true;
      at_least ||= !entry.manual && (entry.nutrition?.at_least.includes("calories") ?? false);
    }
  }
  return { total, missing, at_least, estimated };
}
