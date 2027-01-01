// What the Kitchen tab and its Shopping tab say about the shopping list. Plain functions, so every wording is tested
// without a screen.
import type { ShoppingItem } from "../planner/shoppingList";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** How many items on the shopping list aren't ticked off yet. */
export const unticked_count = (items: ShoppingItem[]): number => items.filter((i) => !i.checked).length;

/**
 * The Kitchen tab shows a small dot (no number) while the shopping list has unticked items; the count itself
 * shows at the top of the list, and screen readers hear it in both tabs' labels.
 */
export const kitchen_dot = (unticked: number): boolean => unticked > 0;

/** What a screen reader says for the Kitchen's Shopping tab: "Shopping list, 12 items to buy". */
export function shopping_tab_label(unticked: number): string {
  return unticked > 0 ? `Shopping list, ${count(unticked, "item", "items")} to buy` : "Shopping list";
}

/** The Kitchen tab's accessibility label, with the full count (never "9+"): "Kitchen, 6 items to buy". */
export function kitchen_tab_label(unticked: number): string {
  return unticked > 0 ? `Kitchen, ${count(unticked, "item", "items")} to buy` : "Kitchen";
}
