// The one-line summary under Settings → Log & nutrition.
import { tracked_goal, type CalorieGoals } from "../health/logFacts";

/** "2,000 cal · 8 fl oz", "No calorie goal · 8 fl oz", or "Calories hidden · 8 fl oz". */
export function log_row_detail(calorie_goals: CalorieGoals | null | undefined, show_calories: boolean, glass_fl_oz: number): string {
  const goal = show_calories ? tracked_goal(calorie_goals) : null;
  const lead = !show_calories ? "Calories hidden" : goal ? `${goal.toLocaleString("en-US")} cal` : "No calorie goal";
  return `${lead} · ${glass_fl_oz} fl oz`;
}
