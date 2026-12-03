// The base spirits of a drink, from its ingredient list (never its name). One list for Explore's spirit filters and
// Related's rule that cocktails only match others on the same spirit, so the two always agree.
//
// Each spirit keeps its own name (cachaça, rhum agricole, mezcal) and belongs to a filter group (Rum, Tequila,
// Mezcal...) and a family for Related (tequila and mezcal are both agave). Liqueurs, syrups, extracts, bitters and
// alcohol-free stand-ins are not a base spirit, and "rye bread" isn't rye.

export const SPIRITS = ["Gin", "Rum", "Vodka", "Tequila", "Mezcal", "Whiskey", "Brandy", "Other"] as const;
export type Spirit = (typeof SPIRITS)[number];

/** Related's spirit family for each filter group: two cocktails in different families are never "related". */
export const FILTER_FAMILY: Record<Exclude<Spirit, "Other">, string> = {
  Gin: "gin",
  Rum: "rum",
  Vodka: "vodka",
  Tequila: "agave",
  Mezcal: "agave",
  Whiskey: "whiskey",
  Brandy: "brandy",
};

// Most specific first: "rhum agricole" before "rum", "apple brandy" before "brandy".
const BASE: [RegExp, string, Exclude<Spirit, "Other">][] = [
  [/\bcacha[cç]a\b/, "cachaça", "Rum"],
  [/\brhum agricole\b/, "rhum agricole", "Rum"],
  [/\brhum\b/, "rhum", "Rum"],
  [/\brum\b/, "rum", "Rum"],
  [/\bgenever\b/, "genever", "Gin"],
  [/\bgin\b/, "gin", "Gin"],
  [/\bvodka\b/, "vodka", "Vodka"],
  [/\bmezcal\b/, "mezcal", "Mezcal"],
  [/\btequila\b/, "tequila", "Tequila"],
  [/\bbourbon\b/, "bourbon", "Whiskey"],
  [/\bscotch\b/, "Scotch", "Whiskey"],
  [/\bwhiske?y\b/, "whiskey", "Whiskey"],
  [/\brye\b(?! bread| flour)/, "rye", "Whiskey"],
  [/\bcognac\b/, "cognac", "Brandy"],
  [/\barmagnac\b/, "armagnac", "Brandy"],
  [/\bcalvados\b/, "calvados", "Brandy"],
  [/\bpisco\b/, "pisco", "Brandy"],
  [/\bapplejack\b/, "applejack", "Brandy"],
  [/\bbrandy\b/, "brandy", "Brandy"],
];
// A line with one of these isn't a base spirit: a flavouring, a liqueur or a stand-in without alcohol.
const NOT_BASE =
  /\b(?:non[- ]?alcoholic|alcohol[- ]free|zero[- ]proof|extract|syrup|bitters|liqueur|cream liqueur|flavou?r(?:ed|ing)?|bread|flour)\b/;

const plain = (text: string) => text.toLowerCase().normalize("NFC");

/** The base spirits in ingredient lines, in the order found: [{ name: "cachaça", spirit: "Rum" }]. */
export function base_spirits(items: readonly string[]): { name: string; spirit: Exclude<Spirit, "Other"> }[] {
  const found: { name: string; spirit: Exclude<Spirit, "Other"> }[] = [];
  for (const item of items) {
    const text = plain(item);
    if (NOT_BASE.test(text)) continue;
    // Every spirit on the line ("mezcal or tequila"), but rhum agricole once, not also as rhum.
    for (const [word, name, spirit] of BASE)
      if (word.test(text) && !(name === "rhum" && /rhum agricole/.test(text)) && !found.some((f) => f.name === name))
        found.push({ name, spirit });
  }
  return found;
}

/** The filter groups of a drink's base spirits, or ["Other"] when it has none (spritzes, wine and liqueur drinks). */
export function filter_spirits(items: readonly string[]): Spirit[] {
  const groups = SPIRITS.filter((s) => base_spirits(items).some((b) => b.spirit === s));
  return groups.length ? groups : ["Other"];
}

/** Related's spirit families of a drink's base spirits ("agave" for tequila and mezcal). */
export function spirit_families(items: readonly string[]): Set<string> {
  return new Set(base_spirits(items).map((b) => FILTER_FAMILY[b.spirit]));
}
