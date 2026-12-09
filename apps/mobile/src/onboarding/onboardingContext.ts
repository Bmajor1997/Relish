// The first-launch answers' React context, on its own so code that only reads it (useHealthSettings) works where the
// provider module is replaced, as in screen tests: there it reads nothing and uses the defaults.
import { createContext } from "react";
import type { Onboarding } from "./onboarding";

export type OnboardingState = {
  /** False until the saved answers are read; the app waits for this so the tour never flashes on. */
  loaded: boolean;
  values: Onboarding;
  /** Changes the answers. Kept on the device; if saving fails, the change still applies until the app closes. */
  update: (change: Partial<Onboarding>) => void;
};

export const OnboardingContext = createContext<OnboardingState | null>(null);
