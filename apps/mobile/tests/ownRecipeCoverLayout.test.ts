import { describe, expect, it } from "vitest";
import collection from "../src/recipes/collection.json";
import { COVER_PHOTO, ENGRAVING, LINE_HEIGHT, engraved_name, engraving_layout, text_width } from "../src/saved/ownRecipeCoverLayout";

const plain = (title: string) => engraved_name(title).lines.join(" ");

function expect_fits(title: string) {
  const { lines, font_size } = engraved_name(title);
  for (const line of lines) expect(text_width(line, font_size), title).toBeLessThanOrEqual(ENGRAVING.width);
  expect(lines.length * font_size * LINE_HEIGHT, title).toBeLessThanOrEqual(ENGRAVING.height);
}

describe("the name engraved on the recipe journal", () => {
  it("says My Recipe, on one line, until there is a name", () => {
    expect(engraved_name("").lines).toEqual(["My Recipe"]);
    expect(engraved_name("   ").lines).toEqual(["My Recipe"]);
  });

  it("keeps every word of real recipe names and fits them on the leather", () => {
    const titles = Object.values(collection as Record<string, { title: string }>).map((recipe) => recipe.title);
    expect(titles.length).toBeGreaterThan(500);
    for (const title of titles) {
      expect(plain(title)).toBe(title.normalize("NFC"));
      expect_fits(title);
    }
  });

  it("fits the longest name the form allows, in any script", () => {
    const long = "Slow Roasted Tomato and Garlic Soup with Grilled Cheese Croutons and Fresh Basil Oil for Sunday Lunch";
    expect(plain(long)).toBe(long);
    for (const title of [long, "M".repeat(100), "お母さんの特製カレーライス", "Бабушкин борщ со сметаной", "🍲".repeat(50)])
      expect_fits(title);
    expect(plain("M".repeat(100))).toMatch(/^M+…$/);
  });

  it("makes a long name smaller than a short one", () => {
    expect(engraved_name("Grandma's Sunday Chicken and Dumplings").font_size).toBeLessThan(engraved_name("Chili").font_size);
  });

  it.each([
    ["the photo box when typing a recipe", 96, 96],
    ["a Home card", 160, 200],
    ["the recipe screen on a phone", 412, 384],
    ["the recipe screen on a tablet", 800, 400],
  ])("is centered under the hat, whatever its length, on %s", (_where, width, height) => {
    const scale = Math.max(width / COVER_PHOTO.width, height / COVER_PHOTO.height);
    const tilt = (ENGRAVING.tilt * Math.PI) / 180;
    const line_counts = new Set<number>();
    for (const title of [
      "",
      "Chili",
      "Test Hake Stew",
      "Grandma's Sunday Chicken and Dumplings",
      "Slow Roasted Tomato and Garlic Soup with Grilled Cheese Croutons",
    ]) {
      const name = engraving_layout(title, width, height);
      line_counts.add(name.lines);
      // The middle of the text, back in the photo's pixels, measured from the middle of the hat's lower edge.
      const x = (name.left + name.width / 2 + (COVER_PHOTO.width * scale - width) / 2) / scale - ENGRAVING.hat_x;
      const y = (name.top + (name.lines * name.line_height) / 2 + (COVER_PHOTO.height * scale - height) / 2) / scale - ENGRAVING.hat_y;
      // Along the book's lines it is level with the hat; down the book it is below it.
      expect(x * Math.cos(tilt) + y * Math.sin(tilt), title).toBeCloseTo(0);
      expect(y * Math.cos(tilt) - x * Math.sin(tilt), title).toBeGreaterThan(0);
    }
    expect(line_counts.size).toBeGreaterThan(2);
  });
});
