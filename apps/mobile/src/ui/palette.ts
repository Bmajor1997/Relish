// The light and dark colours. Kept apart from theme.tsx so plain code and tests can read them.
//
// HOW THE ACCENT IS USED (one rule for every screen, checked by tests/accentUse.component.test.ts):
// - The accent (coral unless changed in Settings) is only for the ONE primary button on a screen and for SELECTED
//   states: the selected tab or pill, a selected chip or card, switches and progress bars.
// - Everything else is neutral. Kicker labels ("Meal", "Drink") are muted text. Secondary links ("Show all
//   nutrition", "About allergens", "See all", "Edit calories", "Show regular") use the normal text colour with an
//   underline or a chevron, or the muted style. Outlined pills ("Edit goal", "This week") and secondary buttons use a
//   neutral surface or a neutral outline with normal text. Decorative icons are muted or text-coloured.
// - Status is never told by colour alone: the green "Fits" tags also carry a check icon and the word "Fits".

export type Scheme = "light" | "dark";

export type Palette = {
  background: string;
  surface: string;
  raised: string;
  scrim: string;
  text: string;
  muted: string;
  /** The chosen accent (coral unless changed in Settings) for filled buttons, badges and selected chips, with accentText on top. */
  accent: string;
  accentText: string;
  /**
   * The accent for text, icons and state lines drawn straight on the page (links, switch tracks, radio dots, progress
   * bars); darker in light mode so it stays readable (4.5:1 or more on every background).
   */
  accentInk: string;
  /** A faint grapefruit wash behind a selected card. */
  accentTint: string;
  /** The outline of an unselected radio button or similar control. */
  control: string;
  danger: string;
  border: string;
  /** The green behind the "Plant-packed" label, with white text on top (5:1 contrast). */
  fresh: string;
  freshText: string;
  /** The soft green behind a "Fits vegan" tag on the recipe page, with fits_text on top (7:1 or more in both themes). */
  fits_bg: string;
  fits_text: string;
  /**
   * The Log's calorie ring and legend: where calories came from (sky protein, honey carbs, violet fat, teal alcohol).
   * Fixed (never the accent), at least 3:1 against the card and the empty track in their theme, and told apart under
   * protanopia and deuteranopia (tests/macroBar and tests/accentContrast).
   * Sugar is only a dot in "Show all nutrition": it is part of carbs, so it never gets its own bar section.
   */
  macro_protein: string;
  macro_carbs: string;
  macro_fat: string;
  macro_sugar: string;
  /** Calories from a drink's alcohol (Relish's own drink recipes). */
  macro_alcohol: string;
  /** Calories whose source isn't known (estimates without macros). */
  macro_other: string;
  /** High-contrast photo overlays, shared by light and dark themes. */
  photoText: string;
  photoShade: string;
  transparent: string;
  backgroundTransparent: string;
};

// "Black and grapefruit": near-black so food photos carry the colour; the accent is the grapefruit in the app icon.
// Three clear layers (screen #0F0F10 → card #1C1C20 → raised #2B2B31) and a visible hairline (#38383F), so cards
// read as cards on an OLED screen instead of one flat black.
export const DARK_COLORS: Palette = {
  background: "#0F0F10",
  backgroundTransparent: "#0F0F1000",
  surface: "#1C1C20",
  raised: "#2B2B31",
  scrim: "rgba(15, 15, 16, 0.92)",
  text: "#FFFFFF",
  muted: "#A9A9AD",
  accent: "#FF6F61",
  accentText: "#2B0A06",
  accentInk: "#FF6F61",
  accentTint: "#1F1513",
  control: "#5A5A60",
  danger: "#FFB3AB",
  border: "#38383F",
  fresh: "#15803D",
  freshText: "#FFFFFF",
  fits_bg: "#15291C",
  fits_text: "#A8E4B8",
  macro_protein: "#4FB3FF",
  macro_carbs: "#EBB042",
  macro_fat: "#8B5CF6",
  macro_sugar: "#FF5C9A",
  macro_alcohol: "#3FD6BF",
  macro_other: "#8E8E93",
  photoText: "#FFFFFF",
  photoShade: "rgba(0, 0, 0, 0.82)",
  transparent: "transparent",
};

