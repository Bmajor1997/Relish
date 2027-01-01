// Whether the pantry can make a drink, for Tonight's pick. Recipes name the exact bottle ("London dry gin", "fresh lime
// juice", "vegan sweet vermouth"), while people write "gin", "limes" or "vermouth" in their pantry, so both are read as
// the same everyday name here. Garnishes, salt and anything marked optional aren't needed.
import { always_on_hand, ingredient_key } from "../planner/ingredientNames";
import type { Recipe } from "../recipes/types";

/** Everyday names, by how a bottle or an ingredient ends ("Tanqueray gin" is gin, "vodka sauce" isn't vodka). */
const NAMES: [RegExp, string][] = [
  [/\bvodka$/, "vodka"],
  [/\bsloe gin$/, "sloe gin"],
  [/\bgin$/, "gin"],
  [/\btequila$/, "tequila"],
  [/\bbourbon(?: whiske?y)?$/, "bourbon"],
  [/\brye(?: whiske?y)?$/, "rye"],
  [/\bscotch(?: whiske?y)?$/, "scotch"],
  [/\bwhiske?y$/, "whiskey"],
  [/\b(?:white|light|silver) rum$/, "white rum"],
  [/\b(?:dark|black|aged) rum$/, "dark rum"],
  [/\brum$/, "rum"],
  [/\b(?:cognac|brandy)$/, "brandy"],
  [/\b(?:cointreau|triple sec|orange liqueur|grand marnier|cura[cç]ao)$/, "orange liqueur"],
  [/\b(?:sweet|red|rosso) vermouth$/, "sweet vermouth"],
  [/\b(?:dry|white) vermouth$/, "dry vermouth"],
  [/\bvermouth$/, "vermouth"],
  [/\b(?:champagne|prosecco|cava|sparkling wine)$/, "sparkling wine"],
  [/\bbitter aperitivo$/, "bitter aperitivo"],
  [/\bsherry$/, "sherry"],
  [/\b(?:simple|sugar|cane|demerara) syrup$/, "simple syrup"],
  [/^(?:\w+ )?sugar(?: cube)?$/, "sugar"],
  [/\bagave(?: syrup| nectar)?$/, "agave"],
  [/\b(?:orgeat|almond syrup|orgeat syrup)$/, "orgeat"],
  [/^(?:soda water|club soda|sparkling (?:mineral )?water|seltzer(?: water)?)$/, "soda water"],
  [/\btonic(?: water)?$/, "tonic water"],
  [/^(?:lemon-lime soda|lime soda|sprite|7-?up)$/, "lemon-lime soda"],
  [/^(?:grapefruit soda|squirt)$/, "grapefruit soda"],
  [/^(?:spear)?mint(?: leaf| sprig)?$/, "mint"],
  [/\begg white$/, "egg white"],
  [/^egg$/, "egg"],
  [/^(?:(?:angostura|aromatic)(?: aromatic)? )?bitters$/, "aromatic bitters"],
  [/\b(?:hot sauce|tabasco(?: sauce)?)$/, "hot sauce"],
  [/\bworcestershire(?: sauce)?$/, "worcestershire sauce"],
  [/\bhorseradish$/, "horseradish"],
  [/\b(?:black|iced) tea(?: bag)?$/, "black tea"],
  [/^passion ?fruit(?: juice| pur[eé]e)?$/, "passion fruit juice"],
];
/** What else does for an ingredient: a lime gives lime juice, and sugar stirred into water is simple syrup. */
const ALSO: Record<string, string[]> = {
  bourbon: ["whiskey"],
  rye: ["whiskey"],
  "white rum": ["rum"],
  "dark rum": ["rum"],
  "sweet vermouth": ["vermouth"],
  "dry vermouth": ["vermouth"],
  "simple syrup": ["sugar"],
  "egg white": ["egg"],
  "lime juice": ["lime"],
  "lemon juice": ["lemon"],
  "orange juice": ["orange"],
  "grapefruit juice": ["grapefruit"],
};
const WITHOUT_ALCOHOL = /\b(?:non[- ]?alcoholic|alcohol[- ]free|zero[- ]proof)\b/;
const QUANTITY = /^[\d\s/½¼¾.]+(?:oz|ml|tsp|tbsp|cups?|dash(?:es)?)?\s+/;
const BEFORE_A_NAME = /^(?:vegan|gluten-free|fresh|freshly squeezed|chilled|bottled|organic|strong|cold|pinch of|plenty of)\s+/;

