// The person's own recipes: one created with AI from their description, or a personal copy of a Relish recipe they
// changed (another protein, another spirit). They are saved to their Kitchen only; Relish's catalog never changes.
// Editing is free and uses no AI. Allergens and diet labels are worked out from the edited ingredients with the app's
// own word lists, and the screen says they haven't been checked by Relish.
import { find_bundled_dish } from "./bundled";
import { named_in } from "./allergenRisk";
import { format_ingredient } from "./format";
import type { Ingredient, Kind, PersonalRecipe, Recipe } from "./types";

export const LIMITS = { title: 120, ingredients: 40, steps: 30, item: 200, amount: 40, unit: 40, step: 600, servings: 100 };

/** What the editor holds: text as typed, so a half-typed amount or an empty new row doesn't get lost. */
export type RecipeDraft = {
  kind: Kind;
  title: string;
  servings: string;
  ingredients: Ingredient[];
  steps: string[];
};

export const draft_from_recipe = (kind: Kind, recipe: Recipe, { title }: { title?: string } = {}): RecipeDraft => ({
  kind,
  title: title ?? recipe.title,
  servings: String(recipe.servings || 1),
  ingredients: recipe.ingredients.map((i) => ({ ...i })),
  steps: [...recipe.steps],
});

/** The default title for a copy, so it never shares a name with Relish's recipe: "Chicken Tikka Masala" → "My Chicken Tikka Masala". */
export const copy_title = (title: string) => (/^my\b/i.test(title) ? title : `My ${title}`).slice(0, LIMITS.title);

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** Every problem that stops a save, in the order the form shows them. An empty list means it can be saved. */
export function draft_problems(draft: RecipeDraft): string[] {
  const problems: string[] = [];
  const title = tidy(draft.title);
  if (!title) problems.push("Give the recipe a title.");
  else if (title.length > LIMITS.title) problems.push(`Keep the title under ${LIMITS.title} characters.`);
  const servings = Number(draft.servings.trim());
  if (!Number.isInteger(servings) || servings < 1 || servings > LIMITS.servings)
    problems.push(`${draft.kind === "cocktail" ? "Drinks" : "Servings"} must be a whole number from 1 to ${LIMITS.servings}.`);
  const items = draft.ingredients.filter((i) => tidy(i.item) || tidy(i.amount) || tidy(i.unit));
  if (!items.length) problems.push("Add at least one ingredient.");
  if (items.length > LIMITS.ingredients) problems.push(`Keep it to ${LIMITS.ingredients} ingredients.`);
  if (items.some((i) => !tidy(i.item))) problems.push("Name every ingredient, or remove the empty row.");
  if (items.some((i) => tidy(i.item).length > LIMITS.item || tidy(i.amount).length > LIMITS.amount || tidy(i.unit).length > LIMITS.unit))
    problems.push("One of the ingredients is too long.");
  const steps = draft.steps.map(tidy).filter(Boolean);
  if (!steps.length) problems.push("Add at least one step.");
  if (steps.length > LIMITS.steps) problems.push(`Keep it to ${LIMITS.steps} steps.`);
  if (steps.some((s) => s.length > LIMITS.step)) problems.push(`Keep each step under ${LIMITS.step} characters.`);
  return problems;
}

const ALLERGEN_ORDER = ["milk", "eggs", "fish", "shellfish", "tree nuts", "peanuts", "wheat", "soy", "sesame"];
/** What the ingredient lines name, read with the same allergen words the server applies to every AI recipe. */
const named = (recipe: Pick<Recipe, "ingredients" | "cocktail">) =>
  new Set([...recipe.ingredients.map((i) => i.item), recipe.cocktail?.garnish ?? ""].flatMap(named_in));

/**
 * The edited recipe's allergens: what its ingredient words name, with the app's allergen word list. An allergen the
 * original listed for a reason the words don't show (a brand, a reviewed ingredient) is kept, because removing it
 * can't be checked; one the words explained is dropped when those words are gone.
 */
