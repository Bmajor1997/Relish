// "Plant-packed" (the code calls it vegetable-forward): a careful way to point out meals built mostly around plants,
// by how much of the dish they make up. The weights come from the catalog build (scripts/build_nutrition.py, read
// through nutrition.ts); the frying, processed-meat, sweetener and rich-ingredient checks run here. No AI, no cost,
// and no health or nutrition claim. Thresholds are in plantPackedRule.json.
// Based on public guidance:
// - USDA MyPlate / Dietary Guidelines for Americans: make half your plate fruits and vegetables, and choose foods
//   with less added sugar and saturated fat. https://www.myplate.gov
// - American Heart Association, "Don't Fry! Give Healthy Cooking Methods a Try" (heart.org).
// - WHO International Agency for Research on Cancer (2015): processed meat (bacon, ham, sausage...) is carcinogenic.
// A recipe that doesn't meet the rule gets no label at all: never a "not healthy" one.
import { built_facts, type BuiltFacts } from "./nutrition";
import PLANT_PACKED_RULE from "./plantPackedRule.json";
import { parse_quantity } from "./scale";
import type { Ingredient, Kind, Recipe } from "./types";

/** What the rule needs from a recipe, so the Home shelves can run it on the bundled data directly. */
export type RuleRecipe = Pick<Recipe, "servings" | "ingredients" | "steps"> & { cocktail: unknown };

/** Shown with the label and read by screen readers. */
export const VEGETABLE_FORWARD = "Plant-packed";
export const VEGETABLE_FORWARD_NOTE = "From the ingredient amounts. Not a nutrition rating or medical advice.";
export const VEGETABLE_FORWARD_CRITERIA = [
  `At least ${Math.round(PLANT_PACKED_RULE.min_share * 100)}% of the dish's edible weight is vegetables, beans or lentils, whole fruit, or whole grains, and at least ${PLANT_PACKED_RULE.min_plants} different ones.`,
  `At least ${PLANT_PACKED_RULE.min_per_serving_g} g of them in each serving.`,
  "Weighed from the amounts in the recipe, with dry grains and beans counted as cooked. Water and broth, garnishes and optional extras don't count; oil, sauces and measured sides do. White potatoes, juices, flours and seasonings aren't counted as plants.",
  "Not deep-fried.",
  "No processed meat, like bacon, ham or sausage.",
  "Under 2 tablespoons of sugar, honey or syrup a serving.",
  "Under 2 tablespoons of butter, cream, cheese or mayonnaise a serving.",
  "No label when an amount can't be weighed. These are Relish's ingredient rules, not nutrition guidelines.",
];
const PROCESSED_MEAT =
  /\b(?:bacon|ham\b|hams|prosciutto|pancetta|salami|pepperoni|chorizo|sausages?|hot dogs?|frankfurters?|kielbasa|andouille|mortadella|bologna|corned beef|pastrami|guanciale|lardons?|spam|jerky|deli|luncheon|soppressata|speck|'?nduja|salt pork|salt cod|saltfish|bresaola|cured|smoked (?:pork|ham|turkey|sausage))\b/gi;
/** "vegan sausage", "plant-based chorizo": not meat. */
const PLANT_PREFIX = /\b(?:vegan|plant-based|meatless|vegetarian|veggie|soy|tofu|mushroom)\s+\S*$/i;
const DEEP_FRIED = /deep[- ]?fr|for (?:deep[- ])?frying|oil to 3\d\d|to 3\d\d\s*°?\s*f\b|fryer/i;
const SWEETENER = /\b(?:sugar|honey|maple syrup|agave|molasses|syrup|condensed milk|jaggery|piloncillo|chocolate)\b/i;
const RICH =
  /\b(?:heavy cream|double cream|cream cheese|butter|ghee|mascarpone|cheese|parmesan|cheddar|mozzarella|gruyère|gruyere|ricotta|feta|paneer|crème fraîche|sour cream|coconut cream|lard|shortening|suet|mayonnaise|mayo|aioli|gouda|halloumi|queso|cotija|goat cheese|cream\b)\b/i;

/** Cups from explicit volume measures; unknown quantities must never be treated as zero. */
function cups({ amount, unit }: Ingredient): number | null {
  const range = amount.split(/\s*[-–]\s*|\s+to\s+/);
  const n = parse_quantity(range[range.length - 1] ?? ""); // the top of a range, to stay careful
  if (n === null || !Number.isFinite(n) || n < 0) return null;
  const u = unit.toLowerCase();
  if (u.startsWith("cup")) return n;
  if (u.startsWith("tbsp") || u.startsWith("tablespoon")) return n / 16;
  if (u.startsWith("tsp") || u.startsWith("teaspoon")) return n / 48;
  if (/^(?:fl oz|fluid ounces?)$/.test(u)) return n / 8;
  if (u.startsWith("stick")) return n / 2;
  return null;
}

const has_processed_meat = (item: string) => [...item.matchAll(PROCESSED_MEAT)].some((m) => !PLANT_PREFIX.test(item.slice(0, m.index)));

/** Why a recipe is or isn't vegetable-forward, for tests and checks. */
export function vegetable_forward_reason(
  recipe: RuleRecipe,
  kind: Kind = "meal",
  measure: (r: Pick<Recipe, "servings" | "ingredients">) => BuiltFacts | null = built_facts,
): { ok: boolean; why: string } {
  if (kind !== "meal" || recipe.cocktail) return { ok: false, why: "drink" };
  const ingredients = recipe.ingredients ?? [];
  if (ingredients.length < 4) return { ok: false, why: "too little to go on" };
  const text = [...(recipe.steps ?? []), ...ingredients.map((i) => i.item)].join(" ");
  if (DEEP_FRIED.test(text)) return { ok: false, why: "deep-fried" };
  if (ingredients.some((i) => has_processed_meat(i.item))) return { ok: false, why: "processed meat" };
  const servings = Math.max(1, recipe.servings || 1);
  const limited = ingredients.filter((i) => SWEETENER.test(i.item) || RICH.test(i.item));
  if (limited.some((i) => cups(i) === null)) return { ok: false, why: "unknown sweetener or rich-ingredient quantity" };
  const per_serving = (re: RegExp) => ingredients.filter((i) => re.test(i.item)).reduce((sum, i) => sum + (cups(i) ?? 0), 0) / servings;
  if (per_serving(SWEETENER) >= 1 / 8) return { ok: false, why: "sweet" };
  if (per_serving(RICH) >= 1 / 8) return { ok: false, why: "rich" };
  // How much of the dish is plants, by edible weight, from the catalog build (see nutrition.ts). A recipe the build
  // hasn't measured (an edited copy, a server recipe, a line without an amount or mapping) gets no label.
  const measured = measure({ servings: recipe.servings, ingredients });
  if (!measured) return { ok: false, why: "not measured" };
  const plant = measured.plant;
  if ("unknown" in plant) return { ok: false, why: `can't measure: ${plant.unknown}` };
  const { min_share, min_per_serving_g, min_plants } = PLANT_PACKED_RULE;
  const why = `${Math.round(plant.share * 100)}% plants by weight, ${plant.per_serving_g} g a serving, ${plant.plants} kinds`;
  return { ok: plant.share >= min_share && plant.per_serving_g >= min_per_serving_g && plant.plants >= min_plants, why };
}

export const is_vegetable_forward = (recipe: RuleRecipe, kind: Kind = "meal"): boolean => vegetable_forward_reason(recipe, kind).ok;
