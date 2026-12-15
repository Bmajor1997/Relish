// The words for the healthier-choices features, in one place, so every screen calls the same idea by the same name.
// Change a name here and Home, Explore, the recipe page, the Log, the planner and Settings all follow. The retired
// names ("Plant-packed", "Mocktail hour", "Alcohol-free and mocktails", "Drinks hour", "veggie-forward") must not come
// back: tests/healthVocabulary.test.ts scans the app for them.
import { UNDER_CALORIES_MAX } from "./rules";

/** Shown in exactly two places: the Log's ⓘ sheet and the Help page's "Nutrition and calories" section. */
export const NUTRITION_DISCLAIMER = "Calories and nutrition are estimates to guide you, not medical advice.";

// --- Badges: one word or two each, read aloud as words.
export const HEALTHY_CHOICE = "Healthy choice";
export const HIGH_PROTEIN = "High protein";
export const FIBER_RICH = "Fiber-rich";
export const UNDER_CALORIES = `Under ${UNDER_CALORIES_MAX} calories`;
export const VEGGIE_PACKED = "Veggie-packed";
export const LOW_SUGAR = "Low sugar";
export const ALCOHOL_FREE = "Alcohol-free";

// --- Row titles (Home and Explore).
export const ROW_TITLES = {
  quick: "30 minutes or less",
  classics: "Classic drinks",
  "healthy-choices": "Healthy choices",
  weekend: "Weekend projects",
  "alcohol-free": "Alcohol-free drinks",
  brunch: "Brunch",
  "more-drinks": "More drinks",
  "more-meals": "More meals",
  "high-protein": "High-protein dinners",
  "under-500": `Under ${UNDER_CALORIES_MAX} calories`,
  "fiber-rich": "Fiber-rich meals",
  "low-sugar-drinks": "Low-sugar drinks",
  "dry-january": "Dry January",
} as const;
export const FOR_YOU = "For you";
export const FOR_YOUR_GOALS = "For your goals";
export const MEALS_SECTION = "Meals";
export const DRINKS_SECTION = "Drinks";

// --- The recipe page.
export const GLANCE_HINT = "Goes to this recipe's nutrition";

// --- The planner: plain words in sentences.
/** "3 healthy-choice dinners": the Healthy choice badge's own name, in a sentence. */
export const healthy_choice_dinners = (n: number): string => `${n} healthy-choice ${n === 1 ? "dinner" : "dinners"}`;
export const BALANCED_WEEK = "Plan a balanced week";
export const BALANCED_WEEK_DONE = "Your week's dinners are planned";

// --- Settings.
export const TASTE_AND_DIET = "Food preferences";
export const HEALTH_AND_NUTRITION = "Log & nutrition";
export const WATER_GLASS_SIZE = "Water glass size";

// Updates available in Help.
export const WHATS_NEW = {
  explore: "New: Healthy choice marks meals that are high in protein or fiber, lower in calories, or packed with vegetables.",
  recipe: "New: see a dish's health at a glance under its times. Tap it for nutrition.",
  log: "New: type what you had and Relish fills in the calories.",
  pantry: "New: produce shows Use soon, and recipes that use it come first.",
  plan: "New: Plan a balanced week fills empty dinners. You choose what to add.",
  wrap: "New: Open your Weekly Wrap from Home on Sunday mornings.",
  produce: "New: Fruit and vegetables are counted separately in the Log. 100% fruit juice counts once a day.",
  today: "New: The cleaner Today card puts goals, macros and water in one place.",
  usage: "New: See your AI usage from the Premium screen.",
} as const;
