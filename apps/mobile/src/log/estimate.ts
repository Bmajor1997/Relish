import { plural_name } from "../planner/shoppingList";
import {
  ESTIMATE_MAX_CARBS_G,
  ESTIMATE_MAX_FAT_G,
  ESTIMATE_MAX_FIBER_G,
  ESTIMATE_MAX_FRUIT_VEG_SERVINGS,
  ESTIMATE_MAX_PROTEIN_G,
  ESTIMATE_MAX_SATURATED_FAT_G,
  ESTIMATE_MAX_SODIUM_MG,
  ESTIMATE_MAX_SUGAR_G,
} from "../health/rules";
import type { DayExtras } from "../health/logFacts";

export type CalorieEstimate = {
  items: {
    kind?: "food" | "drink";
    alcohol_g?: number | null;
    name: string;
    quantity: number;
    unit: string;
    grams_or_ml: number;
    calories: number;
    /** Per item, from the server (older answers have none): null or missing means unknown. */
    protein_g?: number | null;
    carbs_g?: number | null;
    fat_g?: number | null;
    sugar_g?: number | null;
    saturated_fat_g?: number | null;
    sodium_mg?: number | null;
    fiber_g?: number | null;
    fruit_veg_servings?: number | null;
    confidence: "high" | "medium" | "low";
  }[];
  total_calories: number;
  understood_as: string;
};
const EXTRA_CAPS = {
  alcohol_g: 430,
  protein_g: ESTIMATE_MAX_PROTEIN_G,
  carbs_g: ESTIMATE_MAX_CARBS_G,
  fat_g: ESTIMATE_MAX_FAT_G,
  sugar_g: ESTIMATE_MAX_SUGAR_G,
  saturated_fat_g: ESTIMATE_MAX_SATURATED_FAT_G,
  sodium_mg: ESTIMATE_MAX_SODIUM_MG,
  fiber_g: ESTIMATE_MAX_FIBER_G,
  fruit_veg_servings: ESTIMATE_MAX_FRUIT_VEG_SERVINGS,
};
type ExtraKey = keyof typeof EXTRA_CAPS;
const EXTRA_KEYS = Object.keys(EXTRA_CAPS) as ExtraKey[];
const bad_extra = (item: CalorieEstimate["items"][number], key: ExtraKey) => {
  const n = item[key];
  return n !== undefined && n !== null && (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > EXTRA_CAPS[key]);
};
/** An estimate's nutrients for the portion chosen; null unless every item knows that nutrient. */
export function estimate_extras(estimate: CalorieEstimate, multiplier: number): DayExtras {
  const total = (key: ExtraKey) => {
    const known = estimate.items.filter((i) => typeof i[key] === "number");
    return known.length && known.length === estimate.items.length
      ? Math.round(known.reduce((n, i) => n + (i[key] as number), 0) * multiplier * 10) / 10
      : null;
  };
  return Object.fromEntries(
    EXTRA_KEYS.filter((key) => key !== "alcohol_g" || estimate.items.some((item) => item.alcohol_g !== undefined)).map((key) => [
      key,
      total(key),
    ]),
  ) as DayExtras;
}
export function parse_estimate(value: unknown): CalorieEstimate {
  const x = value as CalorieEstimate;
  if (
    !x ||
    !Array.isArray(x.items) ||
    !x.items.length ||
    x.items.length > 12 ||
    typeof x.understood_as !== "string" ||
    x.understood_as.length > 2400 ||
    !Number.isInteger(x.total_calories) ||
    x.total_calories < 0 ||
    x.total_calories > 6000 ||
    x.items.some(
      (i) =>
        (i.kind !== undefined && i.kind !== "food" && i.kind !== "drink") ||
        typeof i.name !== "string" ||
        i.name.length > 160 ||
        typeof i.unit !== "string" ||
        i.unit.length > 40 ||
        !Number.isFinite(i.quantity) ||
        i.quantity <= 0 ||
        !Number.isFinite(i.grams_or_ml) ||
        i.grams_or_ml < 0 ||
        !Number.isInteger(i.calories) ||
        i.calories < 0 ||
        i.calories > 3000 ||
        !["high", "medium", "low"].includes(i.confidence) ||
        EXTRA_KEYS.some((key) => bad_extra(i, key)),
    ) ||
    x.items.reduce((sum, i) => sum + i.calories, 0) !== x.total_calories
  )
    throw new Error("Couldn't estimate. You can type the calories.");
  return x;
}
export const scale_estimate = (estimate: CalorieEstimate, multiplier: number) =>
  Math.min(6000, Math.round(estimate.total_calories * multiplier));
