// Standard drinks: how much alcohol a drink holds, as US standard drinks (14 g of pure alcohol each). Worked out from
// each ingredient's volume and a typical strength (ABV) for what it is; no AI and no label lookups.
import { parse_quantity } from "../recipes/scale";
import type { Ingredient, Recipe } from "../recipes/types";
import { ETHANOL_G_PER_ML, ML_PER_FL_OZ, STANDARD_DRINK_ALCOHOL_G, STANDARD_DRINK_STEP } from "./rules";

/**
 * Typical strength by ingredient, most specific first. Labels vary; these are the usual bottlings. Sources: US 80-proof
 * spirit standard, NIAAA (wine 12%, beer 5%), and the common strengths of the named liqueurs and fortified wines.
 */
const ABV: [RegExp, number][] = [
  // Alcohol-free stand-ins and flavourings are never counted.
  [/\b(?:non[- ]?alcoholic|alcohol[- ]free|zero[- ]proof|0\.0|n\/a)\b|\bextract\b|\bsyrup\b|\bnon-alc\b/, 0],
  [/\bbitters\b/, 0.447],
  [/\b(?:overproof|navy strength|151)\b/, 0.57],
  [/\babsinthe\b/, 0.6],
  [/\byellow chartreuse\b/, 0.4],
  [/\b(?:green )?chartreuse\b/, 0.55],
  [/\b(?:cointreau|grand marnier|curaçao|curacao|orange liqueur)\b/, 0.4],
  [/\btriple sec\b/, 0.3],
  [/\bmaraschino\b/, 0.32],
  [/\b(?:irish cream|cream liqueur|baileys)\b/, 0.17],
  [/\blicor\s*43\b/, 0.31],
  [/\b(?:coffee liqueur|kahl[uú]a)\b/, 0.2],
  [/\b(?:st[- ]germain|elderflower liqueur)\b/, 0.2],
  [/\baperol\b/, 0.11],
  [/\bcampari\b/, 0.24],
  [/\b(?:amaro|amaretto|fernet|b[ée]n[ée]dictine|drambuie|galliano|frangelico|sloe gin|limoncello|falernum|liqueur|cr[eè]me de)\b/, 0.25],
  [/\b(?:vermouth|lillet|cocchi|sherry|fino|amontillado|oloroso|manzanilla|madeira|marsala)\b/, 0.17],
  [/\bport\b/, 0.2],
  [/\b(?:champagne|prosecco|cava|cr[eé]mant|sparkling wine|wine)\b/, 0.12],
  [/\b(?:hard cider|cider)\b(?! vinegar)/, 0.05],
  [/\b(?:beer|lager|stout|guinness|pilsner|ale)\b(?!.*\bginger\b)/, 0.05],
  [/\bsake\b/, 0.15],
  // Named spirits and aperitifs the generic words don't catch (2026-12-09 review: Pimm's, schnapps and Cynar drinks
  // read as alcohol-free). Usual US bottlings.
  [/\bpimm'?s\b/, 0.25],
  [/\bschnapps\b|\bpucker\b/, 0.2],
  [/\bcynar\b/, 0.165],
  [/\bchambord\b/, 0.165],
  [/\bdubonnet\b/, 0.15],
  [/\bj[äa]germeister\b/, 0.35],
  [/\bsouthern comfort\b/, 0.35],
  [/\bshochu\b/, 0.25],
  [/\baguardiente\b/, 0.3],
  [/\bsingle malt\b/, 0.4],
  [
    /\b(?:gin|genever|vodka|rum|rhum|cacha[cç]a|tequila|mezcal|whiske?y|bourbon|scotch|rye|brandy|cognac|armagnac|calvados|pisco|applejack|grappa|aquavit|akvavit|soju|baijiu|arak|ouzo|pastis|singani)\b(?! bread| flour| vinegar| cake)/,
    0.4,
  ],
];

/** The typical strength of an ingredient, 0 for anything without alcohol. */
export function typical_abv(item: string): number {
  const text = item.toLowerCase();
  if (/\bginger (?:beer|ale)\b|\broot beer\b|\bbeer[- ]battered\b/.test(text)) return 0;
  // "Elderflower liqueur or syrup" counts as the liqueur, so a drink's alcohol is never understated.
  const rules = /\bliqueur\b/.test(text) && !/\bnon[- ]?alcoholic\b|\balcohol[- ]free\b/.test(text) ? ABV.slice(1) : ABV;
  for (const [pattern, abv] of rules) if (pattern.test(text)) return abv;
  return 0;
}

/** Millilitres per unit, for the units drinks are written in. */
const ML: Record<string, number> = {
  oz: ML_PER_FL_OZ,
  "fl oz": ML_PER_FL_OZ,
  ounce: ML_PER_FL_OZ,
  ounces: ML_PER_FL_OZ,
  ml: 1,
  cl: 10,
  l: 1000,
  liter: 1000,
  tsp: 4.93,
  teaspoon: 4.93,
  tbsp: 14.79,
  tablespoon: 14.79,
  "bar spoon": 5,
  barspoon: 5,
  dash: 0.62,
  dashes: 0.62,
  drop: 0.05,
  drops: 0.05,
  splash: 7.4,
  cup: 236.6,
  cups: 236.6,
  shot: 44.4,
};

/** An ingredient's volume in ml, or null when it can't be read. "1 bottle (12 oz)" uses the size in brackets. */
export function ingredient_ml(ing: Pick<Ingredient, "amount" | "unit">): number | null {
  const range = ing.amount.split(/\s*[-–]\s*|\s+to\s+/);
  const count = parse_quantity(range[range.length - 1] ?? "");
  if (count === null) return null;
  const unit = ing.unit.toLowerCase().trim();
  const inner = /\((\d+(?:\.\d+)?)\s*(oz|fl oz|ml|cl)\)/.exec(unit);
  if (inner) return count * Number(inner[1]) * ML[inner[2]];
  const per = ML[unit] ?? ML[unit.replace(/s$/, "")];
  return per === undefined ? null : count * per;
}

/** `value` null: the recipe says it has alcohol, but no ingredient's strength is known, so no number is shown. */
export type StandardDrinks = { alcohol_free: true } | { alcohol_free: false; value: number | null; at_least: boolean };

/**
 * The standard drinks in one serving of a drink, rounded to the nearest half. `at_least` when an ingredient with
 * alcohol has no amount that can be measured ("top with champagne"). Alcohol-free when nothing in it has alcohol.
 */
export function standard_drinks(recipe: Pick<Recipe, "servings" | "ingredients" | "cocktail">): StandardDrinks {
  const alcohol = alcohol_grams(recipe);
  if (alcohol === "none") return { alcohol_free: true };
  if (alcohol.grams === null) return { alcohol_free: false, value: null, at_least: false };
  return { alcohol_free: false, value: round_to_step(alcohol.grams / STANDARD_DRINK_ALCOHOL_G), at_least: alcohol.at_least };
}

/**
 * Grams of pure alcohol in one serving, unrounded: "none" for an alcohol-free drink, null grams when it has alcohol
 * but no ingredient's strength is known. `at_least` when an alcoholic ingredient has no measurable amount.
 */
export function alcohol_grams(
  recipe: Pick<Recipe, "servings" | "ingredients" | "cocktail">,
): "none" | { grams: number | null; at_least: boolean } {
  if (recipe.cocktail?.alcoholic === false) return "none";
  let grams = 0;
  let at_least = false;
  let any = false;
  for (const ing of recipe.ingredients) {
    const abv = typical_abv(ing.item);
    if (!abv) continue;
    any = true;
    const ml = ingredient_ml(ing);
    if (ml === null) at_least = true;
    else grams += ml * abv * ETHANOL_G_PER_ML;
  }
  // Alcohol-free only when nothing in it is alcoholic and the recipe doesn't say it has alcohol.
  if (!any) return recipe.cocktail?.alcoholic === true ? { grams: null, at_least: false } : "none";
  return { grams: grams / Math.max(1, recipe.servings || 1), at_least };
}

/** Rounded to the nearest STANDARD_DRINK_STEP (0.5). */
export const round_to_step = (n: number, step = STANDARD_DRINK_STEP): number => Math.round(n / step) * step;

/** "1.5 standard drinks", "About 1 standard drink or more", "Less than half a standard drink", "Alcohol-free". */
export function standard_drinks_text(drinks: StandardDrinks): string {
  if (drinks.alcohol_free) return "Alcohol-free";
  const { value, at_least } = drinks;
  if (value === null) return "Contains alcohol";
  const more = at_least ? " or more" : "";
  if (value < STANDARD_DRINK_STEP) return `Less than half a standard drink${more}`;
  return `${value} standard drink${value === 1 ? "" : "s"}${more}`;
}

/** The drink line on a recipe or card: "180 calories · 1.5 standard drinks". Calories only when shown and known. */
export function drink_line(calories: number | null, drinks: StandardDrinks, show_calories = true): string {
  const parts = [];
  if (show_calories && calories !== null) parts.push(`${Math.round(calories)} calories`);
  parts.push(standard_drinks_text(drinks));
  return parts.join(" · ");
}
