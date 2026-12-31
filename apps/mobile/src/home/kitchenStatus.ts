// What the Kitchen tab and its List tab say about the shopping list. Plain functions, so every wording is tested
// without a screen.
import type { ShoppingItem } from "../planner/shoppingList";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** How many items on the shopping list aren't ticked off yet. */
export const unticked_count = (items: ShoppingItem[]): number => items.filter((i) => !i.checked).length;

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
