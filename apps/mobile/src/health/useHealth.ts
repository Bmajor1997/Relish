// The person's health goals, "Show calories" choice and water glass size, read from the first-launch answers (onboarding.ts). Older
// saved answers and test mocks may not have them: no goals, calories shown.
import { useContext, useMemo } from "react";
import { OnboardingContext } from "../onboarding/onboardingContext";
import type { Diet } from "../recipes/types";
import type { HealthGoal } from "./goals";
import { WATER_GLASS_FL_OZ, type WaterGlass } from "./rules";

export type HealthSettings = { goals: HealthGoal[]; show_calories: boolean; diets: Diet[]; water_glass_fl_oz: WaterGlass };

export function useHealthSettings(): HealthSettings {
  const values = useContext(OnboardingContext)?.values;
  const goals = values?.goals;
  const show = values?.show_calories;
  const diets = values?.diets;
  const glass = values?.water_glass_fl_oz;
  return useMemo(
    () => ({ goals: goals ?? [], show_calories: show !== false, diets: diets ?? [], water_glass_fl_oz: glass ?? WATER_GLASS_FL_OZ }),
    [goals, show, diets, glass],
  );
}
