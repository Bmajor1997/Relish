// What cooking mode reads out of a step's own words: the times it names, for its timer buttons, and the ingredients it
// uses, with their amounts. Worked out on the phone, for every recipe (no AI). When the words don't settle which
// ingredient is meant, none is shown: the full list is one tap away.
import { singular } from "../planner/ingredientNames";
import { parse_quantity } from "../recipes/scale";
import type { Ingredient } from "../recipes/types";

/** A piece of a step: plain words, or a time or temperature in it, which is shown in bold. */
export type StepPart = { text: string; strong: boolean };

// "1/2", "1 1/2", "1-1/2", "1 and 1/2", "1.5", "1½", "½". A longer way to write an amount is tried before a shorter one.
const FRACTION = "(?:\\d+[/⁄]\\d+|[½¼¾⅓⅔])";
const AMOUNT = `(?:\\d+(?:\\s+and\\s+|[\\s-]+)?${FRACTION}|${FRACTION}|\\d+(?:\\.\\d+)?)`;
const UNIT = "(?:hours?|hrs?|minutes?|mins?|seconds?|secs?)";
// "30 to 40 minutes", "1 hour 10 minutes", "1 1/2 to 2 hours", "30-minute". Built only from the constants here.
const AND_MINUTES = "\\s+(?:and\\s+)?\\d+\\s*(?:minutes?|mins?)\\b";
// A time never starts inside a number, so the "2 hour" of an amount this can't read isn't offered as 2 hours.
// nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
const TIME = new RegExp(
  `(?<![\\w/⁄.,:½¼¾⅓⅔])(${AMOUNT})(?:\\s*(?:to|-|–)\\s*${AMOUNT})?[\\s-]*(${UNIT})\\b(${AND_MINUTES})?(?:\\s+to\\s+${AMOUNT}\\s*${UNIT}\\b(?:${AND_MINUTES})?)?`,
  "gi",
);
/** Times that aren't something to count down: "every 15 minutes", "keeps up to 2 hours", "2 minutes less than". */
const NOT_A_TIMER = /\b(?:every|within|last|final|up to|keeps? (?:for )?|than)\s*$/i;
const NOT_A_LENGTH = /^\s*(?:less|ahead)\b/i;
export const MAX_TIMER_MINUTES = 240;

// "165°F", "375 F (190 C)", "350 to 375°F".
const TEMPERATURE = /\b\d{2,3}(?:\s*(?:to|-|–)\s*\d{2,3})?\s*(?:°\s*[FC]?|[FC])(?![\w°])/g;
/** The step's words, with its times and temperatures apart so they can stand out. */
export function step_parts(step: string): StepPart[] {
  const found = [...step.matchAll(TIME), ...step.matchAll(TEMPERATURE)].sort((a, b) => a.index - b.index);
  const parts: StepPart[] = [];
  let at = 0;
  for (const { 0: text, index } of found) {
    if (index < at) continue;
    if (index > at) parts.push({ text: step.slice(at, index), strong: false });
    parts.push({ text, strong: true });
    at = index + text.length;
  }
  if (at < step.length) parts.push({ text: step.slice(at), strong: false });
  return parts;
}

/** What one screen of cooking mode shows: a step, or a part of a long one. Counted from 0. */
export type CookScreenText = { step: number; part: number; parts: number; text: string };
/** Short sentences stay together up to this many words, so "Remove. Rest 5 minutes." isn't two screens. */
const SCREEN_WORDS = 24;
// A sentence that only makes sense right after the one before it: "This keeps it crisp.", "Don't overmix."
const FOLLOWS = /^(?:this|that|it|they|these|those|don.t|do not|otherwise|be careful|you)\b/i;
/** The screens of a recipe: one action at a time, cut only between sentences, so no word is changed or lost. */
export function cook_screens(steps: readonly string[]): CookScreenText[] {
  return steps.flatMap((step, index) => {
    const sentences = step.trim().split(/(?<=[.!?][)"”]?)\s+(?=["“(]?\p{Lu})/u);
    const texts: string[] = [];
    for (const sentence of sentences) {
      const before = texts[texts.length - 1];
      const words = `${before ?? ""} ${sentence}`.trim().split(/\s+/).length;
      if (before !== undefined && (words <= SCREEN_WORDS || FOLLOWS.test(sentence))) texts[texts.length - 1] = `${before} ${sentence}`;
      else texts.push(sentence);
    }
    return texts.map((text, part) => ({ step: index, part, parts: texts.length, text }));
  });
}

