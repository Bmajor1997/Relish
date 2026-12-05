// The Kitchen tab's sections, and opening one from anywhere (Home's shortcuts, the recipe's "Open meal plan").
import { router } from "expo-router";

export const KITCHEN_SECTIONS = ["saved", "plan", "list", "pantry", "log"] as const;
export type KitchenSection = (typeof KITCHEN_SECTIONS)[number];

/** Shows the Kitchen tab at `section`. `at` makes each request new, so it works when the tab is already open. */
export function open_kitchen(section: KitchenSection) {
  router.navigate({ pathname: "/saved", params: { section, at: String(Date.now()) } });
}
