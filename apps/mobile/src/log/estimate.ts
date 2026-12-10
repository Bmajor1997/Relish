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
  return Object.fromEntries(EXTRA_KEYS.map((key) => [key, total(key)])) as DayExtras;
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
export const guess_log_kind = (text: string) =>
  /\b(gatorade|juice|soda|coffee|tea|beer|wine|cocktail|water|coke|pepsi|latte|smoothie|lemonade|drink)\b/i.test(text)
    ? ("cocktail" as const)
    : ("meal" as const);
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
  // The amount the estimate describes is always one of the choices, so it can show as selected when the estimate arrives.
  const own = Math.round(base * 100) / 100;
  const quantities = [0.5, 1, 2].includes(own) ? [0.5, 1, 2] : [0.5, 1, 2, own].sort((x, y) => x - y);
  return quantities.map((quantity) => ({
    multiplier: quantity === own ? 1 : quantity / base,
    label: `${quantity === 0.5 ? "½" : quantity} ${unit}${quantity > 1 ? "s" : ""}`,
  }));
}

/** Which portion choice matches the amount chosen (1 is the estimate's own amount), or -1. */
export function selected_portion(choices: readonly { multiplier: number }[], multiplier: number): number {
  return choices.findIndex((choice) => Math.abs(choice.multiplier - multiplier) < 1e-6);
}
