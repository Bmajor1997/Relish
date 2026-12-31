// Versions a recipe already carries, so the "Make it…" options use them instead of asking the AI for a new one.
//
// Every bundled cocktail with a hand-written alcohol-free version keeps it in cocktail.non_alcoholic_version (the G
// line in data/recipes/src), and recipes made with AI carry the same field. Two kinds are written:
//   - a change to the regular drink ("Leave out the vodka", "replace gin with alcohol-free gin alternative"): every
//     alcoholic ingredient is swapped for what the change names or left out, and the steps follow;
//   - a drink of its own ("Shake lime juice, syrup and a few cucumber slices and top with tonic water."): shown as
//     written, without inventing amounts.
// A version is only built from the regular recipe when no alcohol is left in its ingredients or steps afterwards.
// Otherwise it is shown as written, so an unchanged alcoholic recipe is never labelled alcohol-free.
import { diet_words_suggest } from "./diets";
import type { Diet, Ingredient, Recipe } from "./types";

const CHANGE = /^(?:replace|use|swap|skip|omit|leave out|substitute|same)\b/i;

// Alcoholic drinks named in an ingredient or a step.
const ALCOHOL =
  /\b(?:vodka|gin|rum|tequila|mezcal|whiske?y|bourbon|rye|scotch|brandy|cognac|vermouth|liqueurs?|campari|aperol|prosecco|champagne|cava|wine|beers?|absinthe|amaro|sake|pisco|cacha[cç]a|spirits?|bitters|cointreau|triple sec|cura[cç]ao|kahl[uú]a|chartreuse|amaretto|irish cream|lillet|sherry|port|soju|hard (?:(?:apple|pear) )?cider|aperitivo|aperitif|schnapps|grappa|ouzo|limoncello|frangelico|baileys|pastis|sambuca|lager|ale|stout|pilsner|cerveza|liquor|alcohol|brandied|spiked|boozy|[a-z]+-soaked|rhum|aguardiente|allspice dram|applejack|aqua?vit|akvavit|b[ée]n[ée]dictine|calvados|armagnac|chambord|cr[eè]me de [a-zûèé]+|cynar|drambuie|dubonnet|falernum|fernet(?:-branca)?|galliano|grand marnier|guinness|single malt|j[äa]germeister|pimm'?s|southern comfort|st[- ]germain|midori|genever|jenever|kirsch(?:wasser)?|slivovitz|eau de vie|marsala|madeira|punt e mes|averna|montenegro|ramazzotti|strega|disaronno|licor 43|heering|sloe|mead|shochu|baijiu|sotol)\b(?!-)/gi;
// Words that look alcoholic here but aren't.
const NOT_ALCOHOL =
  /\b(?:alcohol-free|non-alcoholic|zero-proof)(?: (?!and\b|or\b|with\b|over\b|alcohol-free\b|non-alcoholic\b|zero-proof\b)[a-z'-]+){0,4}|\b(?:ginger|root|birch) beers?\b|\bginger ales?\b|\bwine glass(?:es)?\b|\b(?:wine|sherry|cider|rice) vinegar\b|\bfor no alcohol at all\b|\bwithout alcohol\b|\bfalernum syrup\b/gi;
const plain = (text: string) => text.replace(NOT_ALCOHOL, " ");
const alcohol_words = (text: string) => [...plain(text).matchAll(ALCOHOL)].map((m) => m[0].toLowerCase());
const has_alcohol = (text: string) => alcohol_words(text).length > 0;
/** A garnish without its alcohol: "brandied cherry" → "cherry". Nothing is left when the garnish was only alcohol. */
const garnish_without_alcohol = (garnish: string) =>
  has_alcohol(garnish)
    ? plain(garnish)
        .replace(ALCOHOL, "")
        .replace(/\s{2,}/g, " ")
        .replace(/^[\s,]+|[\s,]+$/g, "")
    : garnish;
const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// A step that reads badly once a word is taken out ("then add .", "in first, then .").
const BROKEN =
  /\b(?:with|in|add|the|and|then|of|into|first)\s*[.,;!]|\bwith (?:drop|add|stir|top|pour|shake|strain|fill)\b|\s[.,;]|\s{2,}|^[\s,.;]|,\s*\./i;

// The same allergen words the server adds to AI recipes (server/recipe_ai.js), for a drink written as a sentence.
// data/allergen-word-cases.json is checked against both lists, so they read every shared word the same way.
const ALLERGEN_WORDS: Record<string, RegExp> = {
  milk: /\b(?:milk|butter|buttermilk|cream|cheeses?|yogh?urt|ghee|half-and-half|whey|condensed milk|evaporated milk|irish cream)\b/,
  eggs: /\b(?:eggs?|egg (?:yolks?|whites?)|eggnog|meringue)\b/,
  "tree nuts": /\b(?:almonds?|cashews?|walnuts?|pecans?|pistachios?|hazelnuts?|macadamias?|orgeat|amaretto|frangelico|marzipan|praline)\b/,
  peanuts: /\b(?:peanuts?|peanut butter)\b/,
  wheat: /\b(?:wheat|barley|malt|beer|ale|lager|stout)\b/,
  soy: /\b(?:soy|soya|soybeans?|soymilk|tofu|miso|tamari|edamame|tempeh|shoyu)\b/,
  sesame: /\b(?:sesame|tahini)\b/,
};
const NOT_AN_ALLERGEN =
  /\b(?:coconut|oat|rice|almond|soy|cashew) (?:milk|cream)\b|\bcream of (?:coconut|tartar)\b|\b(?:peanut|almond|cashew|sunflower|cocoa) butter\b|\bginger (?:beer|ale)\b|\broot beer\b|\bgluten-free (?:beer|ale|lager)\b|\bbutter lettuce\b|\bcream sherry\b/g;
// A free-from word settles only the allergen it names: "wheat-free egg noodles" is still eggs. Spirits distilled from
// malted grain ("single malt") aren't wheat.
const NOT_THIS_ALLERGEN: Record<string, RegExp> = {
  eggs: /\begg-free\b/g,
  wheat: /\b(?:wheat|gluten)-free(?: (?!and\b|or\b|with\b)[a-z'-]+){1,3}|\bsingle malt\b|\bmalt whiske?y\b/g,
};

/** Allergens named in a written version, added to the regular recipe's so none are dropped. */
export function allergens_in(text: string, regular: string[]): string[] {
  const found = new Set(regular);
  const raw = text.toLowerCase();
  const without = raw.replace(NOT_AN_ALLERGEN, " ");
  for (const [allergen, words] of Object.entries(ALLERGEN_WORDS))
    if (
      words.test(
        (allergen === "tree nuts" || allergen === "peanuts" || allergen === "soy" ? raw : without).replace(
          NOT_THIS_ALLERGEN[allergen] ?? /$^/,
          " ",
        ),
      )
    )
      found.add(allergen);
  return [...found];
}

/** "1½ oz coconut water" → an ingredient with its amount; anything else is the item as written. */
function as_ingredient(text: string, fallback: Ingredient): Ingredient {
  const measured = /^([\d½¼¾⅓⅔/.\s]+)\s*(oz|ml|cups?|tbsp|tsp|dashes?)\s+(.+)$/i.exec(text.trim());
  return measured ? { amount: measured[1].trim(), unit: measured[2], item: measured[3] } : { ...fallback, item: text.trim() };
}

/** Takes an alcoholic word out of a step, with the words around it that only belong to it. */
function without_word(step: string, word: string): string {
  const w = escape(word);
  // These patterns use escaped alcohol terms from ALCOHOL or the fixed removal list.
  return (
    step
      // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
      .replace(new RegExp(`,? (?:then |and )?(?:add|stir in|pour in|top with|float) (?:the )?${w}\\b`, "gi"), "")
      // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
      .replace(new RegExp(`\\b(?:the )?${w}(?:,| and) `, "gi"), "")
      // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
      .replace(new RegExp(`(?:,| and) (?:the )?${w}\\b`, "gi"), "")
      // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
      .replace(new RegExp(`\\b(?:the )?${w}\\b(?!-)`, "gi"), "")
  );
}

/**
 * The regular recipe without alcohol, following a written change: "replace X with Y" swaps X, one alcohol-free
 * product named ("use an alcohol-free tequila alternative") replaces the one spirit, and everything else alcoholic is
 * left out. Null when that can't be done cleanly (then the version is shown as written).
 */
function changed_recipe(written: string, recipe: Recipe): Pick<Recipe, "ingredients" | "steps"> | null {
  const lower = written.toLowerCase();
  const replace = /\breplace (?:the )?([a-z' -]+?) with (.+?)\.?$/.exec(lower);
  const products = [
    ...lower.matchAll(
      /(?:\d[\d½¼¾/.\s]*\s*oz\s+)?(?:alcohol-free|non-alcoholic)\s[a-z -]*?(?:alternative|aperitivo|sparkling wine|wine|beer)s?\b/g,
    ),
  ].map((m) => m[0]);
  // "Replace the bourbon with cold black tea and use aquafaba instead of egg white" holds a second change after the
  // replacement; one swap can't follow it, so no half-applied ingredient list is built (it is shown as written when
  // that is alcohol-free itself, and otherwise the AI is asked).
  if (replace && /\b(?:and|then|but|plus)\s+(?:use|add|swap|replace|skip|omit|leave|top|substitute)\b|\binstead of\b|[;,]/.test(replace[2]))
    return null;
  const alcoholic = recipe.ingredients.filter((i) => has_alcohol(i.item));
  if (!alcoholic.length) return null;
  // A named product must take the place of the one spirit; several of either can't be matched up safely.
  if (!replace && products.length > 0 && (products.length > 1 || alcoholic.length > 1)) return null;
  const swaps = new Map<string, string>(); // alcoholic word in the steps → what takes its place
  const removed: string[] = [];
  const ingredients = recipe.ingredients.flatMap((i): Ingredient[] => {
    if (!has_alcohol(i.item)) return [i];
    const words = alcohol_words(i.item);
    const instead =
      replace && i.item.toLowerCase().includes(replace[1].trim())
        ? replace[2]
        : !replace && products.length === 1 && alcoholic.length === 1
          ? products[0]
          : null;
    if (instead) {
      const swapped = as_ingredient(instead, i);
      for (const w of words) swaps.set(w, swapped.item);
      return [swapped];
    }
    removed.push(...words);
    return [];
  });
  const steps = recipe.steps.flatMap((step) => {
    let next = step;
    for (const [w, instead] of swaps) next = next.replace(new RegExp(`\\b${escape(w)}\\b`, "gi"), instead);
    for (const w of [...removed, "spirit", "spirits", "liquor"]) next = without_word(next, w);
    next = next.replace(/^\s+/, "");
    next = next.charAt(0).toUpperCase() + next.slice(1);
    // A step that was only about the alcohol, or no longer reads properly, is dropped.
    return next.length < 4 || BROKEN.test(next) ? [] : [next];
  });
  const other = with_other_changes(written, ingredients, steps);
  if (!other.ingredients.length || [...other.ingredients.map((i) => i.item), ...other.steps].some(has_alcohol)) return null;
  return other;
}

// Words that describe an ingredient rather than name it, ignored when matching "extra lime" to "fresh lime juice".
// Words naming a kind of ingredient rather than the ingredient ("lime juice" isn't given by "1 oz lemon juice").
const GENERIC = new Set(["juice", "syrup", "water", "soda", "sugar", "simple", "garnish", "for", "and", "to"]);
// Fizzy toppers: a version that measures its own replaces the original's.
const TOPPER = /\b(?:ginger ale|ginger beer|soda|tonic|lemonade|sparkling|cola|seltzer)\b/i;
const TOPPER_WORDS = new Set(["ale", "soda", "tonic", "lemonade", "sparkling", "cola", "seltzer"]);
const DESCRIBING = new Set(["a", "an", "the", "some", "chilled", "fresh", "hot", "cold", "warm", "drop", "dash", "splash", "of", "few"]);
const naming_words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length > 2 && !DESCRIBING.has(w));
/** How many of the thing's naming words are whole words of the ingredient ("water" isn't in "watermelon"). */
const shared_words = (ingredient: Ingredient, thing: string) => {
  const words = new Set(ingredient.item.toLowerCase().split(/[^a-z]+/));
  return naming_words(thing).filter((w) => words.has(w)).length;
};
/** The non-alcoholic ingredient that best matches what a change names, or -1. */
const best_match = (list: Ingredient[], thing: string, skip: (i: Ingredient) => boolean = () => false) => {
  let best = -1;
  let score = 0;
  list.forEach((i, n) => {
    const s = has_alcohol(i.item) || skip(i) ? 0 : shared_words(i, thing);
    if (s > score) [best, score] = [n, s];
  });
  return best;
};

/**
 * The parts of a written change that aren't about alcohol, applied to the ingredients and steps too: "hot apple cider
 * instead of water" swaps the water, "add 1½ oz hibiscus tea" adds to the tea already there (or lists a new
 * ingredient), and "extra lime" marks the lime as extra. Anything else stays in the first step, which quotes it.
 */
function with_other_changes(written: string, ingredients: Ingredient[], steps: string[]) {
  let list = [...ingredients];
  let method = [...steps];
  const clauses = written
    .toLowerCase()
    .replace(/\.$/, "")
    .split(/[;,]| and (?=(?:add|use|top|skip|omit|leave)\b)/);
  for (const raw of clauses) {
    const clause = raw.trim();
    const instead = /^(?:use |with )?(.+?) instead of (?:the )?(.+)$/.exec(clause);
    if (instead) {
      const [, now, before] = instead;
      const at = best_match(list, before);
      if (at < 0) continue;
      const old = list[at].item;
      list = list.map((i, n) => (n === at ? { ...i, item: now.trim() } : i));
      // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
      const named = new RegExp(`\\b(?:${escape(old.toLowerCase())}|${escape(before.trim())})\\b`, "gi");
      method = method.map((step) => step.replace(named, now.trim()));
      continue;
    }
    const total = /^use ([\d½¼¾⅓⅔/.][\d½¼¾⅓⅔/. ]*\s*(?:oz|ml|cups?|tbsp|tsp)) total (.+)$/.exec(clause);
    if (total) {
      const [, amount, thing] = total;
      const at = best_match(list, thing);
      if (at >= 0) list = list.map((item, index) => (index === at ? as_ingredient(`${amount} ${item.item}`, item) : item));
      continue;
    }
    const added =
      /^(?:then )?add (?:a |an )?([\d½¼¾⅓⅔/.][\d½¼¾⅓⅔/.]*(?: [\d½¼¾⅓⅔/.]+)? ?(?:oz|ml|cups?|tbsp|tsp|dashes?)\s+)?(?:(?:more|extra) )?(.+)$/.exec(
        clause,
      );
    if (added && !has_alcohol(added[2])) {
      const [, amount, thing] = added;
      const at = best_match(list, thing);
      // An added amount is its own line, so it scales with the servings like the rest of the recipe.
      if (at >= 0 && amount) {
        const more = as_ingredient(`${amount}${list[at].item} (more)`, list[at]);
        list = [...list.slice(0, at + 1), more, ...list.slice(at + 1)];
      } else if (at >= 0) list = list.map((i, n) => (n === at ? { ...i, item: `${i.item} (a little extra)` } : i));
      else list.push(as_ingredient(`${amount ?? ""}${thing}`, { amount: "", unit: "", item: thing }));
      continue;
    }
    const extra = /\b(?:extra|more) (.+)$/.exec(clause);
    if (extra)
      for (const thing of extra[1].split(/ and | or /).slice(0, 2)) {
        const at = best_match(list, thing, (i) => i.item.includes("("));
        if (at >= 0) list = list.map((i, n) => (n === at ? { ...i, item: `${i.item} (extra)` } : i));
      }
  }
  return { ingredients: list, steps: method };
}

// Stand-ins a written version may use, and what each takes the place of ("aquafaba" instead of the egg white).
const SUBSTITUTES: [RegExp, RegExp][] = [
  [/\baquafaba\b/i, /\beggs?\b|\begg (?:whites?|yolks?)\b/i],
  [/\b(?:oat|almond|soy|coconut|rice|cashew|plant)[- ](?:milk|cream)\b/i, /\b(?:milk|cream|half-and-half)\b/i],
];
/** True when the written version uses a stand-in for this ingredient, so the original isn't carried over too. */
const replaced_by = (written: string, ingredient: Ingredient) =>
  SUBSTITUTES.some(([stand_in, original]) => stand_in.test(written) && original.test(ingredient.item) && !stand_in.test(ingredient.item));

// Parts of a written change that name what is taken out or replaced: "without the rum", "aquafaba instead of egg
// white". What they name isn't in the version, so it doesn't count when reading which allergens it contains.
// Each stops at a word that starts something added ("and", "then", "but", "with", "plus", "add", "using", "topped"), so
// "without the rum and add ice cream" and "without the rum but with egg white" still read what's added. Stopping early
// can only keep a warning, never drop one.
const TAKEN_OUT =
  /\b(?:without|skip|leave out|omit|no|instead of|in place of|rather than|replacing)\b(?:(?! (?:and|then|but|with|plus|add|adding|using|topped|top)\b)[^,.;])*/gi;

/**
 * A version's allergens, recalculated rather than inherited. The original's allergens stay unless one clearly came
 * only from an ingredient this version removed or replaced (the egg white an aquafaba version leaves out, the Irish
 * cream left out with the alcohol); one whose source can't be found in the original stays, since its source is
 * unknown. Anything the version's own ingredients or wording add is included.
 */
function version_allergens(original: Recipe, kept: string[], removed: string[], written: string): string[] {
  const added = allergens_in([written.replace(TAKEN_OUT, " "), ...kept].join(" ; "), []);
  const from = (items: string[]) => new Set(items.flatMap((item) => allergens_in(item, [])));
  const in_removed = from(removed);
  const in_kept = from(kept);
  // A kept ingredient or a written addition the short lists don't know ("mascarpone") still keeps the warning when
  // the diet lists name it, once what's left out and plant milks and the like ("oat milk") are set aside.
  const in_version = [written.replace(TAKEN_OUT, " "), ...kept].map((t) => t.toLowerCase().replace(NOT_AN_ALLERGEN, " "));
  const kept_may_hold = (a: string) => in_version.some((t) => diet_words_suggest(t.replace(NOT_THIS_ALLERGEN[a] ?? /$^/, " "), a));
  const stays = original.allergens.filter((a) => added.includes(a) || in_kept.has(a) || kept_may_hold(a) || !in_removed.has(a));
  return [...new Set([...stays, ...added])];
}

/**
 * A description of the alcohol-free drink itself, from what goes in it ("Fresh lime juice and ginger beer, served in
 * a copper mug."), never the regular drink's ("Vodka, lime and…").
 */
function alcohol_free_description(ingredients: Ingredient[], glass: string): string {
  const items = [
    ...new Set(
      ingredients
        .map((i) =>
          i.item
            .replace(/\s*\([^)]*\)/g, "")
            .trim()
            .toLowerCase(),
        )
        .filter(Boolean),
    ),
  ];
  const named = items.length > 3 ? [...items.slice(0, 3), "more"] : items;
  const list = named.length > 1 ? `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}` : (named[0] ?? "");
  const text = `${list}${glass.trim() ? `, served in a ${glass.trim()}` : ""}. No alcohol.`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// "2 oz apple juice", "4 oz chilled black tea over ice": an amount the written version gives, and what it's of.
const MEASURED_LINE = /([\d½¼¾⅓⅔][\d½¼¾⅓⅔/.]*(?: [\d½¼¾⅓⅔/.]+)? ?(?:oz|ml|cups?|tbsp|tsp))\s+([a-z' -]+)/gi;
const AFTER_ITEM = /\s+(?:and|or|over|with|into|then|to|for|in|on|until|plus|top|topped|shake|stir|strain|serve)\b.*$/i;

/**
 * What an alcohol-free version holds, for the build's nutrition (scripts/alcohol_free_versions.mjs). A built version
 * is its ingredient list. One written as a sentence is the amounts it gives plus what comes from the original; anything
 * it adds without an amount ("topped with club soda") can't be counted, so its numbers are minimums (`partial`).
 */
export function alcohol_free_measure(recipe: Recipe): { version: Recipe; ingredients: Ingredient[]; partial: boolean } | null {
  const version = curated_non_alcoholic(recipe);
  if (!version) return null;
  if (version.ingredients.length) return { version, ingredients: version.ingredients, partial: false };
  const written = recipe.cocktail?.non_alcoholic_version?.trim() ?? "";
  const measured = [...written.matchAll(MEASURED_LINE)]
    .map((m) => ({
      amount: m[1].replace(/\s*(oz|ml|cups?|tbsp|tsp)$/i, "").trim(),
      unit: /(oz|ml|cups?|tbsp|tsp)$/i.exec(m[1])![1],
      item: m[2].replace(AFTER_ITEM, "").trim(),
    }))
    .filter((i) => i.item && !has_alcohol(i.item));
  const carried = carried_ingredients(recipe, written);
  return { version, ingredients: [...carried, ...measured], partial: true };
}

/** True when the written version gives its own amount for this ingredient ("1 oz lemon juice"), or its own topper. */
function given_in(written: string, i: Ingredient): boolean {
  const measured = new Set(
    [...written.toLowerCase().matchAll(/[\d½¼¾⅓⅔][\d½¼¾⅓⅔/.]*(?: [\d½¼¾⅓⅔/.]+)? ?(?:oz|ml|cups?|tbsp|tsp)\s+([a-z' -]+)/g)].flatMap((m) =>
      m[1].split(/[^a-z]+/),
    ),
  );
  // A measured topper ("top with 4 oz ginger ale") takes the place of the original's (the lemonade).
  if ([...measured].some((w) => TOPPER_WORDS.has(w)) && TOPPER.test(i.item)) return true;
  const words = naming_words(i.item);
  const specific = words.filter((w) => !GENERIC.has(w));
  return (specific.length ? specific : words).some((w) => measured.has(w));
}

/** Ingredients from the original that the written method still calls for, including in its nutrition estimate. */
function carried_ingredients(recipe: Recipe, written: string): Ingredient[] {
  const omits_egg_white = /\b(?:without|skip|omit|leave out|no) (?:the )?egg whites?\b/i.test(written);
  return recipe.ingredients.filter(
    (i) =>
      !has_alcohol(i.item) && !replaced_by(written, i) && !given_in(written, i) && !(omits_egg_white && /\begg whites?\b/i.test(i.item)),
  );
}

/** The recipe's own alcohol-free version, or null when it has none written (the AI is asked instead). */
export function curated_non_alcoholic(recipe: Recipe): Recipe | null {
  const cocktail = recipe.cocktail;
  const written = cocktail?.non_alcoholic_version?.trim();
  if (!cocktail || !cocktail.alcoholic || !written) return null;
  const sentence = written.charAt(0).toUpperCase() + written.slice(1);
  const base = {
    ...recipe,
    title: `${recipe.title} (non-alcoholic)`,
    // The garnish goes without its alcohol too, whether the version is built or shown as written.
    cocktail: { ...cocktail, garnish: garnish_without_alcohol(cocktail.garnish), alcoholic: false, non_alcoholic_version: null },
    note: "Relish's own alcohol-free version of this drink. Check the labels of any alcohol-free spirits you use.",
    tips: [],
    make_ahead: "",
    variations: [],
  };
  const changed = CHANGE.test(written) ? changed_recipe(written, recipe) : null;
  const garnish = garnish_without_alcohol(cocktail.garnish);
  const original_items = [...recipe.ingredients.map((i) => i.item), ...(cocktail.garnish ? [cocktail.garnish] : [])];
  if (changed) {
    const kept_items = [...changed.ingredients.map((i) => i.item), ...(garnish ? [garnish] : [])];
    return {
      ...base,
      ...changed,
      allergens: version_allergens(
        recipe,
        kept_items,
        original_items.filter((i) => !kept_items.includes(i)),
        written,
      ),
      description: alcohol_free_description(changed.ingredients, cocktail.glass),
      steps: [`To make it without alcohol: ${sentence}`, ...changed.steps],
    };
  }
  // Shown as written, it must be alcohol-free itself: one that still says "a dash of bitters" is left to the AI. Alcohol
  // named only to be left out ("Blend without the rum and brandy") doesn't count.
  const left_out = written.replace(
    /\b(without|skip|leave out|omit)\b((?:(?! (?:and |then |but |plus )?(?:add|use|pour|top|mix|stir|shake|serve)\b)[^,.;])*)/gi,
    (_, verb: string, rest: string) => verb + plain(rest).replace(ALCOHOL, " "),
  );
  if (has_alcohol(left_out)) return null;
  // Shown as written: the method holds everything (see parse_recipe), and nothing alcoholic is listed. Written versions
  // lean on the original ("Blend without the rum", "Muddle the blackberries with the syrup"), so its other ingredients
  // and amounts come along in the method, and a saved copy still has them. The ingredient list stays empty, so no diet
  // is claimed from it (diets.ts).
  // An original ingredient comes along unless the written version gives its own amount for it ("1 oz lemon juice"), or
  // uses a stand-in for it (aquafaba for the egg white). So "1 oz coconut water" in place of the rum keeps the mango
  // and lime, "the sliced fruit" keeps the fruit, and a fully measured version (Gin Fizz) gets nothing that could
  // contradict it.
  const carried = carried_ingredients(recipe, written);
  const kept = carried.map((i) => [i.amount, i.unit, i.item].filter(Boolean).join(" "));
  const from_original = kept.length ? [`From the original, without the alcohol: ${kept.join("; ")}.`] : [];
  const kept_items = [...carried.map((i) => i.item), ...(garnish ? [garnish] : [])];
  const removed = original_items.filter((i) => !kept_items.includes(i));
  return {
    ...base,
    description: sentence,
    ingredients: [],
    steps: [sentence, ...from_original],
    allergens: version_allergens(recipe, kept_items, removed, written),
  };
}

/** A version the recipe already carries for this diet, so no AI request is needed. */
export function curated_version(recipe: Recipe, diet: Diet): Recipe | null {
  return diet === "non-alcoholic" ? curated_non_alcoholic(recipe) : null;
}
