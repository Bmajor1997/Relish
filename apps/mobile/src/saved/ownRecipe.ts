// The person's own recipes: the form on the "Your recipe" screen turned into a recipe and back. Ingredients are typed
// one per line ("1 1/2 cups flour") and steps one per line; the allergens come from the ingredients, read the way
// every other recipe's are (allergenRisk.ts), and the diet labels from the same words on the recipe screen.
import { MAJOR_ALLERGENS, with_ingredient_allergens } from "../recipes/allergenRisk";
import type { Ingredient, Kind, Recipe } from "../recipes/types";

export type OwnRecipeForm = {
  kind: Kind;
  /** Drinks only: whether it has alcohol, the glass, the garnish and how to make it without alcohol. */
  alcoholic: boolean;
  glass: string;
  garnish: string;
  non_alcoholic_version: string;
  title: string;
  description: string;
  servings: string;
  prep_minutes: string;
  cook_minutes: string;
  ingredients: string;
  steps: string;
  note: string;
  /**
   * Allergens the cook ticked, or that came with the recipe (read from a card, or saved before). The ones the
   * ingredients name are always added on saving, so this holds only what the words can't show (zander is fish).
   */
  allergens: string[];
  /** Other allergens the cook wrote in, comma-separated ("sulfites, celery"). */
  other_allergens: string;
};

export const EMPTY_FORM: OwnRecipeForm = {
  kind: "meal",
  alcoholic: true,
  glass: "",
  garnish: "",
  non_alcoholic_version: "",
  title: "",
  description: "",
  servings: "4",
  prep_minutes: "",
  cook_minutes: "",
  ingredients: "",
  steps: "",
  note: "",
  allergens: [],
  other_allergens: "",
};

// The same limits as every saved recipe (parse_recipe in recipes/parse.ts), so one typed in is never dropped on reading.
const MAX_INGREDIENTS = 40;
const MAX_STEPS = 30;

// Units written in front of an ingredient, by the words people type. Anything else stays part of the ingredient.
const UNIT_WORDS: Record<string, string> = {
  cup: "cup",
  cups: "cups",
  c: "cup",
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  tbsp: "tbsp",
  tbs: "tbsp",
  tbl: "tbsp",
  teaspoon: "tsp",
  teaspoons: "tsp",
  tsp: "tsp",
  ounce: "oz",
  ounces: "oz",
  oz: "oz",
  "fl oz": "fl oz",
  pound: "lb",
  pounds: "lb",
  lb: "lb",
  lbs: "lb",
  gram: "g",
  grams: "g",
  g: "g",
  kilogram: "kg",
  kilograms: "kg",
  kg: "kg",
  milliliter: "ml",
  milliliters: "ml",
  ml: "ml",
  liter: "l",
  liters: "l",
  l: "l",
  pinch: "pinch",
  pinches: "pinch",
  dash: "dash",
  dashes: "dashes",
  quart: "quart",
  quarts: "quarts",
  pint: "pint",
  pints: "pints",
  can: "can",
  cans: "cans",
  package: "package",
  packages: "packages",
  stick: "stick",
  sticks: "sticks",
  slice: "slice",
  slices: "slices",
  clove: "clove",
  cloves: "cloves",
};

// "1", "1 1/2", "1/2", "½", "1½", "1.5", "2-3", "2 to 3".
const NUMBER = String.raw`(?:\d*\s*[½⅓⅔¼¾⅛⅜⅝⅞]|\d+(?:\.\d+)?(?:\s+\d+/\d+)?|\d+/\d+)`;
// nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
const AMOUNT = new RegExp(String.raw`^(${NUMBER}(?:\s*(?:-|–|to)\s*${NUMBER})?)\s+(.*)$`, "i");

// A unit typed straight after its number ("200g", "1/2cup"), on its own word: never the "l" of "2large".
const ATTACHED_UNIT = /^((?:\d+\s+)?\d+(?:[./]\d+)?|\d*[½⅓⅔¼¾⅛⅜⅝⅞])(g|kg|ml|l|oz|lbs?|tbsp|tsp|cups?)\b/i;

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
// A list typed with bullets or numbers ("- 2 eggs", "1. Heat the oven") keeps only the words.
const without_marker = (line: string, numbered: boolean) =>
  line.replace(numbered ? /^\s*(?:[-*•·]|\d{1,2}[.)](?!\d)|step\s+\d{1,2}[.:)]?)\s*/i : /^\s*[-*•·]\s*/, "");

/** One typed ingredient line as amount, unit and the rest. A line with no amount is all ingredient ("salt to taste"). */
export function parse_ingredient_line(line: string): Ingredient {
  // "200g flour" is read as "200 g flour".
  const text = tidy(without_marker(line, false)).replace(ATTACHED_UNIT, "$1 $2");
  const match = AMOUNT.exec(text);
  if (!match) return { amount: "", unit: "", item: text };
  // "1 ½" is written "1½", as the servings counter reads it.
  const amount = tidy(
    match[1]
      .replace(/\s*(?:-|–)\s*/, "-")
      .replace(/\s+to\s+/i, " to ")
      .replace(/(\d)\s+([½⅓⅔¼¾⅛⅜⅝⅞])/g, "$1$2"),
  );
  const rest = match[2];
  const two = /^(fl\.?\s*oz\.?)\s+(.*)$/i.exec(rest);
  if (two) return { amount, unit: "fl oz", item: tidy(two[2]) };
  const unit = /^([a-z]+)\.?\s+(.*)$/i.exec(rest);
  const found = unit && UNIT_WORDS[unit[1].toLowerCase()];
  if (unit && found) return { amount, unit: found, item: tidy(unit[2].replace(/^of\s+/i, "")) };
  return { amount, unit: "", item: tidy(rest) };
}

