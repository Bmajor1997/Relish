// Every accent's color pairs, in light and dark, meet WCAG contrast: text on the fill and links on every background at
// 4.5:1, and the ink used for state lines (switch tracks, radio dots, progress) at 3:1 or more against the page.
import { describe, expect, it } from "vitest";
import { ACCENT_COLORS, palette_for, type Scheme } from "../src/ui/palette";
import { color_difference } from "./colorVision";
import { contrast_ratio } from "../src/ui/contrast";

const SCHEMES: Scheme[] = ["light", "dark"];

describe.each(ACCENT_COLORS)("the %s accent", (accent) => {
  it.each(SCHEMES)("in %s, keeps every text pair at 4.5:1 or more", (scheme) => {
    const c = palette_for(scheme, accent);
    const pairs: [string, string, string][] = [
      ["text on the fill (buttons, pills, chips, badges, undo)", c.accentText, c.accent],
      ["links on the page", c.accentInk, c.background],
      ["links on cards", c.accentInk, c.surface],
      ["links on raised cards", c.accentInk, c.raised],
      ["links on a selected card", c.accentInk, c.accentTint],
      ["text on a selected card", c.text, c.accentTint],
      ["muted text on a selected card", c.muted, c.accentTint],
    ];
    for (const [name, fg, bg] of pairs)
      expect(contrast_ratio(fg, bg), `${accent} ${scheme}: ${name} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  });
  it.each(SCHEMES)("in %s, keeps state lines in the ink at 3:1 or more against the page and cards", (scheme) => {
    const c = palette_for(scheme, accent);
    for (const bg of [c.background, c.surface, c.raised]) expect(contrast_ratio(c.accentInk, bg)).toBeGreaterThanOrEqual(3);
  });
});

describe("the themes themselves", () => {
  it.each(SCHEMES)("in %s, body and muted text, errors and the Plant-packed label are readable", (scheme) => {
    const c = palette_for(scheme);
    for (const bg of [c.background, c.surface, c.raised]) {
      expect(contrast_ratio(c.text, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast_ratio(c.muted, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast_ratio(c.danger, bg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast_ratio(c.freshText, c.fresh)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(SCHEMES)("in %s, the soft green Fits tags are readable with every accent", (scheme) => {
    for (const accent of ACCENT_COLORS) {
      const c = palette_for(scheme, accent);
      expect(contrast_ratio(c.fits_text, c.fits_bg), `${accent} ${scheme} fits`).toBeGreaterThanOrEqual(4.5);
      // The tag's edge stands apart from the page it sits on only by its fill, so its text carries the meaning
      // ("Fits vegan" and a check icon), never the green alone.
      expect(contrast_ratio(c.fits_text, c.background)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("offers coral, blue, lime green, bright yellow, tangerine, hot pink, electric violet and aqua, all different", () => {
    expect(ACCENT_COLORS).toEqual(["coral", "blue", "lime", "yellow", "tangerine", "pink", "violet", "aqua"]);
    for (const scheme of SCHEMES) expect(new Set(ACCENT_COLORS.map((a) => palette_for(scheme, a).accent)).size).toBe(ACCENT_COLORS.length);
  });
});

it("keeps every macro distinct from every accent, including yellow and tangerine", () => {
  for (const scheme of SCHEMES)
    for (const accent of ACCENT_COLORS) {
      const c = palette_for(scheme, accent);
      for (const key of ["macro_protein", "macro_carbs", "macro_fat", "macro_sugar", "macro_alcohol", "macro_other"] as const)
        expect(color_difference(c[key], c.accent), `${scheme} ${key} vs ${accent}`).toBeGreaterThanOrEqual(10);
      expect(color_difference(c.macro_carbs, c.accent), `${scheme} carbs vs ${accent}`).toBeGreaterThanOrEqual(20);
    }
});