export function edited_allergens(original: Recipe | null, edited: Pick<Recipe, "ingredients" | "cocktail">): string[] {
  const found = named(edited);
  if (original) {
    const explained = named(original);
    for (const allergen of original.allergens) if (!explained.has(allergen)) found.add(allergen);
  }
  const rank = (a: string) => (ALLERGEN_ORDER.includes(a) ? ALLERGEN_ORDER.indexOf(a) : ALLERGEN_ORDER.length);
  return [...found].sort((a, b) => rank(a) - rank(b));
}

/** Whether the ingredients or method differ from the original (title and servings alone don't change the labels). */
export function changed_from(original: Recipe | null, recipe: Recipe): boolean {
  if (!original) return false;
  const key = (r: Recipe) => JSON.stringify([r.ingredients.map((i) => [tidy(i.amount), tidy(i.unit), tidy(i.item)]), r.steps.map(tidy)]);
  return key(original) !== key(recipe);
}

/**
 * The recipe to save from a valid draft. `original` is what the editor started from (the AI recipe or the Relish
 * recipe), so the parts the editor doesn't change (description, times, tips, cocktail details) carry over.
 */
export function recipe_from_draft(draft: RecipeDraft, original: Recipe | null): Recipe {
  const ingredients = draft.ingredients
    .filter((i) => tidy(i.item))
    .map((i) => ({ amount: tidy(i.amount), unit: tidy(i.unit), item: tidy(i.item) }));
  const steps = draft.steps.map(tidy).filter(Boolean);
  const base: Recipe = original ?? {
    title: "",
    description: "",
    servings: 1,
    prep_minutes: 0,
    cook_minutes: 0,
    ingredients: [],
    steps: [],
    allergens: [],
    cocktail: null,
    note: "",
  };
  const recipe: Recipe = { ...base, title: tidy(draft.title), servings: Number(draft.servings.trim()), ingredients, steps };
  return { ...recipe, allergens: edited_allergens(original, recipe) };
}

/** The personal marker saved with it. `edited` once its ingredients or steps differ from where it started. */
export function personal_marker(origin: PersonalRecipe["origin"], original: Recipe | null, recipe: Recipe): PersonalRecipe {
  return {
    origin,
    ...(origin === "copy" && original ? { source_title: original.title } : {}),
    ...(changed_from(original, recipe) ? { edited: true } : {}),
  };
}

/** A title the person's recipe can't use: one of Relish's own recipe names. */
export function catalog_title_problem(kind: Kind, title: string): string | null {
  return find_bundled_dish(kind, tidy(title))
    ? "That's the name of a Relish recipe. Give yours its own title, such as one starting with “My”."
    : null;
}

/**
 * The suggestion sent to the Relish team from a personal copy: what changed, line by line, and the person's note.
 * It goes through the recipe feedback flow; the catalog only changes if the team decides to.
 */
export function suggestion_details(original: Recipe, edited: Recipe, note: string): string {
  const before = new Set(original.ingredients.map(format_ingredient));
  const after = new Set(edited.ingredients.map(format_ingredient));
  const removed = [...before].filter((l) => !after.has(l));
  const added = [...after].filter((l) => !before.has(l));
  const parts = [note.trim() ? `Note: ${note.trim()}` : "Note: none given"];
  if (removed.length) parts.push(`Ingredients removed or changed: ${removed.join("; ")}`);
  if (added.length) parts.push(`Ingredients added or changed to: ${added.join("; ")}`);
  if (edited.servings !== original.servings) parts.push(`Servings: ${original.servings} → ${edited.servings}`);
  const steps_changed = edited.steps.length !== original.steps.length || edited.steps.some((s, i) => s !== original.steps[i]);
  if (steps_changed) parts.push(`Steps changed (${original.steps.length} → ${edited.steps.length}).`);
  if (!removed.length && !added.length && !steps_changed && edited.servings === original.servings)
    parts.push("No ingredient or step changes.");
  return parts.join("\n");
}
