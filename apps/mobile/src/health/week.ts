// The planner's gentle help: a one-line summary of the dinners planned this week, "Plan a balanced week" for the
// empty dinners, and "Add a side salad?" under a dinner with few vegetables. Plain facts and suggestions only.
import type { Recipe } from "../recipes/types";
import { known, type HealthFacts } from "./facts";
import { healthy_choice_dinners } from "./copy";
import { tilt_by_goals } from "./goals";
import { is_healthy_choice, is_veggie_packed } from "./healthyChoice";
import { FEW_VEGETABLES_MAX_G, HIGH_PROTEIN_MIN_G, MAX_SAME_PROTEIN, MIN_VEGGIE_FORWARD_DINNERS } from "./rules";

export const PROTEINS = ["seafood", "fish", "chicken", "turkey", "beef", "pork", "lamb", "tofu", "beans", "eggs"] as const;
export type Protein = (typeof PROTEINS)[number];

// Lines that name a protein without being it: fish sauce, chicken broth, shrimp paste, bacon fat.
const NOT_THE_PROTEIN = /\b(?:broth|stock|bouillon|sauce|paste|fat|drippings|powder|seasoning|flakes|bones?)\b/;
const MAIN: [Protein, RegExp][] = [
  ["seafood", /\b(?:shrimp|prawns?|scallops?|clams?|mussels?|crab|lobster|squid|calamari|octopus|oysters?|crawfish)\b/],
  [
    "fish",
    /\b(?:salmon|cod|haddock|tuna|tilapia|halibut|trout|mackerel|sardines?|snapper|sea bass|catfish|swordfish|mahi|fish fillets?|white fish|whitefish|pollock|branzino|saltfish|salt cod)\b/,
  ],
  ["chicken", /\bchicken\b/],
  ["turkey", /\bturkey\b/],
  ["lamb", /\b(?:lamb|mutton|goat)\b/],
  ["pork", /\b(?:pork|bacon|ham|sausages?|chorizo|pancetta|prosciutto|guanciale|kielbasa|andouille)\b/],
  ["beef", /\b(?:beef|steak|sirloin|ground chuck|brisket|ribeye|rib-eye|short ribs|flank|skirt|veal|oxtail|chuck)\b/],
  ["tofu", /\b(?:tofu|tempeh|seitan)\b/],
];
const PLANT_PROTEIN = /\b(?:beans?|lentils?|chickpeas?|garbanzos?|dal|split peas|edamame)\b/;
const EGGS = /\beggs?\b/;

/** A dinner's main protein, from its ingredients (never its name): meat or fish first, then beans, then eggs. */
export function main_protein(recipe: Pick<Recipe, "ingredients">): Protein | null {
  const lines = recipe.ingredients.map((i) => i.item.toLowerCase()).filter((line) => !NOT_THE_PROTEIN.test(line));
  for (const line of lines) for (const [protein, pattern] of MAIN) if (pattern.test(line)) return protein;
  if (lines.some((line) => PLANT_PROTEIN.test(line))) return "beans";
  if (lines.some((line) => EGGS.test(line))) return "eggs";
  return null;
}

/** A vegetable-rich dinner: the Veggie-packed badge (mostly plants, or about a cup of vegetables a serving). */
export const is_veggie_forward = is_veggie_packed;

export type Dinner = { facts: HealthFacts; protein: Protein | null };

const count_of = (n: number, one: string, many = one) => `${n} ${n === 1 ? one : many}`;

/**
 * "This week: 3 healthy-choice dinners, 1 fish, 2 high-protein" (the Healthy choice badge's dinners). Only what is
 * there is mentioned; with nothing to
 * say, null (no line at all).
 */
export function week_summary(dinners: readonly Dinner[]): string | null {
  const healthy = dinners.filter((d) => is_healthy_choice(d.facts)).length;
  const fish = dinners.filter((d) => d.protein === "fish").length;
  const seafood = dinners.filter((d) => d.protein === "seafood").length;
  const protein = dinners.filter((d) => (known(d.facts, "protein_g", true) ?? 0) >= HIGH_PROTEIN_MIN_G).length;
  const parts = [
    healthy ? healthy_choice_dinners(healthy) : "",
    fish ? count_of(fish, "fish") : "",
    seafood ? count_of(seafood, "seafood") : "",
    protein ? count_of(protein, "high-protein") : "",
  ].filter(Boolean);
  return parts.length ? `This week: ${parts.join(", ")}` : null;
}

