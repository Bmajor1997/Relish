// Tonight's pairing suggests the drink's alcohol-free version on some nights: about 2 in 7, or most nights for
// someone who chose "Fewer drinks". The nights are fixed for each week, so the suggestion doesn't change on reopening.
import type { HealthGoal } from "./goals";
import { ALCOHOL_FREE_NIGHTS, ALCOHOL_FREE_NIGHTS_FEWER_DRINKS, PAIRING_WEEK } from "./rules";

/** A small seeded random source (mulberry32): the same seed always gives the same numbers. */
export function seeded_random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Which nights of a 7-night block (0 to 6) suggest alcohol-free: `count` of them, chosen by `random`. */
export function alcohol_free_nights(random: () => number, count: number): Set<number> {
  const nights = Array.from({ length: PAIRING_WEEK }, (_, i) => i);
  for (let i = nights.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [nights[i], nights[j]] = [nights[j], nights[i]];
  }
  return new Set(nights.slice(0, Math.max(0, Math.min(PAIRING_WEEK, count))));
}

/** How many nights in 7 suggest alcohol-free for these goals. */
export const alcohol_free_count = (goals: readonly HealthGoal[]): number =>
  goals.includes("fewer-drinks") ? ALCOHOL_FREE_NIGHTS_FEWER_DRINKS : ALCOHOL_FREE_NIGHTS;

/** Whether tonight (a local day number) suggests the alcohol-free version. */
export function suggest_alcohol_free(day: number, goals: readonly HealthGoal[], random_for = seeded_random): boolean {
  const block = Math.floor(day / PAIRING_WEEK);
  const night = ((day % PAIRING_WEEK) + PAIRING_WEEK) % PAIRING_WEEK;
  return alcohol_free_nights(random_for(block * 2654435761), alcohol_free_count(goals)).has(night);
}
