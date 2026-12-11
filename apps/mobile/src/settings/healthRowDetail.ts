// The summary under Settings → Health & nutrition.
import { tracked_goal, type CalorieGoals } from "../health/logFacts";

/**
 * The Health & nutrition row's summary: the calorie goal the Log tracks ("2,000 a day", only while calories show), how
 * many "more of" goals are picked (left out when none), whether calories show, and the water glass.
 */
export function health_row_detail({
  calorie_goals,
  goal_count,
  show_calories,
  glass_fl_oz,
}: {
  calorie_goals: CalorieGoals | null | undefined;
  goal_count: number;
  show_calories: boolean;
  glass_fl_oz: number;
}): string {
  const tracked = show_calories ? tracked_goal(calorie_goals) : null;
  return [
    tracked && `${tracked.goal.toLocaleString("en-US")} a ${tracked.track === "weekly" ? "week" : "day"}`,
    goal_count > 0 && `${goal_count} health ${goal_count === 1 ? "goal" : "goals"}`,
    show_calories ? "Calories shown" : "Calories hidden",
    `${glass_fl_oz} fl oz glass`,
  ]
    .filter(Boolean)
    .join(" · ");
}
