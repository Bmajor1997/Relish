// Each highlight's own color. The bright set is for the dark Wrap and the dark theme; the light theme uses deeper shades
// of the same hues, since amber and light green on white would fall below 3:1.
import { relative_luminance } from "../contrast";

export type HighlightKind = "water" | "fruit" | "vegetables";
export type HighlightColors = Record<HighlightKind, string>;

export const HIGHLIGHT_DARK: HighlightColors = { water: "#4FB3FF", fruit: "#F9BA56", vegetables: "#7BD88F" };
export const HIGHLIGHT_LIGHT: HighlightColors = { water: "#1F7FD1", fruit: "#A86A00", vegetables: "#15803D" };

/** The set that suits a card of this color: the light set on light surfaces, the bright set otherwise. */
export function highlight_colors(surface: string | undefined): HighlightColors {
  if (!surface || !/^#[0-9a-f]{6}$/i.test(surface)) return HIGHLIGHT_DARK;
  return relative_luminance(surface) > 0.5 ? HIGHLIGHT_LIGHT : HIGHLIGHT_DARK;
}