/** An ingredient's everyday name. An alcohol-free bottle keeps its own: "alcohol-free gin" never makes a gin drink. */
export function everyday_name(text: string): string {
  const lower = text.toLowerCase().normalize("NFC");
  const free = WITHOUT_ALCOHOL.test(lower);
  const written = lower
    .replace(WITHOUT_ALCOHOL, " ")
    .replace(/\balternative\b/, " ")
    .replace(QUANTITY, "")
    .trim();
  let name = ingredient_key(written) || written;
  while (BEFORE_A_NAME.test(name)) name = name.replace(BEFORE_A_NAME, "");
  // As written too: ingredient_key drops "hot", which is the point of hot sauce.
  const known = (NAMES.find(([ends]) => ends.test(name)) ?? NAMES.find(([ends]) => ends.test(written)))?.[1] ?? name;
  return free ? `alcohol-free ${known}` : known;
}

const NOT_NEEDED = /\b(?:peel|wedge|wheel|twist|garnish)s?\b(?! juice)|\bsalt\b|\bice\b|\bcocktail cherr/;
/** What a recipe needs: for each ingredient, the names that would do ("gin or vodka"). */
export function drink_needs(recipe: Recipe): string[][] {
  return recipe.ingredients.flatMap(({ item }) => {
    // "orange peel (optional)" says so in brackets; "Worcestershire sauce (such as Lea & Perrins, US)" has a comma there.
    const [named, ...extra] = item.replace(/\([^)]*\)/g, " ").split(",");
    if (always_on_hand(item) || NOT_NEEDED.test(named) || /\boptional\b/.test(item) || /\bfor the rim\b/.test(extra.join())) return [];
    return [named.split(/\bor\b/).map((choice) => everyday_name(choice.trim()))];
  });
}

/**
 * What each alcohol-free version that is written as a sentence needs ("Grapefruit soda with lime and a pinch of salt"),
 * by drink, with what its second step carries over from the original. Those recipes have no ingredient list.
 * tests/pantryDrinks.test.ts checks each name against the steps the recipe opens with.
 */
export const MOCKTAIL_NEEDS: Record<string, string[][]> = {
  margarita: [["lime juice"], ["orange juice"], ["agave"], ["lemon-lime soda", "grapefruit soda"]],
  negroni: [["alcohol-free bitter aperitivo"], ["alcohol-free sweet vermouth"]],
  "aperol-spritz": [["alcohol-free bitter aperitivo"], ["alcohol-free sparkling wine"], ["soda water"]],
  "french-75": [["lemon juice"], ["simple syrup"], ["sparkling grape juice", "alcohol-free sparkling wine"]],
  "whiskey-sour": [["lemon juice"], ["simple syrup"], ["egg white", "aquafaba"], ["black tea"]],
  "tom-collins": [["lemon juice"], ["simple syrup"], ["soda water"]],
  paloma: [["grapefruit soda"], ["lime juice"]],
  "mexican-firing-squad": [["lime juice"], ["grenadine"], ["lemon-lime soda"], ["soda water"]],
  gimlet: [["lime juice"], ["simple syrup"], ["cucumber"], ["tonic water"]],
  americano: [["alcohol-free bitter aperitivo"], ["soda water"]],
  hurricane: [["passion fruit juice"], ["orange juice"], ["lime juice"], ["simple syrup"], ["grenadine"], ["lemon-lime soda"]],
  "mint-julep": [["mint"], ["simple syrup"], ["black tea"]],
  caipiroska: [["lime"], ["sugar"], ["lemon-lime soda"]],
  "dark-n-stormy": [["ginger beer"], ["lime juice"]],
  mimosa: [["orange juice"], ["soda water", "alcohol-free sparkling wine"]],
  daiquiri: [["lime juice"], ["simple syrup"], ["lemon-lime soda"]],
  "salty-dog": [["grapefruit juice"], ["grapefruit soda"]],
  "tommy-s-margarita": [["lime juice"], ["agave"], ["lemon-lime soda"]],
};

/** Whether what is in the pantry, by the names the person wrote, can make this drink. */
export function can_make(needs: readonly string[][], pantry: readonly string[]): boolean {
  const have = new Set(pantry.map(everyday_name));
  return needs.length > 0 && needs.every((choices) => choices.some((name) => [name, ...(ALSO[name] ?? [])].some((n) => have.has(n))));
}
