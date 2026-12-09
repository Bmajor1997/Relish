// "What would you like more of?": optional health goals, asked in the first-launch tour and in Settings. They only
// tilt the order of suggestions (Tonight's pick, Explore's Recommended order, the planner) and never hide anything.
import { known, type HealthFacts } from "./facts";
import {
  HIGH_PROTEIN_MIN_G,
  LESS_SUGAR_MEAL_MAX_G,
  LOW_SUGAR_DRINK_MAX_G,
  QUICK_MAX_MINUTES,
  VEGGIE_PACKED_MIN_G,
  GOAL_TILT_PLACES,
} from "./rules";

export const HEALTH_GOALS = ["more-vegetables", "more-protein", "less-sugar", "fewer-drinks", "quick-cooking"] as const;
export type HealthGoal = (typeof HEALTH_GOALS)[number];

/** The choices, in the order shown. "None of these" (no goals) is the default. */
export const GOAL_CHOICES: { goal: HealthGoal | null; label: string }[] = [
  { goal: null, label: "None of these" },
  { goal: "more-vegetables", label: "More vegetables" },
  { goal: "more-protein", label: "More protein" },
  { goal: "less-sugar", label: "Less sugar" },
  { goal: "fewer-drinks", label: "Fewer drinks" },
  { goal: "quick-cooking", label: "Quicker home cooking" },
];
export const GOALS_QUESTION = "What would you like more of?";
export const GOALS_NOTE = "Pick any. Relish puts matching recipes a little higher. Nothing is hidden.";

export const is_health_goal = (v: unknown): v is HealthGoal => (HEALTH_GOALS as readonly string[]).includes(v as string);

/** Tapping a choice: "None of these" clears the others; any goal turns on or off. */
export function toggle_goal(goals: readonly HealthGoal[], choice: HealthGoal | null): HealthGoal[] {
  if (choice === null) return [];
  return goals.includes(choice) ? goals.filter((g) => g !== choice) : [...goals, choice];
}

/** Whether a recipe matches one goal. Unknown nutrition never matches. */
export function meets_goal(facts: HealthFacts, goal: HealthGoal): boolean {
  switch (goal) {
    case "more-vegetables":
      return facts.kind === "meal" && (facts.plant_forward || (facts.veg_g ?? 0) >= VEGGIE_PACKED_MIN_G);
    case "more-protein":
      return facts.kind === "meal" && (known(facts, "protein_g", true) ?? 0) >= HIGH_PROTEIN_MIN_G;
    case "less-sugar": {
      const sugar = known(facts, "sugar_g");
      return sugar !== null && sugar <= (facts.kind === "meal" ? LESS_SUGAR_MEAL_MAX_G : LOW_SUGAR_DRINK_MAX_G);
    }
    case "fewer-drinks":
      return facts.kind === "cocktail" && !facts.alcoholic;
    case "quick-cooking":
      return facts.kind === "meal" && facts.minutes !== null && facts.minutes <= QUICK_MAX_MINUTES;
  }
}

/** How many of the person's goals a recipe matches: 0 with no goals, so nothing changes. */
export function goal_score(facts: HealthFacts, goals: readonly HealthGoal[]): number {
  return goals.reduce((n, goal) => n + (meets_goal(facts, goal) ? 1 : 0), 0);
}

/**
 * A gentle reorder: each matching goal moves an item up GOAL_TILT_PLACES places, and ties keep their order. With no
 * goals, or nothing matching, the list comes back unchanged. Nothing is ever removed.
 */
export function tilt_by_goals<T>(items: readonly T[], score: (item: T) => number): T[] {
  const ranked = items.map((item, index) => {
    const points = score(item);
    return { item, index, points, at: index - GOAL_TILT_PLACES * points };
  });
  // On a tie, the recipe that moved up goes first, so it lands exactly GOAL_TILT_PLACES places higher per goal.
  return ranked.sort((a, b) => a.at - b.at || b.points - a.points || a.index - b.index).map((r) => r.item);
}
