// The Log's colored calorie bar: sections by source (protein, carbs, fat, other), their widths toward the goal, the
// legend under it, the one sentence screen readers hear, and the fixed macro colors (contrast and color blindness).
import { describe, expect, it } from "vitest";
import { extra_totals } from "../src/health/logFacts";
import { bar_summary, entry_macro_calories, macro_legend, macro_sections } from "../src/health/macros";
import { DARK_COLORS, LIGHT_COLORS } from "../src/ui/palette";
import { contrast_ratio } from "../src/ui/contrast";
import { color_difference, VISIONS } from "./colorVision";

const none = { protein_g: null, fiber_g: null, fruit_veg_servings: null };
const meal = (protein_g: number | null, carbs_g: number | null, fat_g: number | null) => ({ ...none, protein_g, carbs_g, fat_g });

describe("macro calories", () => {
  it("counts protein and carbs at 4 calories a gram and fat at 9, with the rest as Other", () => {
    // 34 g protein (136), 81 g carbs (324), 1 g fat (9): 469 of 477 calories; 8 are Other.
    expect(entry_macro_calories(477, meal(34, 81, 1))).toEqual({ protein: 136, carbs: 324, fat: 9, alcohol: 0, other: 8 });
  });
  it("puts calories with unknown macros in Other (estimates without macros)", () => {
    expect(entry_macro_calories(150, none)).toEqual({ protein: 0, carbs: 0, fat: 0, alcohol: 0, other: 150 });
    expect(entry_macro_calories(300, meal(10, null, null))).toEqual({ protein: 40, carbs: 0, fat: 0, alcohol: 0, other: 260 });
  });
  it("scales macros down when they add up to more than the calories logged, so sections always sum to the total", () => {
    const parts = entry_macro_calories(400, meal(30, 50, 10)); // 120 + 200 + 90 = 410
    expect(parts.protein + parts.carbs + parts.fat + parts.other).toBeCloseTo(400, 6);
    expect(parts.other).toBe(0);
    expect(parts.fat / parts.protein).toBeCloseTo(90 / 120, 6);
  });
  it("gives zero-calorie entries no sections", () => {
    expect(entry_macro_calories(0, meal(5, 5, 5))).toEqual({ protein: 0, carbs: 0, fat: 0, alcohol: 0, other: 0 });
  });
});

describe("the bar's sections", () => {
  const day = [
    { calories: 477, extras: meal(34, 81, 1) },
    { calories: 150, extras: none }, // a glass of wine: Other
    { calories: null, extras: meal(10, 10, 10) }, // calories unknown: not on the bar
  ];
  it("adds up to today's calories, and fills calories ÷ goal of the bar", () => {
    const { total, sections } = macro_sections(day, 2000);
    expect(total).toBe(627);
    expect(sections.map((s) => s.key)).toEqual(["protein", "carbs", "fat", "other"]);
    expect(sections.reduce((n, s) => n + s.calories, 0)).toBe(627);
    expect(sections.reduce((n, s) => n + s.width, 0)).toBeCloseTo(627 / 2000, 6);
    expect(sections.find((s) => s.key === "other")!.calories).toBe(158);
  });
  it("caps the bar at full when over the goal, keeping each section's share", () => {
    const { total, sections } = macro_sections(day, 500);
    expect(total).toBe(627);
    expect(sections.reduce((n, s) => n + s.width, 0)).toBeCloseTo(1, 6);
    expect(sections.find((s) => s.key === "carbs")!.width).toBeCloseTo(324 / 627, 6);
  });
  it("leaves out empty sections and works without a goal", () => {
    const { sections } = macro_sections([{ calories: 200, extras: meal(50, 0, 0) }], null);
    expect(sections).toEqual([{ key: "protein", label: "Protein", calories: 200, width: 1 }]);
    expect(macro_sections([], 2000)).toEqual({ total: 0, sections: [] });
  });
});

