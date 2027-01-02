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

type Named = { all: string[]; main: string[]; garnish: boolean };
/** An ingredient's words, and the last one of each choice, which names it: oil in "vegetable oil or butter". */
function named(item: string): Named {
  const pieces = item.replace(/\([^)]*\)/g, " ").split(",");
  // "boneless, skinless chicken thighs" is named after the commas.
  const name = pieces.find((piece) => words_of(piece).some((word) => !DESCRIBES.has(word))) ?? item;
  const lists = name
    .split(/\bor\b/)
    .map(words_of)
    .filter((list) => list.length);
  const last = (list: string[]) => list.findLast((word) => !DESCRIBES.has(word)) ?? list[list.length - 1];
  return { all: [...new Set(lists.flat())], main: [...new Set(lists.map(last))], garnish: /\bgarnish\b/i.test(item) };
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
  /\b(?:without|instead of|rather than|leave out|omit|skip|avoid|(?:do not|don['’]t|never) (?:add|use|put|rinse off|wash off))\b[^,.;:()]*?(?=\s(?:and|then|until|to|so|for|while|before|or it)\b|[,.;:()]|$)/gi;
// "Shake everything except the cola with ice": both things in "except the chicken and chocolate" stay out.
const EXCEPT = /\bexcept\b[^,.;:()]*?(?=\s(?:with|for|until|then|in|into)\b|[,.;:()]|$)/gi;
/** A step without the ingredients it says to do without. */
const used_words = (step: string) => step.replace(EXCEPT, " ").replace(NOT_USED, " ");

const BREAK = "|";
/** The ingredients one step names, by their place in the list; `used` ones were added in an earlier step. */
function in_step(step: string, names: readonly Named[], used: ReadonlySet<number>, dish: Dish): number[] {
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
    if (mains.length === 1) found.add(mains[0]);
    else if (mains.length > 1) {
      // Several onions or oils: the one named most fully ("green onions"). "The sugars" are all of them. Otherwise the
      // step doesn't say which, and nothing is shown.
      const overlap = (i: number) => names[i].all.filter((w) => said.has(w)).length;
      const full = mains.filter((i) => overlap(i) === names[i].all.length);
      const pool = full.length ? full : mains;
      const most = Math.max(...pool.map(overlap));
      const best = pool.filter((i) => overlap(i) === most);
      if (best.length === 1 && (full.length || most > 1)) found.add(best[0]);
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
    const unclaimed = holding.filter((i) => !found.has(i) && !used.has(i) && (said.has("garnish") || !dish.kept.has(i)));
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
/** Whether a step takes only a part of an ingredient. */
function takes_part(step: string, { main }: Named): boolean {
  return used_words(step)
    .toLowerCase()
    .replace(TIME, ",")
    .split(/[,;:()]|\.\s/)
    .some((phrase) => {
      const words = phrase.match(/\p{L}+|\d[\d/⁄.]*|[½¼¾⅓⅔]/gu) ?? [];
      return words.some((word, at) => main.includes(singular(word)) && words.slice(Math.max(0, at - 4), at).some((w) => PORTION.test(w)));
    });
}

/**
 * For each step, the ingredients it uses (their places in the recipe's list). Each is shown in the step that first uses
 * it, and again only when the recipe divides it ("butter, divided", "the remaining oil"), so "shred the chicken" doesn't
 * ask for more.
 */
export function step_ingredients(steps: readonly string[], ingredients: readonly Ingredient[], title: string): number[][] {
  const names = ingredients.map(({ item }) => named(item));
  const dish = dish_of(title, steps, names);
  const used = new Set<number>();
  return steps.map((step) => {
    const here = in_step(step, names, used, dish).filter(
      (i) => !used.has(i) || DIVIDED.test(ingredients[i].item) || takes_part(step, names[i]),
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
  const names = ingredients.map(({ item }) => named(item));
  const dish = dish_of(title, steps, names);
  const everywhere = steps.map((step) => in_step(step, names, new Set(), dish));
  return new Set(
    ingredients.flatMap(({ item, unit }, i) => {
      const at = steps.filter((_, n) => everywhere[n].includes(i));
      const poured = /^(?:tsp|tbsp|teaspoons?|tablespoons?|cups?|ml|l|(?:fl )?oz)$/i.test(unit.trim());
      return DIVIDED.test(item) || (poured && at.length > 1) || at.some((step) => takes_part(step, names[i])) ? [i] : [];
    }),
  );
}
