// Every threshold behind the healthier-choices features, in one place. Each says where it comes from. Changing a
// number here changes the badge, row, suggestion or summary that uses it; the unit tests check each line.

// --- Badges (badges.ts). Worked out only when the nutrition they need is known.
/** About half the FDA Daily Value for protein (50 g); a filling dinner by most dietitians' rule of thumb. */
export const HIGH_PROTEIN_MIN_G = 25;
/** FDA "high in fiber" is 20% of the 28 g Daily Value (5.6 g), rounded to a whole gram. */
export const FIBER_RICH_MIN_G = 6;
/** A quarter of the FDA's 2,000-calorie reference day: a meal under it is a light main course. */
export const UNDER_CALORIES_MAX = 500;
/** About one cup of vegetables (USDA MyPlate counts 1 cup as one vegetable serving, about 150 g for most). */
export const VEGGIE_PACKED_MIN_G = 150;
/** Two teaspoons of sugar: about a third of the American Heart Association's 25 g daily added-sugar limit for women. */
export const LOW_SUGAR_DRINK_MAX_G = 8;
/** At most this many badges on a card in a horizontal row (Home, Explore's rows); the recipe page shows all of them. */
export const ROW_CARD_BADGE_LIMIT = 1;
/** At most this many on a card in a grid ("See all", search results, Saved). */
export const GRID_CARD_BADGE_LIMIT = 2;

// --- Healthy choice (healthyChoice.ts). A meal earns it with at least HEALTHY_CHOICE_MIN_BADGES of the meal badges
// above (High protein, Fiber-rich, Under 500 calories, Veggie-packed) and isn't heavy, per serving:
/** How many meal badges a Healthy choice needs (product rule from the brief). */
export const HEALTHY_CHOICE_MIN_BADGES = 2;
/** About half the FDA Daily Value for saturated fat (20 g). */
export const HEALTHY_CHOICE_MAX_SAT_FAT_G = 10;
/** About half the FDA Daily Value for sodium (2,300 mg), rounded down. */
export const HEALTHY_CHOICE_MAX_SODIUM_MG = 800;

// --- Health goals (goals.ts).
/** "Less sugar" for a meal: a fifth of the FDA's 50 g added-sugar Daily Value. */
export const LESS_SUGAR_MEAL_MAX_G = 10;
/** "Quicker home cooking": the same 30 minutes as the "30 minutes or less" row (shelves.ts). */
export const QUICK_MAX_MINUTES = 30;
/** How far each matching goal moves a recipe up a list: a gentle tilt, never a filter (product decision). */
export const GOAL_TILT_PLACES = 4;

// --- Lighter versions (lighter.ts). Product rule from the brief.
/** At least this much fewer calories per serving. */
export const LIGHTER_MIN_CALORIE_CUT = 0.15;
/** Or at least this much less saturated fat or sugar. */
export const LIGHTER_MIN_SAT_FAT_OR_SUGAR_CUT = 0.3;
/** Without losing more than this share of the protein. */
export const LIGHTER_MAX_PROTEIN_DROP = 0.2;

// --- Drinks (drinks.ts).
/** NIAAA: a US standard drink holds 14 g of pure alcohol. */
export const STANDARD_DRINK_ALCOHOL_G = 14;
/** The density of ethanol at room temperature, g per ml (CRC Handbook). */
export const ETHANOL_G_PER_ML = 0.789;
/** US fluid ounce in ml. */
export const ML_PER_FL_OZ = 29.5735;
/** Standard drinks are shown to the nearest half. */
export const STANDARD_DRINK_STEP = 0.5;
export type TonightDrink = "everyday" | "alcohol-free" | "cocktail";
/** What Tonight's pick suggests to drink each night, Sunday first: cocktails only on Friday and Saturday. */
export const TONIGHT_DRINKS: readonly TonightDrink[] = [
  "everyday",
  "everyday",
  "everyday",
  "alcohol-free",
  "everyday",
  "cocktail",
  "cocktail",
];
/** ...and for someone who chose "Fewer drinks": only on Saturday. */
export const TONIGHT_DRINKS_FEWER_DRINKS: readonly TonightDrink[] = [
  "everyday",
  "everyday",
  "everyday",
  "alcohol-free",
  "everyday",
  "everyday",
  "cocktail",
];

// --- Planner (week.ts).
/** A balanced week has at most this many dinners on the same main protein. */
export const MAX_SAME_PROTEIN = 2;
/** ...and at least this many vegetable-rich dinners (Veggie-packed), when there are enough empty days. */
export const MIN_VEGGIE_FORWARD_DINNERS = 2;
/** "Add a side salad?" shows under a dinner with less than half a vegetable serving (half of VEGGIE_PACKED_MIN_G). */
export const FEW_VEGETABLES_MAX_G = 75;

// --- Log (logFacts.ts).
/** One serving of fruit or vegetables: 80 g (WHO and the NHS "5 A Day" portion). */
export const FRUIT_VEG_SERVING_G = 80;
/** Water + button serving: 8 fl oz, a common cup, unless the person picks another size in Settings. */
export const WATER_GLASS_FL_OZ = 8;
/** The glass sizes Settings offers (Health & nutrition → Water glass size). */
export const WATER_GLASS_SIZES = [8, 12, 16] as const;
export type WaterGlass = (typeof WATER_GLASS_SIZES)[number];
export const is_water_glass = (v: unknown): v is WaterGlass => (WATER_GLASS_SIZES as readonly unknown[]).includes(v);
/** Below this, Relish keeps the last goal and suggests a doctor or dietitian (NIH: under 1,200 a day needs supervision). */
export const CALORIE_GOAL_MIN = 1200;
/** Above this, the goal is almost certainly a typo. */
export const CALORIE_GOAL_MAX = 6000;
/** Estimated protein and fiber per item are capped like calories are, to catch a misread reply. */
export const ESTIMATE_MAX_PROTEIN_G = 300;
export const ESTIMATE_MAX_FIBER_G = 100;
export const ESTIMATE_MAX_FRUIT_VEG_SERVINGS = 20;
/** A 3,000-calorie item (the per-item calorie cap) can't hold more than 750 g of carbs or 340 g of fat. */
export const ESTIMATE_MAX_CARBS_G = 750;
export const ESTIMATE_MAX_FAT_G = 340;
export const ESTIMATE_MAX_SUGAR_G = 750;
export const ESTIMATE_MAX_SATURATED_FAT_G = 340;
export const ESTIMATE_MAX_SODIUM_MG = 20000;
/** Per gram, the Atwater factors the bar's colored sections use: protein and carbs 4 calories, fat 9. */
export const CALORIES_PER_G = { protein_g: 4, carbs_g: 4, fat_g: 9 } as const;
/** Pure alcohol (ethanol), calories a gram (USDA). */
export const ALCOHOL_CALORIES_PER_G = 7;

// --- Pantry (produce.ts). Typical fridge times, from the USDA FoodKeeper app, rounded down to be careful.
export const USE_SOON_DAYS = {
  /** Lettuce, spinach, herbs: 3 to 7 days. */
  leafy: 4,
  /** Berries: 3 to 6 days. */
  berries: 4,
  /** Most vegetables: about a week. */
  vegetable: 7,
  /** Apples, citrus, carrots, potatoes, onions: weeks. */
  firm: 14,
} as const;
