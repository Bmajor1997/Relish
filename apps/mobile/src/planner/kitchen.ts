// The Kitchen tab's sections, and opening one from anywhere (Home's shortcuts, the recipe's "Open meal plan").
import { router } from "expo-router";

export const KITCHEN_SECTIONS = ["saved", "plan", "list", "pantry", "log"] as const;
export type KitchenSection = (typeof KITCHEN_SECTIONS)[number];

/**
 * Shows the Kitchen tab at `section`. `at` makes each request new, so it works when the tab is already open. With
 * `slide`, the section comes in from the side: for a link inside another tab, where a sudden change of tab is a surprise.
 */
export function open_kitchen(section: KitchenSection, { slide = false }: { slide?: boolean } = {}) {
  router.navigate({ pathname: "/saved", params: { section, at: String(Date.now()), slide: slide ? "1" : "" } });
}
