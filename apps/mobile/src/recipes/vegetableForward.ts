// "Plant-packed" (the code calls it vegetable-forward): a careful, ingredient-based way to point out meals built
// mostly around plants. It is
// worked out on the phone from the recipe as written (no AI and no cost) and makes no health or nutrition claim.
// Based on public guidance:
// - USDA MyPlate / Dietary Guidelines for Americans: make half your plate fruits and vegetables, and choose foods
//   with less added sugar and saturated fat. https://www.myplate.gov
// - American Heart Association, "Don't Fry! Give Healthy Cooking Methods a Try" (heart.org).
// - WHO International Agency for Research on Cancer (2015): processed meat (bacon, ham, sausage...) is carcinogenic.
// A recipe that doesn't meet the rule gets no label at all: never a "not healthy" one.
import { parse_quantity } from "./scale";
import type { Ingredient, Kind, Recipe } from "./types";

/** What the rule needs from a recipe, so the Home shelves can run it on the bundled data directly. */
export type RuleRecipe = Pick<Recipe, "servings" | "ingredients" | "steps"> & { cocktail: unknown };

/** Shown with the label and read by screen readers. */
export const VEGETABLE_FORWARD = "Plant-packed";
export const VEGETABLE_FORWARD_NOTE = "From the ingredient list. Not a nutrition rating or medical advice.";
export const VEGETABLE_FORWARD_CRITERIA = [
  "At least half of the main ingredient entries are vegetables, beans or lentils, fruit, or whole grains. This counts entries, not portions or weight; seasonings, oil, onion, garlic, herbs and white potatoes don't count as plants.",
  "Fruit concentrates, molasses, syrups and garnishes don't count as whole fruit.",
  "Not deep-fried.",
  "No processed meat, like bacon, ham or sausage.",
  "Under 2 tablespoons of sugar, honey or syrup a serving.",
  "Under 2 tablespoons of butter, cream, cheese or mayonnaise a serving.",
  "No label when sweetener or rich-ingredient amounts cannot be checked. These are Relish's ingredient rules, not nutrition guidelines or a measure of half your plate.",
];

/** Ingredients that don't count either way: seasonings, fats, liquids and small aromatics. */
const MINOR =
  /\b(?:salt|pepper(?!s\b| jack)|peppercorns?|spices?|cumin|paprika|cayenne|turmeric|coriander seeds?|cinnamon|nutmeg|cloves?\b(?! garlic)|garlic|ginger|chil(?:e|i|li)(?! beans)|chiles?|chilies|jalapeños?|serranos?|thyme|oregano|rosemary|bay lea|parsley|cilantro|basil|mint|dill|chives|scallions?|green onions?|sage|oil|water|ice|vinegar|lemons?|limes?|lemon juice|lime juice|juice of|zest|broth|stock|bouillon|soy sauce|fish sauce|tamari|worcestershire|hot sauce|sriracha|mustard|ketchup|baking (?:soda|powder)|yeast|cornstarch|vanilla|garam masala|curry powder|chili powder|seasoning|sesame seeds|for serving|to serve|wedges|garnish|sugar|honey|maple syrup|cooking spray|msg|saffron|sumac|za'atar|five-spice|star anise|cardamom|fenugreek|bouquet|herbs|onions?|shallots?|leeks?|celery|carrots?(?! and)|lemongrass|galangal)\b/i;
/** Vegetables (not white potatoes), beans and lentils, whole fruit and whole grains. */
const PLANT =
  /\b(?:tomato(?:es)?|sweet potato(?:es)?|yams?|squash|zucchini|pumpkin|eggplants?|aubergine|bell peppers?|peppers\b|poblanos?|spinach|kale|chard|collards?|cabbage|bok choy|lettuce|arugula|greens|broccoli|cauliflower|brussels|asparagus|green beans|peas\b|snow peas|edamame|corn\b|okra|mushrooms?|beets?|turnips?|parsnips?|radish(?:es)?|cucumbers?|fennel|artichokes?|avocados?|beans?\b|chickpeas?|garbanzo|lentils?|dal\b|split peas|black-eyed|tofu|tempeh|apples?|pears?|berries|blueberries|strawberries|raspberries|bananas?|mangoes|mangos?|pineapple|peaches|plums|cherries|grapes|oranges?|dates|raisins|figs|pomegranate|olives|bean sprouts|sprouts|brown rice|wild rice|quinoa|oats|oatmeal|bulgur|farro|barley|whole[- ]wheat|whole[- ]grain|freekeh|buckwheat|millet|seaweed|nori|wakame|bamboo shoots|water chestnuts|jackfruit|plantains?|cassava|taro|watercress|endive|radicchio|tomatillos?|sauerkraut|kimchi|salsa|ackee|callaloo|moringa|chayote|daikon|lotus|shiitake|nopales)\b/i;
/** Made from a plant but not counted as one: juices, flours, sauces, fried snacks. */
const NOT_PLANT =
  /\b(?:tortillas?|cornmeal|cornbread|masa|polenta|grits|juice|ketchup|bean paste|black bean sauce|refried|chips|fries|sauce\b|powder|flour|starch|oil|noodles|syrup|molasses|concentrat(?:e|ed|es)|nectar|jam|preserves|candied|crisps|garnish|for serving|to serve)\b/i;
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

/** The ingredient's name without how it's prepared or its alternatives ("kale, stems removed" → "kale"). */
const head = (item: string) => item.split(/,|\(| or /)[0];

/** Why a recipe is or isn't vegetable-forward, for tests and checks. */
export function vegetable_forward_reason(recipe: RuleRecipe, kind: Kind = "meal"): { ok: boolean; why: string } {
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
  let plants = 0;
  let main = 0;
  for (const i of ingredients) {
    // Serving notes often follow a comma or parenthesis; do not lose them in head().
    // Vinegar is a dressing/seasoning, including when named after whole fruit.
    if (/\b(?:garnish|for serving|to serve|vinegar)\b/i.test(i.item)) continue;
    const name = head(i.item);
    if (PLANT.test(name) && !NOT_PLANT.test(name)) {
      plants += 1;
      main += 1;
    } else if (!MINOR.test(name)) main += 1;
  }
  return { ok: plants >= 2 && plants * 2 >= main, why: `${plants} of ${main} main ingredients are plants` };
}

export const is_vegetable_forward = (recipe: RuleRecipe, kind: Kind = "meal"): boolean => vegetable_forward_reason(recipe, kind).ok;
