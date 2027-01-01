// What Tonight's pick suggests to drink, by the day of the week: an everyday drink (iced tea, lemonade) on most nights,
// a cocktail's alcohol-free version on one and the cocktail itself only at the weekend. Someone who chose "Fewer
// drinks" gets one cocktail night. It is the same all evening, so the suggestion doesn't change on reopening.
import type { HealthGoal } from "./goals";
import { TONIGHT_DRINKS, TONIGHT_DRINKS_FEWER_DRINKS, type TonightDrink } from "./rules";

export type { TonightDrink };

/** A small seeded random source (mulberry32): the same seed always gives the same numbers. The balanced week uses it. */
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

/** The day of the week of a local day number (shelves.ts `local_day`): 0 is Sunday. Day 0, 1 January 1970, was a Thursday. */
const weekday = (day: number): number => (((day + 4) % 7) + 7) % 7;

/** What tonight (a local day number) suggests to drink. */
export const drink_for_night = (day: number, goals: readonly HealthGoal[]): TonightDrink =>
  (goals.includes("fewer-drinks") ? TONIGHT_DRINKS_FEWER_DRINKS : TONIGHT_DRINKS)[weekday(day)];

/** How many everyday-drink nights come before this one since day 0, so turns count those nights and not the calendar. */
export function everyday_nights_before(day: number, goals: readonly HealthGoal[]): number {
  const week = Math.floor(day / 7);
  const nights = (from: number, to: number) =>
    Array.from({ length: to - from }, (_, i) => from + i).filter((d) => drink_for_night(d, goals) === "everyday").length;
  return week * nights(0, 7) + nights(week * 7, day);
}
