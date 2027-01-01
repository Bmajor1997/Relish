// Tonight's pick from the pantry: what the person already has to drink, and the meals that go with it. Some things are
// ready to pour (orange juice, lemonade); others make one of the everyday drinks (lemons, mangoes).
import { ingredient_key } from "../planner/ingredientNames";
import { ALL_PAIRINGS, type Pairing } from "../recipes/shelves";

/** Ready to pour, what it is called on the card, and the meals of Tonight's pick that go with it. */
const READY: [name: string, match: RegExp, meals: string][] = [
  [
    "orange juice",
    /\borange juice\b|\boj\b/,
    "eggs-benedict fish-tacos chicken-enchiladas grilled-salmon beef-bulgogi trinidadian-doubles",
  ],
  ["apple juice", /\bapple juice\b/, "pulled-pork-sandwich cheeseburger chicken-parmesan coq-au-vin mushroom-risotto"],
  ["cranberry juice", /\bcranberry juice\b/, "grilled-salmon coq-au-vin ribeye-steak clam-chowder pulled-pork-sandwich"],
  ["grape juice", /\bgrape juice\b/, "lasagna coq-au-vin ribeye-steak spaghetti-carbonara mushroom-risotto"],
  ["pineapple juice", /\bpineapple juice\b/, "fish-tacos beef-bulgogi pad-thai trinidadian-doubles peruvian-ceviche jambalaya"],
  [
    "mango juice",
    /\bmango (?:juice|nectar)\b/,
    "chicken-tikka-masala butter-chicken trinidadian-doubles thai-green-curry chicken-shawarma",
  ],
  ["pomegranate juice", /\bpomegranate juice\b/, "chicken-shawarma grilled-salmon paella ribeye-steak"],
  ["lemonade", /\blemonade\b/, "fish-and-chips cheeseburger chicken-shawarma fish-tacos pulled-pork-sandwich shrimp-scampi-pasta"],
  ["iced tea", /\b(?:iced|sweet) tea\b/, "pulled-pork-sandwich jambalaya gumbo cheeseburger clam-chowder"],
  ["ginger ale", /\bginger ale\b/, "butter-chicken pad-thai beef-bulgogi trinidadian-doubles ramen"],
  ["ginger beer", /\bginger beer\b/, "butter-chicken pad-thai beef-bulgogi trinidadian-doubles thai-green-curry"],
  ["root beer", /\broot beer\b/, "cheeseburger philly-cheesesteak pulled-pork-sandwich pepperoni-pizza"],
  ["cola", /\b(?:cola|coke|coca-cola|pepsi)\b/, "cheeseburger pepperoni-pizza philly-cheesesteak beef-tacos pulled-pork-sandwich"],
  ["lemon-lime soda", /\b(?:lemon-lime soda|sprite)\b/, "fish-and-chips pepperoni-pizza beef-tacos jambalaya"],
  ["orange soda", /\borange soda\b/, "pepperoni-pizza beef-tacos cheeseburger lasagna"],
  ["coconut water", /\bcoconut water\b/, "thai-green-curry pad-thai peruvian-ceviche chicken-tikka-masala"],
  [
    "sparkling water",
    /\b(?:sparkling|mineral) water\b|\bseltzer\b|\bclub soda\b/,
    "spaghetti-carbonara shrimp-scampi-pasta mushroom-risotto grilled-salmon paella lasagna",
  ],
];
// Not something to pour beside dinner: a drink with alcohol in it, or an ingredient that only has a drink's name.
const NOT_A_DRINK =
  /\b(?:hard|spiked|boozy|alcoholic|long island|liqueur|vodka|gin|rum|tequila|whiske?y|bourbon|wine|concentrate|syrup|powder(?:ed)?|mix|vinegar|extract|cubes?|cand(?:y|ies)|sauce|marinade)\b/;

/** What makes an everyday drink: its main ingredient, as ingredient_key writes it. */
const MAKES: Record<string, string[]> = {
  lemon: ["mint-lemonade"],
  strawberry: ["strawberry-lemonade"],
  peach: ["peach-iced-tea"],
  "black tea": ["lemon-iced-tea", "iced-tea-lemonade"],
  "green tea": ["iced-green-tea"],
  hibiscus: ["hibiscus-iced-tea"],
  watermelon: ["watermelon-agua-fresca"],
  cucumber: ["cucumber-lime-agua-fresca", "cucumber-mint-water"],
  pineapple: ["pineapple-agua-fresca"],
  mango: ["mango-lime-cooler"],
  ginger: ["ginger-lime-soda"],
  orange: ["sparkling-orange-soda"],
};
/** "Fresh Mangoes" → "mango", "Black tea bags" → "black tea"; dried or candied fruit stays itself and makes nothing. */
const main_ingredient = (name: string) =>
  ingredient_key(name)
    .replace(/^(?:fresh|frozen|navel|english|persian|dried(?= hibiscus))\s+/, "")
    .replace(/\s+(?:bag|flower|root)$/, "")
    .replace(/^mangoe$/, "mango");

/** The pantry item a suggestion comes from, as the person wrote it, and what to pour (null: it makes an everyday drink). */
export type FromPantry = { item: string; pour: string | null };
export type PantryPairing = Pairing & { pantry: FromPantry };

/** One choice for each drink the pantry can give, with the meals that go with it. */
export function pantry_choices(pantry: readonly string[]): PantryPairing[][] {
  const choices = new Map<string, PantryPairing[]>();
  const offer = (key: string, pairings: Pairing[], from: FromPantry) => {
    if (pairings.length && !choices.has(key))
      choices.set(
        key,
        pairings.map((pairing) => ({ ...pairing, pantry: from })),
      );
  };
  for (const item of pantry) {
    const text = item.toLowerCase();
    const ready = NOT_A_DRINK.test(text) ? undefined : READY.find(([, match]) => match.test(text));
    if (ready) {
      const [name, , meals] = ready;
      const ids = meals.split(" ");
      offer(
        name,
        ids.flatMap((id) => ALL_PAIRINGS.find((p) => p.meal.id === id) ?? []),
        { item, pour: name },
      );
    }
    for (const id of MAKES[main_ingredient(item)] ?? [])
      offer(
        id,
        ALL_PAIRINGS.filter((p) => p.everyday.id === id),
        { item, pour: null },
      );
  }
  // The same order however the pantry is sorted, so the pick stays put all evening.
  return [...choices].sort(([a], [b]) => a.localeCompare(b)).map(([, pairings]) => pairings);
}
