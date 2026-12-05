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

function singular(word: string): string {
  if (SINGULAR[word]) return SINGULAR[word];
  if (NOT_PLURAL.has(word) || word.length < 4 || !word.endsWith("s") || word.endsWith("ss")) return word;
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(?:ch|sh|x)es$/.test(word)) return word.slice(0, -2);
  return word.slice(0, -1);
}

// Words that only describe the ingredient after them, so a comma after them doesn't end its name: "boneless, skinless
// chicken thighs" is chicken thighs, not "boneless".
const LEADING_DESCRIPTION =
  /^(?:(?:boneless|skinless|skin-on|bone-in|fresh|large|small|medium|extra-large|ripe|raw|frozen|thawed|whole|unsalted|salted|lean|thick|thin|soft|firm|good-quality|organic|plain|seedless|sweet|unsweetened|hot|cold|warm)\s*)+$/i;
// What a part after a comma starts with when it says how to prepare or use the ingredient ("zested and juiced",
// "or to taste", "1 1/2 inches thick"), rather than naming another ingredient.
const PREPARATION =
  /^(?:[a-z-]{3,}ed\b|beaten\b|broken\b|\d|split\b|ground\b|cut\b|torn\b|slit\b|kept\b|partly\b|plus\b|or\b|and\b|at\b|about\b|to\b|for\b|from\b|each\b|such as\b|preferably\b|optional\b|room\b|divided\b|if\b|in\b|into\b|with\b|without\b|thinly\b|finely\b|roughly\b|coarsely\b|lightly\b|freshly\b|very\b|well\b|left\b|any\b|as\b|see\b|on the side\b)/i;
// Parts of one ingredient, or its form, named after a comma: "stems and leaves", "whites and greens", "fresh or frozen".
const PART_OF_IT = /^(?:fresh|frozen|stems?|leaves|whites?|greens|tops|skins?|seeds?|casings?|cloves|tender parts?)\b/i;
const SERVING = /\b(?:for serving|to serve|to garnish|for garnish|for dipping)\b.*$/i;
const CONJUNCTION = /\s+(?:and|or|&)\s+/;

/** A part after a comma that says how the ingredient is prepared, sized or used. */
const preparation = (part: string) =>
  PREPARATION.test(part) || PART_OF_IT.test(part) || part.split(CONJUNCTION).every((p) => PREPARATION.test(p) || PART_OF_IT.test(p));

/**
 * The ingredients one recipe line names, without how they are prepared: "boneless, skinless chicken thighs, cut into
 * pieces" → ["boneless skinless chicken thighs"]; "chopped cilantro, basmati rice and naan, to serve" → ["chopped
 * cilantro", "basmati rice", "naan"]; "lemon, zested and juiced" → ["lemon"]. Only a list written "A, B and C" is
 * split, so "Kashmiri chili powder or sweet paprika" and "peas and rice" stay one ingredient.
 */
export function ingredient_names(text: string): string[] {
  const parts = text
    .replace(/\([^)]*\)/g, " ")
    .replace(SERVING, "")
    .split(/[,;]/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (!parts.length) return [];
  let first = parts[0];
  let i = 1;
  const describes = (part: string) => LEADING_DESCRIPTION.test(part) || part.split(" ").every((w) => /^[a-z-]{3,}ed$/i.test(w));
  while (describes(first) && i < parts.length) first = `${first} ${parts[i++]}`;
  const rest = parts.slice(i);
  // How it's prepared comes last ("…, peeled and cut into chunks"), so that is set aside first.
  while (rest.length && preparation(rest[rest.length - 1])) rest.pop();
  // What's left is a list only when it ends "…, B and C"; otherwise it describes the first ingredient ("…, casings removed").
  if (!rest.length || !CONJUNCTION.test(rest[rest.length - 1])) return [first];
  const last = rest.pop()!;
  const at = last.search(CONJUNCTION);
  const tail = last.slice(at).replace(/^\s+(?:and|or|&)\s+/, "");
  return [first, ...rest, last.slice(0, at), tail].filter(Boolean);
}

/** The ingredient itself, in a comparable form: "2 Large Eggs, beaten" → "egg"; "Scallions (thinly sliced)" → "green onion". */
export function ingredient_key(text: string): string {
  const words = (ingredient_names(text)[0] ?? "")
    .toLowerCase()
    .split(/\bor\b/)[0]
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
  const exact = pantry_keys.get(key);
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
/** Water and ice. "Water or chicken broth" isn't: the person may need the broth. */
export const always_on_hand = (text: string): boolean => {
  const choices = (ingredient_names(text)[0] ?? "").split(/\bor\b/i);
  return choices.every((choice) => ALWAYS_ON_HAND.has(ingredient_key(choice)));
};
