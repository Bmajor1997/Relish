import type { PlannedRecipe } from "../planner/mealPlan";
import { day_key } from "../planner/mealPlan";

export function first_name(
  account: { displayName?: string | null; name?: string | null; email?: string | null } | null | undefined,
): string | null {
  for (const value of [account?.displayName, account?.name]) {
    if (typeof value !== "string" || value.includes("@")) continue;
    const first = value.trim().split(/\s+/)[0];
    if (first) return first;
  }
  return null;
}
export function home_question(date: Date): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 11) return "What's for breakfast?";
  if (hour >= 11 && hour < 16) return "What are you having?";
  if (hour >= 16 && hour < 21) return "What's for dinner?";
  return "Dinner or a drink?";
}
export function planned_home_recipe(entries: PlannedRecipe[], now: Date): PlannedRecipe | null {
  const today = entries.filter((entry) => entry.day === day_key(now));
  const dinner = today.filter((entry) => entry.meal === "dinner");
  if (dinner.length) return dinner.find((entry) => entry.kind === "meal") ?? dinner[0];
  const hours = { breakfast: 8, lunch: 12, snack: 15, dinner: 18, drinks: 20 };
  const ordered = [...today].sort((a, b) => hours[a.meal] - hours[b.meal]);
  return ordered.find((entry) => hours[entry.meal] >= now.getHours()) ?? ordered.at(-1) ?? null;
}
