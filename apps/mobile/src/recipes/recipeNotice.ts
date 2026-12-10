// The recipe page shows at most one notice at the top, the most important first, so a screen reader hears one message
// instead of a stack of them: something that went wrong, then a version still loading, then a diet that couldn't be
// confirmed (a safety matter), then what the version on screen is, then the diet hint, then offline preferences.
import { or_list } from "../onboarding/onboarding";

export type RecipeNotice = { text: string; tone?: "error" };

export function recipe_notice({
  problem,
  busy,
  unverified_diet,
  notice,
  tap_hint,
  preferences_error,
}: {
  problem: string | null;
  busy: boolean;
  /** A diet version showing that the ingredients can't confirm. */
  unverified_diet: string | null;
  notice: string | null;
  /** The person's diets that a tap below would give. */
  tap_hint: readonly string[];
  preferences_error: boolean;
}): RecipeNotice | null {
  if (problem) return { text: problem, tone: "error" };
  if (busy) return { text: "Getting that version…" };
  if (unverified_diet) return { text: `Check the ingredients and labels: this version could not be confirmed as ${unverified_diet}.` };
  if (notice) return { text: notice };
  if (tap_hint.length) return { text: `For your diet, tap ${or_list([...tap_hint])} below.` };
  if (preferences_error)
    return { text: "Offline cover preferences could not load. You can still save recipe text. Retry loading preferences in Settings." };
  return null;
}