const lines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

const whole = (text: string, max: number) => {
  const n = Number.parseInt(text.trim(), 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
};

/** What still has to be filled in before the recipe can be saved, as one sentence, or null when it's ready. */
export function form_problem(form: OwnRecipeForm): string | null {
  const missing: string[] = [];
  if (!tidy(form.title)) missing.push("a name");
  if (!lines(form.ingredients).length) missing.push("at least one ingredient");
  if (!lines(form.steps).length) missing.push("at least one step");
  if (missing.length) return `Add ${missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} and ${missing.at(-1)}`}.`;
  if (lines(form.ingredients).length > MAX_INGREDIENTS) return `A recipe can have up to ${MAX_INGREDIENTS} ingredients.`;
  if (lines(form.steps).length > MAX_STEPS) return `A recipe can have up to ${MAX_STEPS} steps.`;
  return null;
}

/** Most drinks only ever contain these (Relish's 406 drinks: eggs 21, milk 17, tree nuts 11, fish 3, then 1 or 2). */
export const DRINK_ALLERGENS: readonly string[] = ["milk", "eggs", "tree nuts", "fish"];
const MAX_OTHER_ALLERGENS = 3;

/**
 * The allergens written under "Other": up to three, in lower case. One that is a major allergen by another spelling
 * ("Peanut", "dairy") counts as that allergen.
 */
export function read_other_allergens(text: string): { majors: string[]; rest: string[] } {
  const majors = new Set<string>();
  const rest: string[] = [];
  for (const raw of text.split(/[,;\n]/)) {
    const word = tidy(raw).toLowerCase().slice(0, 30);
    if (!word) continue;
    const major =
      MAJOR_ALLERGENS.find((a) => a.replace(/s$/, "") === word.replace(/s$/, "")) ??
      (/^(?:dairy|lactose)$/.test(word) ? "milk" : /^(?:egg|egg whites?)$/.test(word) ? "eggs" : undefined);
    if (major) majors.add(major);
    else if (!rest.includes(word) && rest.length < MAX_OTHER_ALLERGENS) rest.push(word);
  }
  return { majors: [...majors], rest };
}

/** The recipe the form describes, with the allergens its ingredients name. Check form_problem first. */
export function recipe_from_form(form: OwnRecipeForm): Recipe {
  const others = read_other_allergens(form.other_allergens);
  const recipe: Recipe = {
    title: tidy(form.title).slice(0, 120),
    description: tidy(form.description).slice(0, 600),
    servings: whole(form.servings, 100) || 1,
    prep_minutes: whole(form.prep_minutes, 2880),
    cook_minutes: whole(form.cook_minutes, 2880),
    ingredients: lines(form.ingredients)
      .slice(0, MAX_INGREDIENTS)
      .map((line) => parse_ingredient_line(line))
      .map((i) => ({ amount: i.amount.slice(0, 40), unit: i.unit.slice(0, 40), item: i.item.slice(0, 200) }))
      .filter((i) => i.item),
    steps: lines(form.steps)
      .slice(0, MAX_STEPS)
      .map((line) => tidy(without_marker(line, true)).slice(0, 600))
      .filter(Boolean),
    allergens: [...MAJOR_ALLERGENS.filter((a) => form.allergens.includes(a) || others.majors.includes(a)), ...others.rest],
    cocktail:
      form.kind === "cocktail"
        ? {
            glass: tidy(form.glass).slice(0, 80),
            garnish: tidy(form.garnish).slice(0, 120),
            alcoholic: form.alcoholic,
            non_alcoholic_version: (form.alcoholic && tidy(form.non_alcoholic_version).slice(0, 600)) || null,
          }
        : null,
    note: tidy(form.note).slice(0, 600),
  };
  return with_ingredient_allergens(recipe);
}

/** The form for changing a recipe: its ingredients and steps one per line. */
export function form_from_recipe(kind: Kind, recipe: Recipe): OwnRecipeForm {
  return {
    kind,
    alcoholic: recipe.cocktail?.alcoholic ?? true,
    glass: recipe.cocktail?.glass ?? "",
    garnish: recipe.cocktail?.garnish ?? "",
    non_alcoholic_version: recipe.cocktail?.non_alcoholic_version ?? "",
    title: recipe.title,
    description: recipe.description,
    servings: recipe.servings ? String(recipe.servings) : "",
    prep_minutes: recipe.prep_minutes ? String(recipe.prep_minutes) : "",
    cook_minutes: recipe.cook_minutes ? String(recipe.cook_minutes) : "",
    ingredients: recipe.ingredients.map((i) => [i.amount, i.unit, i.item].filter((p) => p.trim()).join(" ")).join("\n"),
    steps: recipe.steps.join("\n"),
    note: recipe.note,
    allergens: recipe.allergens.filter((a) => MAJOR_ALLERGENS.includes(a)),
    other_allergens: recipe.allergens.filter((a) => !MAJOR_ALLERGENS.includes(a)).join(", "),
  };
}