/** Every named part must be a drink; food in a mixed description keeps the entry Food. */
export const guess_log_kind = (text: string): "cocktail" | "meal" => {
  const parts = text
    .toLowerCase()
    .split(/\s+and\s+|\s*\+\s*|,\s*/)
    .filter((part) => part.trim());
  return parts.length > 0 &&
    parts.every(
      (part) =>
        !/\b(sandwich|burger|toast|eggs?|salad|rice|chicken|turkey|beef|pasta|soup|chips|fries|cake|bread|steak|pizza|tacos?)\b/.test(
          part,
        ) &&
        /\b(gatorade|juice|soda|coffee|tea|beer|wine|cocktail|water|coke|pepsi|latte|smoothie|lemonade|drink|margarita|martini|mojito)\b/.test(
          part,
        ),
    )
    ? "cocktail"
    : "meal";
};
export const estimate_log_kind = (estimate: CalorieEstimate): "cocktail" | "meal" =>
  estimate.items.length > 0 &&
  estimate.items.every((item) => item.kind === "drink" || (item.kind === undefined && guess_log_kind(item.name) === "cocktail"))
    ? "cocktail"
    : "meal";
/** "burger" → "burgers", "glass" → "glasses" (plural_name leaves words ending in s alone). */
const unit_plural = (unit: string) => (/(?:ss|sh|ch|x)$/.test(unit) ? `${unit}es` : plural_name(unit));

const MEASURES = /^(?:g|kg|ml|l|oz|fl oz|lb)$/;
const amount_text = (n: number) => (n === 0.5 ? "½" : n === 0.25 ? "¼" : n === 0.75 ? "¾" : String(Math.round(n * 100) / 100));

/**
 * One estimate item's serving in plain words, at the amount chosen: "1 large egg", "2 large eggs, fried",
 * "1 slice white bread", "12 fl oz beer", "2 servings chicken curry". The count word is never said twice, so an answer
 * with unit "egg" and name "eggs" reads "1 egg", not "1 egg eggs".
 */
export function serving_words(item: Pick<CalorieEstimate["items"][number], "quantity" | "unit" | "name">, multiplier = 1): string {
  const quantity = item.quantity * multiplier;
  const unit = item.unit.trim();
  const name = item.name.trim();
  const many = quantity > 1;
  const counted = (word: string) => (many && !MEASURES.test(word.toLowerCase()) ? unit_plural(word) : word);
  const lower_unit = unit.toLowerCase();
  const lower_name = name.toLowerCase();
  if (lower_name === lower_unit || lower_name === unit_plural(lower_unit)) return `${amount_text(quantity)} ${counted(unit)}`;
  // The name starts with the count ("large egg, fried"): say the count once.
  if (lower_name.startsWith(`${lower_unit},`) || lower_name.startsWith(`${lower_unit} `))
    return `${amount_text(quantity)} ${counted(unit)}${name.slice(unit.length)}`;
  return `${amount_text(quantity)} ${counted(unit)} ${name}`;
}

export function portion_choices(estimate: CalorieEstimate) {
  const item = estimate.items.length === 1 ? estimate.items[0] : null;
  let unit = "portion",
    base = 1;
  if (item) {
    const description = `${item.name} ${item.unit}`.toLowerCase();
    if (/^(servings?|drinks?|portions?)$/.test(item.unit)) {
      unit = item.unit.replace(/s$/, "");
      base = item.quantity;
    } else if (/bottle|gatorade/.test(description)) {
      unit = "bottle";
      base = /bottle/.test(item.unit) ? item.quantity : item.grams_or_ml / 591;
    } else if (/can|soda|coke|pepsi|beer/.test(description)) {
      unit = "can";
      base = /can/.test(item.unit) ? item.quantity : item.grams_or_ml / 355;
    } else if (/juice|wine|glass/.test(description)) {
      unit = "glass";
      base = /glass/.test(item.unit) ? item.quantity : item.grams_or_ml / (/wine/.test(description) ? 148 : 240);
    } else if (/coffee|tea|cup/.test(description)) {
      unit = "cup";
      base = /cup/.test(item.unit) ? item.quantity : item.grams_or_ml / 240;
    } else if (!/^(?:fl oz|oz|ml|g|grams?)$/.test(item.unit)) {
      unit = item.unit.replace(/s$/, "");
      base = item.quantity;
    }
  }
  if (!Number.isFinite(base) || base <= 0) {
    base = 1;
    unit = "portion";
  }
  // Several items have no one unit: Half, As described, Double.
  if (!item)
    return [
      { multiplier: 0.5, label: "Half" },
      { multiplier: 1, label: "As described" },
      { multiplier: 2, label: "Double" },
    ];
  // The amount the estimate describes is always one of the choices, so it can show as selected when the estimate arrives.
  const own = Math.round(base * 100) / 100;
  const quantities = [0.5, 1, 2].includes(own) ? [0.5, 1, 2] : [0.5, 1, 2, own].sort((x, y) => x - y);
  return quantities.map((quantity) => ({
    multiplier: quantity === own ? 1 : quantity / base,
    label: `${quantity === 0.5 ? "½" : quantity} ${quantity > 1 ? unit_plural(unit) : unit}`,
  }));
}

/** Which portion choice matches the amount chosen (1 is the estimate's own amount), or -1. */
export function selected_portion(choices: readonly { multiplier: number }[], multiplier: number): number {
  return choices.findIndex((choice) => Math.abs(choice.multiplier - multiplier) < 1e-6);
}
