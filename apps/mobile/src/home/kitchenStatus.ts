// The one-line statuses on Home's "Your kitchen" card and the Kitchen tab's badge. Plain functions, so every wording
// is tested without a screen.
import { day_key, type PlannedRecipe, week_ahead } from "../planner/mealPlan";
import type { ShoppingItem } from "../planner/shoppingList";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The meal plan: "Tonight: <title>" when a dinner is planned for today, otherwise "<n> meals this week" when anything is
 * planned for today or the six days after it, otherwise "Plan tonight's dinner".
 */
export function plan_status(entries: PlannedRecipe[], today: Date): string {
  const tonight = day_key(today);
  const dinner = entries.find((e) => e.day === tonight && e.meal === "dinner");
  if (dinner) return `Tonight: ${dinner.recipe.title}`;
  const week = new Set(week_ahead(today));
  const planned = entries.filter((e) => week.has(e.day)).length;
  return planned ? `${count(planned, "meal", "meals")} this week` : "Plan tonight's dinner";
}

/** How many items on the shopping list aren't ticked off yet. */
export const unticked_count = (items: ShoppingItem[]): number => items.filter((i) => !i.checked).length;

/** The shopping list: "<n> items to buy", "All ticked off", or "Empty · add from a recipe". */
export function list_status(items: ShoppingItem[]): string {
  if (!items.length) return "Empty · add from a recipe";
  const left = unticked_count(items);
  return left ? `${count(left, "item", "items")} to buy` : "All ticked off";
}

/**
 * The pantry: "<n> items", with " · <m> recipes ready" when the Pantry tab would list some as Ready to cook; "Add what
 * you have" when it is empty.
 */
export function pantry_status(items: number, ready: number): string {
  if (!items) return "Add what you have";
  const base = count(items, "item", "items");
  return ready ? `${base} · ${count(ready, "recipe", "recipes")} ready` : base;
}

/** A status as a screen reader says it: the "·" separator becomes a pause, not "middle dot". */
export const spoken_status = (status: string): string => status.replace(/ · /g, ", ");

/**
 * The Kitchen tab shows a small dot (no number) while the shopping list has unticked items; the count itself shows
 * inside the Kitchen, on the List tab and in the list's header, and screen readers hear it in the tab's label.
 */
export const kitchen_dot = (unticked: number): boolean => unticked > 0;

/** The Kitchen's List tab: "List · 12" with its spoken label "Shopping list, 12 items to buy". */
export function kitchen_list_tab(unticked: number): { label: string; spoken: string } {
  if (unticked <= 0) return { label: "List", spoken: "Shopping list" };
  return { label: `List · ${unticked}`, spoken: `Shopping list, ${count(unticked, "item", "items")} to buy` };
}

/** The Kitchen tab's accessibility label, with the full count (never "9+"): "Kitchen, 6 items to buy". */
export function kitchen_tab_label(unticked: number): string {
  return unticked > 0 ? `Kitchen, ${count(unticked, "item", "items")} to buy` : "Kitchen";
}