// What a time can be for. Some of these words are also things ("brown rice", "over high heat", "the rest of the oil"),
// so those count only where an instruction starts.
const ANYWHERE =
  "simmer|bake|roast|cook|boil|fry|stir-fry|deep-fry|shallow-fry|saute|sauté|sear|marinate|braise|poach|grill|broil|knead|blanch|refrigerate|whisk|steep";
const AT_START = `${ANYWHERE}|rest|stand|sit|cool|chill|freeze|soak|steam|toast|brown|heat|warm|reduce|stir|shake|beat|mix|blend|proof|rise|smoke|press|drain|microwave|soften|char|melt|pulse|muddle|infuse`;
// Both are built only from the constants above.
// nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
const ACTION = new RegExp(`(?:(?:^|[.,;:(]|\\b(?:and|then|or|to|it|them|let)\\b)\\s*(${AT_START})|(?<!-)\\b(${ANYWHERE}))\\b(?!-)`, "gi");
/** What a time is for, from the words before it: "Simmer" for "Simmer 1 hour". Null when they don't say. */
function action_before(step: string, from: number, to: number): string | null {
  for (const text of [step.slice(from, to), step.slice(0, to)]) {
    const sentence = text.slice(Math.max(text.lastIndexOf(". "), text.lastIndexOf("! ")) + 1).trim();
    const last = [...sentence.matchAll(ACTION)].at(-1);
    const word = (last?.[1] ?? last?.[2])?.toLowerCase();
    if (word) return word[0].toUpperCase() + word.slice(1);
  }
  return null;
}

/** A timer a step offers: its minutes, and what it is for when the step says. */
export type StepTimer = { minutes: number; name: string | null };
/** The timer buttons of a step: the shorter end of "30 to 40 minutes", so the cook checks in time. */
export function step_timers(step: string): StepTimer[] {
  const out: StepTimer[] = [];
  let from = 0;
  for (const found of step.matchAll(TIME)) {
    const [, amount, unit, more] = found;
    const start = from;
    from = found.index + found[0].length;
    if (/^s/i.test(unit) || NOT_A_TIMER.test(step.slice(0, found.index)) || NOT_A_LENGTH.test(step.slice(from))) continue;
    const value = parse_quantity(amount.replace("⁄", "/").replace(/\s+and\s+|[\s-]+/g, " "));
    if (value === null) continue;
    const minutes = /^h/i.test(unit) ? value * 60 + Number(/\d+/.exec(more ?? "")?.[0] ?? 0) : value;
    if (minutes >= 1 && minutes <= MAX_TIMER_MINUTES && !out.some((timer) => timer.minutes === minutes))
      out.push({ minutes, name: action_before(step, start, found.index) });
  }
  return out.slice(0, 3);
}
/** The minutes alone. */
export const step_minutes = (step: string): number[] => step_timers(step).map(({ minutes }) => minutes);

