// The steps are written for the recipe's own yield, and some name an amount ("1 tbsp of the butter"). Those words are
// never rewritten: "a 1-cup scoop" or "2 tbsp at a time" must stay as they are. When the servings change, this line
// says what the amounts are for.
const AMOUNT = /(?:\d|[¼½¾⅓⅔⅛⅜⅝⅞])\s*-?\s*(?:cups?|tbsp|tsp|tablespoons?|teaspoons?|oz|ounces?|lbs?|pounds?|g|kg|ml|dash(?:es)?)\b/i;

export function step_amounts_note(steps: readonly string[], written_for: number, servings: number): string | null {
  const base = Math.max(1, written_for || 1);
  if (servings === base || !steps.some((step) => AMOUNT.test(step))) return null;
  return `Amounts named in the steps are for ${base} ${base === 1 ? "serving" : "servings"}. For ${servings}, go by the ingredients list.`;
}
