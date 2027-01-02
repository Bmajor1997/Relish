import type { Palette, Scheme } from "../ui/palette";

/**
 * How much of the page's own colour lies over the blurred photo. With it every word keeps its contrast whatever the
 * photo is, also a white plate in the dark theme (tests/photoPalette.test.ts tries pure white and pure black).
 */
export const PHOTO_COVER = 0.6;
/** How strong the steps before and after this one are: plainly behind it, and still readable. */
export const OTHER_STEP: Record<Scheme, number> = { dark: 0.62, light: 0.62 };

/** The theme for a screen that lies on a blurred photo: cards let it through, and quiet words are stronger. */
export function photo_palette(colors: Palette, scheme: Scheme): Palette {
  return scheme === "dark"
    ? {
        ...colors,
        muted: "#F5F5F7",
        surface: "rgba(0, 0, 0, 0.3)",
        raised: "rgba(0, 0, 0, 0.4)",
        border: "rgba(255, 255, 255, 0.2)",
        control: "rgba(255, 255, 255, 0.6)",
      }
    : {
        ...colors,
        muted: "#2C2927",
        surface: "rgba(255, 255, 255, 0.6)",
        raised: "rgba(255, 255, 255, 0.75)",
        border: "rgba(0, 0, 0, 0.12)",
        control: "rgba(0, 0, 0, 0.5)",
      };
}
