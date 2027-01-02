// Cooking Mode lies on the recipe's blurred photo. Whatever the photo is, every word on it can be read.
import { expect, it } from "vitest";
import { OTHER_STEP, photo_palette, PHOTO_COVER } from "../src/cook/photoPalette";
import { palette_for } from "../src/ui/palette";

type Rgb = number[];
const parse = (colour: string): { rgb: Rgb; alpha: number } => {
  if (colour.startsWith("#")) return { rgb: [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16)), alpha: 1 };
  const [r, g, b, alpha] = colour.match(/[\d.]+/g)!.map(Number);
  return { rgb: [r, g, b], alpha };
};
/** One colour laid over another. */
const over = (top: string, under: Rgb, strength = 1): Rgb => {
  const { rgb, alpha } = parse(top);
  return rgb.map((part, i) => part * alpha * strength + under[i] * (1 - alpha * strength));
};
const light_of = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((part) => (part / 255 <= 0.03928 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [high, low] = [light_of(a), light_of(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

it("keeps words, cards and the grey steps readable over the brightest and the darkest photo, in both themes", () => {
  for (const scheme of ["dark", "light"] as const) {
    const colors = photo_palette(palette_for(scheme), scheme);
    for (const photo of [
      [255, 255, 255],
      [0, 0, 0],
      [200, 120, 30],
    ]) {
      const page = over(colors.background, photo, PHOTO_COVER);
      const name = `${scheme} over ${photo.join()}`;
      for (const behind of [page, over(colors.surface, page), over(colors.raised, page)]) {
        expect(contrast(over(colors.text, behind), behind), name).toBeGreaterThanOrEqual(4.5);
        expect(contrast(over(colors.muted, behind), behind), name).toBeGreaterThanOrEqual(4.5);
      }
      // Large text needs 3:1. The step someone is on stands well clear of it.
      const grey = contrast(over(colors.text, page, OTHER_STEP[scheme]), page);
      expect(grey, name).toBeGreaterThanOrEqual(3);
      expect(contrast(over(colors.text, page), page) / grey, name).toBeGreaterThan(1.6);
    }
  }
});
