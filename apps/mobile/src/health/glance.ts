// The recipe page's one-line summary under Prep, Cook and Serves: "Healthy choice · High protein · 480 cal" for a meal,
// "1.5 standard drinks · 210 cal" or "Alcohol-free · 90 cal" for a drink. Tapping it goes to the Nutrition section.
// Calories show only when the person shows them (Settings) and they're known; with nothing known there is no line.
import { BADGE_LABELS, type Badge } from "./badges";
import { type StandardDrinks, standard_drinks_text } from "./drinks";

/** How many badge words the line names before the calories; the Nutrition section lists them all. */
export const GLANCE_BADGES = 2;

/** `parts` are the line's pieces, shown as small badge-style pills (plain text, not link-colored). */
export type Glance = { text: string; spoken: string; parts: string[] };

export function glance_line({
  kind,
  badges,
  calories,
  drinks,
  show_calories,
  calories_at_least = false,
}: {
  kind: "meal" | "cocktail";
  /** The recipe's badges in their usual order (Healthy choice first). */
  badges: readonly Badge[];
  calories: number | null;
  /** A drink's standard drinks; ignored for meals. */
  drinks?: StandardDrinks | null;
  show_calories: boolean;
  /** The calories are a minimum (something unmeasured would add to them): "at least 70 cal". */
  calories_at_least?: boolean;
}): Glance | null {
  const words =
    kind === "cocktail"
      ? drinks
        ? [standard_drinks_text(drinks)]
        : []
      : badges
          .filter((b) => b !== "alcohol-free" && !(b === "under-500" && show_calories && calories !== null && Number.isFinite(calories)))
          .slice(0, GLANCE_BADGES)
          .map((b) => BADGE_LABELS[b]);
  const cal = show_calories && calories !== null && Number.isFinite(calories) ? Math.round(calories) : null;
  if (!words.length && cal === null) return null;
  const least = calories_at_least ? "at least " : "";
  const parts = [...words, ...(cal === null ? [] : [`${least}${cal} cal`])];
  const spoken = [...words, ...(cal === null ? [] : [`${least}${cal} calories`])].join(", ");
  return { text: parts.join(" · "), spoken, parts };
}