describe("the legend and what screen readers hear", () => {
  const totals = extra_totals([meal(34, 81, 31)]);
  it("names each macro with its grams under the bar", () => {
    expect(macro_legend(totals).map((i) => `${i.label} ${i.value}`)).toEqual(["Protein 34 g", "Carbs 81 g", "Fat 31 g"]);
  });
  it("names the gray Other section when some calories' source isn't known, but never with calories hidden", () => {
    expect(macro_legend(totals, 120).map((i) => `${i.label} ${i.value}`)).toContain("Other 120 cal");
    expect(macro_legend(totals, 120, false).map((i) => i.key)).toEqual(["protein", "carbs", "fat"]);
  });
  it("reads the bar as one sentence", () => {
    expect(bar_summary(477, 2000, macro_legend(totals))).toBe("477 of 2,000 calories. Protein 34 grams, carbs 81 grams, fat 31 grams.");
    expect(bar_summary(2300, 2000, macro_legend(totals))).toBe(
      "2,300 of 2,000 calories, 300 over. Protein 34 grams, carbs 81 grams, fat 31 grams.",
    );
    expect(bar_summary(150, null, macro_legend(extra_totals([none]), 150))).toBe(
      "150 calories. Protein not known, carbs not known, fat not known, other 150 calories from other or unknown sources.",
    );
  });
});

describe("alcohol in the bar", () => {
  const none = { protein_g: null, fiber_g: null, fruit_veg_servings: null };
  it("takes what's left after the macros, never more, and the rest stays Other", () => {
    expect(entry_macro_calories(174, { ...none, carbs_g: 12 }, 131)).toEqual({ protein: 0, carbs: 48, fat: 0, alcohol: 126, other: 0 });
    expect(entry_macro_calories(200, { ...none, carbs_g: 10 }, 100)).toEqual({ protein: 0, carbs: 40, fat: 0, alcohol: 100, other: 60 });
  });
  it("gets its own section, legend item and spoken words", () => {
    const bar = macro_sections([{ calories: 200, extras: { ...none, carbs_g: 10 }, alcohol_calories: 100 }], 2000);
    expect(bar.sections.map((s) => [s.key, s.calories])).toEqual([
      ["carbs", 40],
      ["alcohol", 100],
      ["other", 60],
    ]);
    const legend = macro_legend(extra_totals([{ ...none, carbs_g: 10 }]), 60, true, 100);
    expect(legend.map((item) => `${item.label} ${item.value}`)).toEqual([
      "Protein —",
      "Carbs 10 g",
      "Fat —",
      "Alcohol 100 cal",
      "Other 60 cal",
    ]);
    expect(bar_summary(200, 2000, legend)).toBe(
      "200 of 2,000 calories. Protein not known, carbs 10 grams, fat not known, alcohol 100 calories from alcohol, other 60 calories from other or unknown sources.",
    );
  });
  it("is left out with calories hidden", () => {
    expect(macro_legend(extra_totals([none]), 60, false, 100).map((item) => item.key)).toEqual(["protein", "carbs", "fat"]);
  });
});

describe("the macro colors", () => {
  const themes = { light: LIGHT_COLORS, dark: DARK_COLORS };
  for (const [name, colors] of Object.entries(themes)) {
    const bar = [colors.macro_protein, colors.macro_carbs, colors.macro_fat, colors.macro_alcohol, colors.macro_other];
    const dots = [...bar, colors.macro_sugar];
    it(`in ${name}, every bar section and dot has at least 3:1 contrast with the card and the empty track`, () => {
      for (const color of dots) {
        expect(contrast_ratio(color, colors.surface), color).toBeGreaterThanOrEqual(3);
        expect(contrast_ratio(color, colors.raised), color).toBeGreaterThanOrEqual(3);
      }
    });
    it(`in ${name}, the bar's sections look different with normal vision, protanopia and deuteranopia`, () => {
      for (const vision of VISIONS)
        for (let i = 0; i < bar.length; i++)
          for (let j = i + 1; j < bar.length; j++)
            expect(color_difference(bar[i], bar[j], vision), `${vision}: ${bar[i]} / ${bar[j]}`).toBeGreaterThanOrEqual(15);
    });
    it(`in ${name}, sugar's dot is clearly a color of its own (always shown with its name)`, () => {
      for (const vision of VISIONS)
        for (const other of bar)
          expect(color_difference(colors.macro_sugar, other, vision), `${vision}: ${other}`).toBeGreaterThanOrEqual(10);
    });
  }
  it("never uses the accent for a macro", () => {
    for (const colors of [LIGHT_COLORS, DARK_COLORS])
      for (const key of ["macro_protein", "macro_carbs", "macro_fat", "macro_sugar", "macro_alcohol", "macro_other"] as const)
        expect(colors[key]).not.toBe(colors.accent);
  });
});
