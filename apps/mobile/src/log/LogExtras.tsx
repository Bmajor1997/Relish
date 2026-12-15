// The colors shared by the Log's Today card (TodaySummary.tsx): each macro's bar and ring color, and the markers for
// the nutrients in Details.
import type { MacroKey } from "../health/macros";
import { highlight_colors } from "../ui/icons/highlightColors";
import type { Palette } from "../ui/theme";

/** The fixed color of a macro's bar and ring section (never the accent). */
export function macro_color(colors: Palette, key: MacroKey | "sugar"): string {
  return colors[`macro_${key}`];
}

/** Daily amounts beyond the calorie mix: fiber/sugar are part of carbs; saturated fat is part of fat.
 * Water, sodium and produce are not separate calorie sources, so never add arcs for these markers. */
export function nutrient_color(colors: Palette, key: string): string {
  switch (key) {
    case "sugar_g":
      return colors.macro_sugar;
    case "fiber_g":
      return colors.macro_carbs;
    case "saturated_fat_g":
      return colors.macro_fat;
    case "sodium_mg":
      return colors.macro_other;
    case "fruit_servings":
      return colors.macro_alcohol;
    case "veg_servings":
      // Its own green (the Weekly Wrap's vegetables color for this theme), so it never matches Fiber's amber.
      return highlight_colors(colors.surface).vegetables;
    case "juice_servings":
      return colors.macro_carbs;
    default:
      return colors.macro_protein;
  }
}
