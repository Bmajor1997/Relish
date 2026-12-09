export type CalorieEstimate = {
  items: { name: string; quantity: number; unit: string; grams_or_ml: number; calories: number; confidence: "high" | "medium" | "low" }[];
  total_calories: number;
  understood_as: string;
};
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
        !["high", "medium", "low"].includes(i.confidence),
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
  return [0.5, 1, 2].map((quantity) => ({
    multiplier: quantity / base,
    label: `${quantity === 0.5 ? "½" : quantity} ${unit}${quantity === 2 ? "s" : ""}`,
  }));
}
