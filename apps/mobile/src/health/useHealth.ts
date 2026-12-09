// The person's health goals and "Show calories" choice, read from the first-launch answers (onboarding.ts). Older
// saved answers and test mocks may not have them: no goals, calories shown.
import { useContext, useMemo } from "react";
import { OnboardingContext } from "../onboarding/onboardingContext";
import type { Diet } from "../recipes/types";
import type { HealthGoal } from "./goals";

export type HealthSettings = { goals: HealthGoal[]; show_calories: boolean; diets: Diet[] };

export function useHealthSettings(): HealthSettings {
  const values = useContext(OnboardingContext)?.values;
  const goals = values?.goals;
  const show = values?.show_calories;
  const diets = values?.diets;
  return useMemo(() => ({ goals: goals ?? [], show_calories: show !== false, diets: diets ?? [] }), [goals, show, diets]);
}
