// The order of Explore's collections: rows that match the person's health goals come first, and the rest keep their
// order. "Under 500 calories" is left out while calories are hidden, and "Dry January" shows in January only.
import type { ShelfId } from "../recipes/shelves";
import type { HealthGoal } from "./goals";

/** The rows that match each goal. */
export const GOAL_ROWS: Record<HealthGoal, ShelfId[]> = {
  "more-vegetables": ["vegetable-forward", "fiber-rich"],
  "more-protein": ["high-protein"],
  "less-sugar": ["low-sugar-drinks"],
  "fewer-drinks": ["alcohol-free", "dry-january"],
  "quick-cooking": ["quick"],
};

export function explore_collection_order(
  ids: readonly ShelfId[],
  goals: readonly HealthGoal[],
  { show_calories = true, january = false }: { show_calories?: boolean; january?: boolean } = {},
): ShelfId[] {
  const shown = ids.filter((id) => (show_calories || id !== "under-500") && (january || id !== "dry-january"));
  const wanted = new Set(goals.flatMap((g) => GOAL_ROWS[g]));
  return [...shown.filter((id) => wanted.has(id)), ...shown.filter((id) => !wanted.has(id))];
}
