// Recipe titles and headings in the serif font: whole words on a narrow card, and no letter cut off at any text size.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";
import recipes from "../src/recipes/collection.json";
import { compact_recipe_title } from "../src/recipes/compactRecipeTitle";
import { title_size } from "../src/ui/titleSize";

/** How wide the serif font draws these words at size 1, measured in the font file itself. */
const DRAWN: Record<string, number> = { Kaiserschmarrn: 7.94, Chrysanthemum: 8.19, "Shawarma-Spiced": 8.85, Snickerdoodles: 7.5 };
/** The room for words on the narrowest cards: Home's rows, and Explore's two columns. */
const ROOM = 124;

it("keeps Kaiserschmarrn, and every other long word, whole on a narrow card", () => {
  for (const [word, width] of Object.entries(DRAWN)) {
    const size = title_size(word, ROOM, 1);
    expect(size * width, word).toBeLessThanOrEqual(ROOM);
    expect(size, word).toBeGreaterThanOrEqual(12);
  }
  expect(title_size("Kaiserschmarrn", ROOM, 1)).toBeLessThan(16);
  // With the largest text it is still one line, and never smaller than 12 as the eye sees it.
  expect(title_size("Kaiserschmarrn", ROOM, 2) * 2 * DRAWN.Kaiserschmarrn).toBeLessThanOrEqual(ROOM);
  expect(title_size("Kaiserschmarrn", ROOM, 2) * 2).toBeGreaterThanOrEqual(12);
});

it("leaves titles whose words fit at the usual size, and still growing with the phone's text", () => {
  for (const scale of [1, 1.3]) expect(title_size("Fish Tacos with Lime", ROOM, scale)).toBe(16);
  const titles = Object.values(recipes as unknown as Record<string, { title: string }>).map(
    ({ title }) => compact_recipe_title(title).name,
  );
  const smaller = titles.filter((title) => title_size(title, ROOM, 1) < 16);
  expect(smaller).toContain("Kaiserschmarrn");
  expect(smaller.length / titles.length).toBeLessThan(0.08);
});

it("never gives the serif font a fixed line height, which cuts g, p and y at the largest text", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(path) ? [path] : [];
    });
  const src = join(__dirname, "../src");
  const off = files(src).flatMap((path) =>
    [...readFileSync(path, "utf8").matchAll(/\{[^{}]*(?:\.\.\.serif|fonts\.display\b)[^{}]*\}/g)]
      .filter((found) => /lineHeight/.test(found[0]))
      .map((found) => `${relative(src, path)}: ${found[0].replace(/\s+/g, " ")}`),
  );
  expect(off).toEqual([]);
});