/** A recipe the balanced-week picker may choose. `key` identifies it, so a recipe is never planned twice. */
export type WeekCandidate<T> = { item: T; key: string; protein: Protein | null; veggie_forward: boolean; score: number };
/** The dinners already in the week shown, which count toward the protein mix and the vegetable-rich dinners. */
export type WeekSoFar = { keys: readonly string[]; proteins: readonly (Protein | null)[]; veggie_forward: number };

/** Vegetable-rich dinners a balanced week aims for, counting those already planned: 2 when there are enough empty days. */
export function veggie_target(empty_days: number, so_far: WeekSoFar): number {
  const reachable = Math.min(MIN_VEGGIE_FORWARD_DINNERS, so_far.veggie_forward + Math.floor(empty_days / 2));
  return Math.max(0, reachable - so_far.veggie_forward);
}

function fits<T>(candidate: WeekCandidate<T>, keys: Set<string>, proteins: (Protein | null)[]): boolean {
  if (keys.has(candidate.key)) return false;
  return candidate.protein === null || proteins.filter((p) => p === candidate.protein).length < MAX_SAME_PROTEIN;
}

/** Candidates in a fresh order for this run, then tilted toward the person's goals (score). */
function ordered<T>(candidates: readonly WeekCandidate<T>[], random: () => number): WeekCandidate<T>[] {
  const out = [...candidates];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return tilt_by_goals(out, (c) => c.score);
}

/**
 * Picks a dinner for each empty day: no repeats (in the picks or the week), no more than MAX_SAME_PROTEIN dinners on
 * one main protein, and at least the veggie target. Candidates must already respect the person's diet settings. A
 * day with nothing left that fits stays empty.
 */
export function plan_balanced_week<T>(
  empty_days: readonly string[],
  candidates: readonly WeekCandidate<T>[],
  so_far: WeekSoFar,
  random: () => number,
): { day: string; pick: WeekCandidate<T> }[] {
  const keys = new Set(so_far.keys);
  const proteins = [...so_far.proteins];
  const pool = ordered(candidates, random);
  const picks: WeekCandidate<T>[] = [];
  const take = (wanted: (c: WeekCandidate<T>) => boolean) => {
    const found = pool.find((c) => wanted(c) && fits(c, keys, proteins));
    if (!found) return false;
    picks.push(found);
    keys.add(found.key);
    proteins.push(found.protein);
    return true;
  };
  const target = veggie_target(empty_days.length, so_far);
  for (let i = 0; i < target && picks.length < empty_days.length; i++) take((c) => c.veggie_forward);
  while (picks.length < empty_days.length && take(() => true));
  // Spread the vegetable-rich dinners through the week rather than bunching them at the start.
  const spread = ordered(
    picks.map((pick) => ({ item: pick, key: pick.key, protein: pick.protein, veggie_forward: pick.veggie_forward, score: 0 })),
    random,
  ).map((c) => c.item);
  return spread.map((pick, i) => ({ day: empty_days[i], pick }));
}

/**
 * Another dinner for one day of a balanced-week preview, keeping the same rules: not already in the week or the
 * preview, the protein mix, and a vegetable-rich dinner swapped for another one while the week still needs it.
 */
export function swap_pick<T>(
  picks: readonly WeekCandidate<T>[],
  index: number,
  candidates: readonly WeekCandidate<T>[],
  so_far: WeekSoFar,
  empty_days: number,
  random: () => number,
): WeekCandidate<T> | null {
  const others = picks.filter((_, i) => i !== index);
  const keys = new Set([...so_far.keys, ...picks.map((p) => p.key)]);
  const proteins = [...so_far.proteins, ...others.map((p) => p.protein)];
  const veggie_left = others.filter((p) => p.veggie_forward).length;
  const must_be_veggie = veggie_left < veggie_target(empty_days, so_far) && picks[index]?.veggie_forward;
  return ordered(candidates, random).find((c) => (!must_be_veggie || c.veggie_forward) && fits(c, keys, proteins)) ?? null;
}

/** "Add a side salad?" under a dinner: a meal with a known, small amount of vegetables that isn't vegetable-rich. */
export const needs_side_salad = (facts: HealthFacts): boolean =>
  facts.kind === "meal" && !is_veggie_forward(facts) && facts.veg_g !== null && facts.veg_g < FEW_VEGETABLES_MAX_G;

/** One side for a dinner, the same each time for the same dinner (so it doesn't jump around), or null. */
export function side_for<T>(dinner_key: string, sides: readonly T[]): T | null {
  if (!sides.length) return null;
  let hash = 0;
  for (const ch of dinner_key) hash = (Math.imul(hash, 31) + (ch.codePointAt(0) ?? 0)) >>> 0;
  return sides[hash % sides.length];
}
