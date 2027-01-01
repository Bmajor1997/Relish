// Comparing ingredient names written different ways ("2 large eggs, beaten" and "egg"; "scallions" and "green
// onions"). A match is only called certain when the names mean the same thing; a name that only shares a word
// ("cheese" and "cheddar cheese", "chicken" and "chicken thighs") is a possible match the person should check.

// Words that say how an ingredient is cut, sized or prepared, not what it is. Words for a different form of it
// ("fresh", "dried", "cooked", "uncooked", "frozen", "canned") are kept: dried basil isn't fresh basil, and cooked
// rice isn't uncooked rice, so those never count as a certain match or the same pantry item.
const DESCRIPTORS = new Set(
  (
    "freshly large small medium extra big baby ripe chopped finely roughly coarsely diced minced sliced thinly thickly " +
    "grated shredded crushed peeled seeded pitted halved quartered cubed trimmed rinsed drained " +
    "softened melted cold warm hot room temperature beaten whole boneless skinless packed loosely lightly heaped level " +
    "optional plus more about cup cups of to taste for serving garnish juiced zested " +
    // Units, when a recipe writes them into the ingredient ("2 tsp dried basil").
    "tsp teaspoon teaspoons tbsp tablespoon tablespoons oz ounce ounces lb lbs pound pounds g gram grams ml pinch dash"
  ).split(" "),
);
// The same ingredient by another name. Keys and values are already singular.
const SYNONYMS: Record<string, string> = {
  scallion: "green onion",
  "spring onion": "green onion",
  coriander: "cilantro",
  "coriander leaf": "cilantro",
  "garbanzo bean": "chickpea",
  "confectioners sugar": "powdered sugar",
  "icing sugar": "powdered sugar",
  "bicarbonate of soda": "baking soda",
  "caster sugar": "superfine sugar",
  aubergine: "eggplant",
  courgette: "zucchini",
  "simple syrup": "simple syrup",
  "all purpose flour": "flour",
  "all-purpose flour": "flour",
  "plain flour": "flour",
  "kosher salt": "salt",
  "sea salt": "salt",
  "table salt": "salt",
  "black pepper": "pepper",
  "ground black pepper": "pepper",
  "extra virgin olive oil": "olive oil",
  "extra-virgin olive oil": "olive oil",
  "unsalted butter": "butter",
  "salted butter": "butter",
  "large egg": "egg",
  // "3 garlic cloves" is garlic; "cloves" alone stays the spice.
  "garlic clove": "garlic",
};
// Words whose plural isn't just the singular plus "s".
const SINGULAR: Record<string, string> = {
  tomatoes: "tomato",
  potatoes: "potato",
  leaves: "leaf",
  berries: "berry",
  cherries: "cherry",
  anchovies: "anchovy",
  chilies: "chili",
  chillies: "chili",
  radishes: "radish",
  peaches: "peach",
  dashes: "dash",
  knives: "knife",
  halves: "half",
  loaves: "loaf",
};
// Words ending in "s" that aren't plurals.
const NOT_PLURAL = new Set([
  "asparagus",
  "hummus",
  "couscous",
  "molasses",
  "swiss",
  "brussels",
  "citrus",
  "bitters",
  "grits",
  "lemongrass",
  "glass",
  "chips",
]);

export function singular(word: string): string {
  if (SINGULAR[word]) return SINGULAR[word];
  if (NOT_PLURAL.has(word) || word.length < 4 || !word.endsWith("s") || word.endsWith("ss")) return word;
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(?:ch|sh|x)es$/.test(word)) return word.slice(0, -2);
  return word.slice(0, -1);
}

/** The ingredient itself, in a comparable form: "2 Large Eggs, beaten" → "egg"; "Scallions (thinly sliced)" → "green onion". */
export function ingredient_key(text: string): string {
  const words = text
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .split(/,|;|\bor\b|\bfor serving\b|\bto serve\b/)[0]
    .replace(/[’']/g, "")
    .replace(/[^a-z\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !DESCRIPTORS.has(w))
    .map(singular);
  const joined = words.join(" ").trim();
  return SYNONYMS[joined] ?? joined;
}

export type MatchStrength = "have" | "maybe" | "missing";

/**
 * How well an ingredient the recipe needs matches what the pantry has: "have" when the names mean the same thing,
 * "maybe" when they only share a word (the person checks), "missing" otherwise. `with` is the pantry item it matched.
 */
export function match_ingredient(needed: string, pantry_keys: Map<string, string>): { strength: MatchStrength; with?: string } {
  const key = ingredient_key(needed);
  if (!key) return { strength: "missing" };
  // Lime juice is lime juice, whether or not the recipe or the person wrote "fresh".
  const other = /\bjuice$/.test(key) ? (key.startsWith("fresh ") ? key.slice(6) : `fresh ${key}`) : key;
  const exact = pantry_keys.get(key) ?? pantry_keys.get(other);
  if (exact) return { strength: "have", with: exact };
  const words = new Set(key.split(" "));
  for (const [have, label] of pantry_keys) {
    const theirs = have.split(" ");
    // "chicken" in the pantry and "chicken thigh" in the recipe, or "cheddar cheese" and "cheese": the same family,
    // not certainly the same thing.
    if (theirs.every((w) => words.has(w)) || key.split(" ").every((w) => theirs.includes(w))) return { strength: "maybe", with: label };
  }
  return { strength: "missing" };
}

// Ingredients nobody needs to buy or keep track of.
const ALWAYS_ON_HAND = new Set(["water", "ice", "ice cube", "crushed ice", "hot water", "cold water", "boiling water"]);
export const always_on_hand = (text: string): boolean => ALWAYS_ON_HAND.has(ingredient_key(text));