// The light version: a warm off-white page and white cards, with the same grapefruit.
export const LIGHT_COLORS: Palette = {
  background: "#FAF7F5",
  backgroundTransparent: "#FAF7F500",
  surface: "#FFFFFF",
  raised: "#F1ECE8",
  scrim: "rgba(250, 247, 245, 0.94)",
  text: "#1A1A1C",
  muted: "#5E5955",
  accent: "#FF6F61",
  accentText: "#2B0A06",
  accentInk: "#B93A2E",
  accentTint: "#FFF0EE",
  control: "#8A847F",
  danger: "#B42318",
  border: "#E4DDD8",
  fresh: "#15803D",
  freshText: "#FFFFFF",
  fits_bg: "#E4F2E7",
  fits_text: "#1E5631",
  macro_protein: "#1F7FD1",
  macro_carbs: "#B07200",
  macro_fat: "#6D3FD6",
  macro_sugar: "#D3236F",
  macro_alcohol: "#065F46",
  macro_other: "#7F7F7F",
  photoText: "#FFFFFF",
  photoShade: "rgba(0, 0, 0, 0.82)",
  transparent: "transparent",
};

/**
 * The colour of buttons, links and highlights, chosen in Settings → Appearance & photos: Relish's coral (the default),
 * blue, lime green, bright yellow, tangerine, hot pink, electric violet or aqua.
 */
export type AccentColor = "coral" | "blue" | "lime" | "yellow" | "tangerine" | "pink" | "violet" | "aqua";
export const ACCENT_COLORS: AccentColor[] = ["coral", "blue", "lime", "yellow", "tangerine", "pink", "violet", "aqua"];

type AccentKeys = Pick<Palette, "accent" | "accentText" | "accentInk" | "accentTint">;

/**
 * Every accent, light and dark: the bright fill for buttons, pills, chips and badges (`accent`); the text on that fill
 * (`accentText`: dark on yellow, lime, aqua and tangerine, white only where it passes); a link and text colour for the
 * page itself (`accentInk`, at least 4.5:1 on the background, cards, raised cards and the tint, e.g. a deeper
 * olive-yellow for yellow links on white); and a faint wash behind a selected card (`accentTint`).
 * tests/accentContrast.test.ts checks every pair in both themes.
 */
export const ACCENTS: Record<AccentColor, Record<Scheme, AccentKeys>> = {
  coral: {
    dark: { accent: "#FF6F61", accentText: "#2B0A06", accentInk: "#FF6F61", accentTint: "#1F1513" },
    light: { accent: "#FF6F61", accentText: "#2B0A06", accentInk: "#B93A2E", accentTint: "#FFF0EE" },
  },
  blue: {
    dark: { accent: "#6EA8FE", accentText: "#04132B", accentInk: "#6EA8FE", accentTint: "#111A2B" },
    light: { accent: "#2563EB", accentText: "#FFFFFF", accentInk: "#1D4ED8", accentTint: "#EEF4FF" },
  },
  lime: {
    dark: { accent: "#A3E635", accentText: "#1A2E05", accentInk: "#A3E635", accentTint: "#162008" },
    light: { accent: "#A3E635", accentText: "#1A2E05", accentInk: "#3F6212", accentTint: "#F2FBE0" },
  },
  yellow: {
    dark: { accent: "#FFD60A", accentText: "#2B2300", accentInk: "#FFD60A", accentTint: "#211C05" },
    light: { accent: "#FFD60A", accentText: "#2B2300", accentInk: "#7A5C00", accentTint: "#FFF8D6" },
  },
  tangerine: {
    dark: { accent: "#FF9433", accentText: "#2B1300", accentInk: "#FF9F45", accentTint: "#24170B" },
    light: { accent: "#FF8C1A", accentText: "#2B1300", accentInk: "#A84300", accentTint: "#FFF0E0" },
  },
  pink: {
    dark: { accent: "#FF5FAE", accentText: "#2B0618", accentInk: "#FF7AB9", accentTint: "#241019" },
    light: { accent: "#D4157E", accentText: "#FFFFFF", accentInk: "#C0136F", accentTint: "#FFEEF6" },
  },
  violet: {
    dark: { accent: "#A98BFF", accentText: "#170A3A", accentInk: "#B9A2FF", accentTint: "#191427" },
    light: { accent: "#7C3AED", accentText: "#FFFFFF", accentInk: "#6D28D9", accentTint: "#F3EEFF" },
  },
  aqua: {
    dark: { accent: "#22D3EE", accentText: "#04252B", accentInk: "#22D3EE", accentTint: "#0E2226" },
    light: { accent: "#22D3EE", accentText: "#04252B", accentInk: "#0E7490", accentTint: "#E3F9FC" },
  },
};

/** The full palette for a light or dark look with the chosen accent colour. */
export function palette_for(scheme: Scheme, accent: AccentColor = "coral"): Palette {
  const base = scheme === "light" ? LIGHT_COLORS : DARK_COLORS;
  // Coral is the base palette itself, so the default look keeps one shared object.
  return accent === "coral" || !ACCENTS[accent] ? base : { ...base, ...ACCENTS[accent][scheme] };
}
