// The Weekly Wrap's own colors: bold, food-warm backgrounds that are the same in light and dark mode (a story is its own
// little world, like a magazine spread). Each pairs with a text color at 4.5:1 or more (tests/weeklyWrap.test.ts),
// and a lighter "shape" tone for the decorative plates, steam and brush strokes behind the words.
export type WrapTone = { background: string; text: string; soft: string; shape: string };

export const WRAP_TONES = {
  /** Terracotta: the opening slide. */
  ember: { background: "#8F2A1C", text: "#FFF4EC", soft: "#F6CDBE", shape: "#B5432F" },
  /** Saffron: days logged. Dark ink on gold. */
  saffron: { background: "#F2B33D", text: "#2A1A05", soft: "#5A3B0A", shape: "#F7CD72" },
  /** Plum: the bars, where the macro colors glow. */
  plum: { background: "#24132F", text: "#FFFFFF", soft: "#D7C6E4", shape: "#3A2149" },
  /** Sage: your plate. */
  sage: { background: "#1E4636", text: "#F1F7F2", soft: "#C3DDCD", shape: "#2D6049" },
  /** Blush: favorites. Dark ink on pink. */
  blush: { background: "#F7C6BD", text: "#3A1410", soft: "#6E2C24", shape: "#FAD9D2" },
  /** Midnight: highlights and the summary card. */
  ink: { background: "#121216", text: "#FFFFFF", soft: "#BDBDC6", shape: "#24242C" },
} satisfies Record<string, WrapTone>;

export type WrapToneName = keyof typeof WRAP_TONES;

/** The Home button's ring, coral to saffron to plum: only while a new Wrap is waiting. */
export const WRAP_RING = ["#FF6F61", "#F2B33D", "#8B5CF6"] as const;
