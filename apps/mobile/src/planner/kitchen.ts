// The Kitchen tab's sections, and opening one from anywhere (Home's shortcuts, the recipe's "Open meal plan").
import { router } from "expo-router";

export const KITCHEN_SECTIONS = ["saved", "plan", "list", "pantry", "log"] as const;
export type KitchenSection = (typeof KITCHEN_SECTIONS)[number];

/** Shows the Kitchen tab at `section`. `at` makes each request new, so it works when the tab is already open. */
export function open_kitchen(section: KitchenSection) {
  remember_kitchen_section(section);
  router.navigate({ pathname: "/saved", params: { section, at: String(Date.now()) } });
}

/** Home's shortcuts: Meal plan, Shopping list and Pantry. */
export const KITCHEN_SHORTCUTS = ["plan", "list", "pantry"] as const satisfies readonly KitchenSection[];
export type KitchenShortcut = (typeof KITCHEN_SHORTCUTS)[number];
// The last of those opened (from Home or inside Kitchen), so Home's highlight rests there and slides to the next one.
let last_shortcut: KitchenShortcut = "plan";
export function last_kitchen_shortcut(): KitchenShortcut {
  return last_shortcut;
}
export function remember_kitchen_section(section: KitchenSection) {
  const shortcut = KITCHEN_SHORTCUTS.find((key) => key === section);
  if (shortcut) last_shortcut = shortcut;
}