/** "30 min", "1 hr", "1 hr 10 min", "6 1/2 min". */
export function timer_name(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes - hours * 60;
  const whole = Math.floor(rest);
  const rest_text = rest - whole === 0.5 ? `${whole ? `${whole} ` : ""}1/2` : String(Math.round(rest));
  return [hours ? `${hours} hr` : "", rest ? `${rest_text} min` : ""].filter(Boolean).join(" ");
}
/** "12:48", or "1:05:00" from an hour up. */
export function clock_text(seconds: number): string {
  const two = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`;
}

const words_of = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .split(/[^a-z]+/)
    .filter((word) => word.length > 2)
    .map(singular);
// Words that only tell two ingredients apart ("green onions" from "onion"). Alone they don't name one: "until golden
// brown" isn't brown sugar, and "a large pot" isn't the large eggs.
const DESCRIBES = new Set(
  (
    "fresh dried dry ground whole large small medium red green yellow white black brown golden dark light hot cold warm sweet sour " +
    "salted unsalted boneless skinless extra virgin thin thick baby ripe raw cooked uncooked frozen canned low sodium fat free " +
    "gluten plain all purpose good quality pure heavy strong soft firm long short such and for the with more plus other optional " +
    "fine finely coarse coarsely freshly thinly roughly chopped sliced minced diced grated shredded crushed peeled halved clove " +
    "leaf leave stalk head sprig stick piece cube can package vegan powder powdered cut into skin bone"
  ).split(" "),
);

/** `said`: its name as written. `name`: the same for two entries of one thing. `note`: the words that tell those apart ("for dusting", "chopped"). */
type Named = {
  all: string[];
  said: string[];
  main: string[];
  garnish: boolean;
  name: string;
  note: string[];
  amount: string;
  purpose: boolean;
};
/** An ingredient's words, and the last one of each choice, which names it: oil in "vegetable oil or butter". */
function named({ item, amount, unit }: Ingredient): Named {
  const pieces = item.replace(/\([^)]*\)/g, " ").split(",");
  // "boneless, skinless chicken thighs" is named after the commas.
  const name = pieces.find((piece) => words_of(piece).some((word) => !DESCRIBES.has(word))) ?? item;
  const lists = name
    .split(/\bor\b/)
    .map(words_of)
    .filter((list) => list.length);
  const last = (list: string[]) => list.findLast((word) => !DESCRIBES.has(word)) ?? list[list.length - 1];
  const all = [...new Set(lists.flat())];
  const note = [...new Set(stems_of(item))].filter((stem) => !stems_of(name).includes(stem) && !NOTE_FILLER.has(stem));
  return {
    all,
    said: words_of(name),
    main: [...new Set(lists.map(last))],
    garnish: /\bgarnish\b/i.test(item),
    name: [...all].sort().join(" "),
    note,
    amount: plain_amount(`${amount} ${unit}`),
    purpose: /\b(?:for|to) (?!taste\b)/i.test(item.slice(item.indexOf(name) + name.length)),
  };
}

// "dusting" and "dust", "marinade" and "marinate", "chopped" and "chop": enough of a word to tell two uses apart.
const stems_of = (text: string) =>
  words_of(text).map((word) => word.replace(/(?:ing|ade|ate|ed|e)$/, "").replace(/([b-df-hj-np-tv-z])\1$/, "$1"));
const NOTE_FILLER = new Set(stems_of("for the and with more plus divided optional such about each into needed serving taste extra other"));
/** "1/2 cup" as written in a step or in the list: "½ cups" and "1/2 cup" are the same. */
const plain_amount = (text: string) =>
  text
    .toLowerCase()
    .replace(/(\d)?\s*([½¼¾⅓⅔])/g, (_, whole: string | undefined, part: string) => `${whole ? `${whole} ` : ""}${PLAIN_FRACTION[part]}`)
    .replace(/⁄/g, "/")
    .replace(/\btablespoons?\b/g, "tbsp")
    .replace(/\bteaspoons?\b/g, "tsp")
    .replace(/\b(cup|ounce|pound|clove|slice)s\b/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
const PLAIN_FRACTION: Record<string, string> = { "½": "1/2", "¼": "1/4", "¾": "3/4", "⅓": "1/3", "⅔": "2/3" };

/** Whether a step names the whole amount of an ingredient: "1/2 cup powdered sugar". */
function says_amount(step: string, { amount, main }: Named): boolean {
  if (!/\d/.test(amount)) return false;
  const text = plain_amount(step);
  // The amount itself, not the end of a longer one ("1/2 cup" in "1 1/2 cups").
  for (let at = text.indexOf(amount); at >= 0; at = text.indexOf(amount, at + 1)) {
    const after = text.slice(at + amount.length);
    if (/(?:[\d/.]|\d )$/.test(text.slice(0, at)) || /^[\w/]/.test(after)) continue;
    if (words_of(after.split(/[,;:()]|\band\b/)[0]).some((word) => main.includes(word))) return true;
  }
  return false;
}
/** Words that point back at what is already in the pan: "until the water is absorbed", "the seasoned flour". */
const POINTS_BACK = /\b(?:seasoned|melted|cooked|excess|any|a little|a splash of|more)(?: \w+)? $|\bthe $/;
/**
 * Which of several entries of one thing a step means: "powdered sugar" and "powdered sugar, for dusting". Told by the
 * amount the step names, then by the use it names, then by what no earlier step has used. When those don't settle it,
 * all of them: each keeps its own amount and use in the list, so the cook can tell, and none goes missing.
 */
function same_thing(step: string, entries: number[], names: readonly Named[], used: ReadonlySet<number>): number[] {
  const by_amount = entries.filter((i) => says_amount(step, names[i]));
  if (by_amount.length === 1) return by_amount;
  const stems = new Set(stems_of(step));
  const noted = (i: number) => names[i].note.filter((stem) => stems.has(stem)).length;
  const most = Math.max(...entries.map(noted));
  const by_use = most ? entries.filter((i) => noted(i) === most) : entries;
  if (by_use.length === 1) return by_use;
  const open = by_use.filter((i) => !used.has(i));
  const pool = open.length ? open : by_use;
  // "For the eggs" is another use than this step's, which would have named the eggs.
  const plain = pool.filter((i) => !names[i].purpose);
  if (plain.length === 1) return plain;
  const measured = plain.filter((i) => /\d/.test(names[i].amount));
  if (measured.length === 1) return measured;
  if (!plain.length && open.length < by_use.length) {
    // Only other uses are left. "Until the water is absorbed" is the water from before.
    const lower = step.toLowerCase();
    const mentions = [...lower.matchAll(/[a-z]+/g)].filter((found) => names[by_use[0]].main.includes(singular(found[0])));
    if (mentions.every((found) => POINTS_BACK.test(lower.slice(0, found.index)))) return [];
  }
  // "Butter a square pan" doesn't say which butter, and takes none of either.
  if (pool.length > 1 && /\bbutter (?:an?|the) /i.test(step)) return [];
  return pool;
}

// Made from or for the thing their first word names: "beef broth" isn't the beef, and "the lasagna" isn't its noodles.
const MADE_OF = new Set("broth stock bouillon noodle dough sauce powder seasoning crust shell bun paste liqueur".split(" "));
/** Words of the dish's own name, and the broths, doughs and such that some step calls by their own name. */
type Dish = { title: ReadonlySet<string>; called: ReadonlySet<number>; kept: ReadonlySet<number> };
function dish_of(title: string, steps: readonly string[], names: readonly Named[]): Dish {
  const said = new Set(steps.flatMap(words_of));
  const words = new Set(words_of(title));
  return {
    title: words,
    // A garnish some step names itself ("float three coffee beans on top") isn't what "very hot coffee" means.
    kept: new Set(names.flatMap(({ main, garnish }, i) => (garnish && main.some((word) => said.has(word)) ? [i] : []))),
    // "Soba Noodles" is named after its noodles, so there "the soba" does mean them.
    called: new Set(
      names.flatMap(({ main }, i) => (main.every((word) => MADE_OF.has(word) && said.has(word) && !words.has(word)) ? [i] : [])),
    ),
  };
}

// "Whip the cream without sugar", "don't add salt": named, but not used.
const NOT_USED =
  /\b(?:without|instead of|rather than|leave out|omit|skip|avoid|discard(?:ing)?|(?:do not|don['’]t|never) (?:add|use|put|rinse off|wash off))\b[^,.;:()]*?(?=\s(?:and|then|until|to|so|for|while|before|or it)\b|[,.;:()]|$)/gi;
// "Shake everything except the cola with ice": both things in "except the chicken and chocolate" stay out.
const EXCEPT = /\bexcept\b[^,.;:()]*?(?=\s(?:with|for|until|then|in|into)\b|[,.;:()]|$)/gi;
/** A step without the ingredients it says to do without. */
const used_words = (step: string) => step.replace(EXCEPT, " ").replace(NOT_USED, " ");

const BREAK = "|";
/**
 * The ingredients one step names, by their place in the list; `used` ones were added in an earlier step. `taken` are the
 * ones that tell two entries of one thing apart.
 */
function in_step(step: string, names: readonly Named[], used: ReadonlySet<number>, dish: Dish, taken = used): number[] {
  // Commas and little words keep two things apart: "the eggs, yolk and cream" has whole eggs, not an egg yolk.
  const order = used_words(step)
    .split(/[,;:.()]|\b(?:or|in|into|to|on|at|by)\b/i)
    .flatMap((piece) => [...words_of(piece), BREAK]);
  const said = new Set(order.filter((word) => word !== BREAK));
  const found = new Set<number>();
  const left: number[][] = [];
  for (const word of said) {
    if (DESCRIBES.has(word)) continue;
    const holding = names.flatMap((name, i) => (name.all.includes(word) ? [i] : []));
    // "tomato paste" is the paste: there, "tomato" doesn't also name the crushed tomatoes.
    const alone = (i: number) =>
      order.some((w, at) => {
        const next = order[at + 1];
        return w === word && !(next && !names[i].all.includes(next) && holding.some((other) => names[other].all.includes(next)));
      });
    const mains = holding.filter((i) => names[i].main.includes(word) && alone(i));
    // "Light soy sauce, dark soy sauce", "the sugar, water and rose water": each is named in full, so each is used.
    const called = new Set(
      order.flatMap((w, at) => {
        if (w !== word) return [];
        const written = mains.filter((i) => names[i].said.every((part, n, all) => order[at - all.length + 1 + n] === part));
        const longest = Math.max(0, ...written.map((i) => names[i].said.length));
        return written.filter((i) => names[i].said.length === longest).map((i) => names[i].name);
      }),
    );
    if (called.size > 1)
      for (const name of called) {
        const same = mains.filter((i) => names[i].name === name);
        for (const i of same.length > 1 ? same_thing(step, same, names, taken) : same) found.add(i);
      }
    else if (mains.length === 1) found.add(mains[0]);
    else if (mains.length > 1) {
      // Several onions or oils: the one named most fully ("green onions"). "The sugars" are all of them. Otherwise the
      // step doesn't say which, and nothing is shown.
      const overlap = (i: number) => names[i].all.filter((w) => said.has(w)).length;
      const full = mains.filter((i) => overlap(i) === names[i].all.length);
      const pool = full.length ? full : mains;
      const most = Math.max(...pool.map(overlap));
      const best = pool.filter((i) => overlap(i) === most);
      if (best.length === 1 && (full.length || most > 1)) found.add(best[0]);
      else if (new Set(best.map((i) => names[i].name)).size === 1) for (const i of same_thing(step, best, names, taken)) found.add(i);
      else if (!full.length && step.toLowerCase().includes(`${word}s`)) for (const i of mains) found.add(i);
    } else {
      // "Keeps the lasagna from being watery" is the dish, and "sear the beef" is the beef when there is beef broth too.
      const open = holding.filter(alone);
      const itself = open.filter((i) => !dish.called.has(i));
      const meant = itself.length || dish.title.has(word) ? itself : open;
      if (meant.length) left.push(meant);
    }
  }
  // "the chicken" is the chicken thighs, once "stock" has claimed the chicken stock.
  for (const holding of left) {
    // Not the other soy sauce, once "soy sauce" has been told apart from it.
    const claimed = new Set([...found].map((i) => names[i].name));
    const unclaimed = holding.filter((i) => !claimed.has(names[i].name) && !used.has(i) && (said.has("garnish") || !dish.kept.has(i)));
    // "Shake the gin and lemon" means the juice, not the twist kept for garnish.
    const poured = unclaimed.filter((i) => !names[i].garnish && !dish.called.has(i));
    const open = poured.length && !said.has("garnish") ? poured : unclaimed;
    if (open.length === 1) found.add(open[0]);
  }
  return [...found].sort((a, b) => a - b);
}

// Words, or a number that isn't a time, just before an ingredient's name: "the remaining 1/4 cup flour", "half the oil".
const PORTION = /^(?:half|third|quarter|remaining|remainder|rest|reserved?|some|little|few|more|extra|\d[\d/⁄.]*|[½¼¾⅓⅔])$/;
const DIVIDED = /\bdivided\b|\bplus more\b/i;
/** What is left over: with a second entry of the same thing, that is the second one, whole. */
const LEFT_OVER = /^(?:remaining|remainder|rest)$/;
/** Whether a step takes only a part of an ingredient. */
function takes_part(step: string, ingredient: Named, names: readonly Named[]): boolean {
  const { main, name } = ingredient;
  if (says_amount(step, ingredient)) return false;
  const twice = names.filter((other) => other.name === name).length > 1;
  return used_words(step)
    .toLowerCase()
    .replace(TIME, ",")
    .split(/[,;:()]|\.\s/)
    .some((phrase) => {
      const words = phrase.match(/\p{L}+|\d[\d/⁄.]*|[½¼¾⅓⅔]/gu) ?? [];
      return words.some(
        (word, at) =>
          main.includes(singular(word)) &&
          words.slice(Math.max(0, at - 4), at).some((w) => PORTION.test(w) && !(twice && LEFT_OVER.test(w))),
      );
    });
}

/**
 * For each step, the ingredients it uses (their places in the recipe's list). Each is shown in the step that first uses
 * it, and again only when the recipe divides it ("butter, divided", "the remaining oil") or a step names its amount, so "shred the chicken" doesn't
 * ask for more.
 */
export function step_ingredients(steps: readonly string[], ingredients: readonly Ingredient[], title: string): number[][] {
  const names = ingredients.map(named);
  const dish = dish_of(title, steps, names);
  const used = new Set<number>();
  return steps.map((step) => {
    const here = in_step(step, names, used, dish).filter(
      (i) => !used.has(i) || DIVIDED.test(ingredients[i].item) || takes_part(step, names[i], names) || says_amount(step, names[i]),
    );
    for (const i of here) used.add(i);
    return here;
  });
}

/**
 * The ingredients whose listed amount may be more than one step needs: "divided" ones, those a step takes a part of, and
 * spoons or cups of something several steps name. Their amount is shown as the whole recipe's, never as the step's.
 */
export function shared_ingredients(steps: readonly string[], ingredients: readonly Ingredient[], title: string): Set<number> {
  const names = ingredients.map(named);
  const dish = dish_of(title, steps, names);
  const taken = new Set<number>();
  const everywhere = steps.map((step) => {
    const here = in_step(step, names, new Set(), dish, taken);
    for (const i of here) taken.add(i);
    return here;
  });
  return new Set(
    ingredients.flatMap(({ item, unit }, i) => {
      const at = steps.filter((_, n) => everywhere[n].includes(i));
      const poured = /^(?:tsp|tbsp|teaspoons?|tablespoons?|cups?|ml|l|(?:fl )?oz)$/i.test(unit.trim());
      return DIVIDED.test(item) || (poured && at.length > 1) || at.some((step) => takes_part(step, names[i], names)) ? [i] : [];
    }),
  );
}
