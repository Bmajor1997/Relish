// Kept apart from theme.tsx so plain style sheets can use it without the theme's components.
import type { TextStyle } from "react-native";

/** Serif display font for titles (Fraunces, loaded in the root layout). Body text stays in the phone's own font. */
export const fonts = { display: "Fraunces_600SemiBold", displayMedium: "Fraunces_500Medium", script: "DancingScript_600SemiBold" };

/**
 * The serif font with its own line height, never a fixed one. Android's largest text grows small sizes more than big
 * ones, so a fixed line height ended up shorter than the letters and cut the tails off g, p and y.
 */
export const serif: TextStyle = { fontFamily: fonts.display, includeFontPadding: false };
