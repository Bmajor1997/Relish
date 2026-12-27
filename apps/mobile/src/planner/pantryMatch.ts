// "What can I make?" from the pantry: saved and library recipes ranked by how much of them the pantry
// covers. Each ingredient is "have", "maybe" (shares a word with a pantry item, so the person checks) or missing.
import type { Ingredient, Kind, Recipe } from "../recipes/types";
import { always_on_hand, ingredient_key, match_ingredient, type MatchStrength } from "./ingredientNames";

export type MatchedIngredient = { ingredient: Ingredient; strength: MatchStrength; with?: string };
export type RecipeMatch = {
  key: string;
  kind: Kind;
  recipe: Recipe;
  saved_id?: string;
  bundled_id?: string;
  have: MatchedIngredient[];
  maybe: MatchedIngredient[];
  missing: MatchedIngredient[];
};
/** A recipe to plan, match or open. `ai`: made with AI, so it keeps the reminder to check it when reopened. */
export type Candidate = {
  kind: Kind;
  recipe: Recipe;
  saved_id?: string;
  bundled_id?: string;
  ai?: boolean;
  /** Its second check didn't finish, so it keeps that warning too. */
  unchecked?: boolean;
  /** The person's own recipe (My Recipes). */
  mine?: boolean;
  servings?: number;
};

/** How one recipe's ingredients compare with the pantry. Water and ice are left out: nobody stocks them. */
export function match_recipe(candidate: Candidate, pantry_keys: Map<string, string>): RecipeMatch {
  const have: MatchedIngredient[] = [];
  const maybe: MatchedIngredient[] = [];
  const missing: MatchedIngredient[] = [];
  for (const ingredient of candidate.recipe.ingredients) {
    if (always_on_hand(ingredient.item)) continue;
    const m = match_ingredient(ingredient.item, pantry_keys);
    const entry = { ingredient, strength: m.strength, ...(m.with ? { with: m.with } : {}) };
    (m.strength === "have" ? have : m.strength === "maybe" ? maybe : missing).push(entry);
  }
  return { key: `${candidate.kind}|${candidate.recipe.title.toLowerCase()}`, ...candidate, have, maybe, missing };
}

/**
 * The recipes the pantry covers best: at least one ingredient certainly on hand, fewest missing first, then the most
 * already on hand. A recipe in Saved and in the library is listed once (as saved).
 */
export function best_matches(
  candidates: Candidate[],
  pantry_keys: Map<string, string>,
  { kind, limit = 30 }: { kind?: Kind | null; limit?: number } = {},
): RecipeMatch[] {
  if (!pantry_keys.size) return [];
  const seen = new Set<string>();
  const out: RecipeMatch[] = [];
  for (const c of candidates) {
    if (kind && c.kind !== kind) continue;
    const m = match_recipe(c, pantry_keys);
    if (seen.has(m.key) || !m.have.length) continue;
    seen.add(m.key);
    out.push(m);
  }
  const total = (m: RecipeMatch) => m.have.length + m.maybe.length + m.missing.length;
  return out
    .sort(
      (a, b) =>
        a.missing.length - b.missing.length ||
        b.have.length / total(b) - a.have.length / total(a) ||
        b.have.length - a.have.length ||
        a.recipe.title.localeCompare(b.recipe.title),
    )
    .slice(0, limit);
}

/** "Have 5 of 7", counting possible matches separately so nothing uncertain reads as certain. */
export function coverage_text(m: RecipeMatch): string {
  const total = m.have.length + m.maybe.length + m.missing.length;
  const maybe = m.maybe.length ? `, ${m.maybe.length} to check` : "";
  return `Have ${m.have.length} of ${total}${maybe}`;
}

/** Kitchen's near-ready groups: basic cooking staples don't hide otherwise useful matches.
 * Similar names still need checking, so they count towards what's needed, never as certainly on hand.
 */
export function pantry_groups(matches: RecipeMatch[]): { ready: RecipeMatch[]; almost: RecipeMatch[] } {
  const basic = (entry: MatchedIngredient) =>
    /^(?:(?:kosher |sea |table )?salt(?: and (?:ground )?(?:black )?pepper)?|(?:ground )?(?:black )?pepper|water|(?:olive |vegetable |cooking |canola )?oil)$/i.test(
      ingredient_key(entry.ingredient.item),
    );
  const measured = matches.map((m) => ({
    ...m,
    have: m.have.filter((i) => !basic(i)),
    maybe: m.maybe.filter((i) => !basic(i)),
    missing: m.missing.filter((i) => !basic(i)),
  }));
  const needed = (m: RecipeMatch) => m.missing.length + m.maybe.length;
  return { ready: measured.filter((m) => needed(m) <= 1), almost: measured.filter((m) => needed(m) >= 2 && needed(m) <= 3) };
}

/** The pantry items marked "Use soon" (as the person wrote them) that a recipe uses, certainly or possibly. */
export const uses_soon = (m: RecipeMatch, soon: ReadonlySet<string>): string[] => [
  ...new Set([...m.have, ...m.maybe].map((i) => i.with).filter((w): w is string => !!w && soon.has(w))),
];

/** Recipes that use "Use soon" items come first (more of them first); otherwise the order is kept. */
export function use_soon_first(matches: readonly RecipeMatch[], soon: ReadonlySet<string>): RecipeMatch[] {
  if (!soon.size) return [...matches];
  return matches
    .map((m, i) => ({ m, i, n: uses_soon(m, soon).length }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.m);
}
