// Relish's own Highlights icons (a water glass, an apple and a carrot, plus a fork and knife for typed foods), each on a
// soft circle of its color; the Wrap's Highlights tiles use them in place of stock icons; and "What you had this week"
// is a two-column grid of equal tiles, six at most.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { contrast_ratio } from "../src/ui/contrast";
import { DARK_COLORS, LIGHT_COLORS } from "../src/ui/palette";
import {
  ForkKnifeIcon,
  FruitIcon,
  highlight_colors,
  HIGHLIGHT_DARK,
  HIGHLIGHT_LIGHT,
  TintedIcon,
  VegetableIcon,
  WaterGlassIcon,
} from "../src/ui/icons";
import type { SundayWrap } from "../src/log/sundayWrap";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  children: (Instance | string)[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const screen = vi.hoisted(() => ({ width: 400, font_scale: 1 }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  ScrollView: "ScrollView",
  StyleSheet: { create: (v: unknown) => v, absoluteFill: {} },
  useWindowDimensions: () => ({ width: screen.width, height: 800, fontScale: screen.font_scale }),
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("../src/ui/RecipeCover", () => ({ RecipeCover: "RecipeCover" }));
vi.mock("../src/recipes/dishById", () => ({ dish_by_id: () => undefined }));
vi.mock("../src/ui/theme", () => ({ fonts: {} }));

const { HighlightTiles, RecipeGallery, capitalize_first, GALLERY_GAP, WRAP_PAGE_PADDING } = await import("../src/home/WrapVisuals");

async function render(node: ReactElement) {
  let tree!: Rendered;
  await act(async () => {
    tree = create(node);
  });
  return tree;
}

const flat = (style: unknown): Record<string, unknown> =>
  Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : ((style ?? {}) as Record<string, unknown>);
const text_of = (node: Instance): string => node.children.map((c) => (typeof c === "string" ? c : text_of(c))).join("");

describe("the icon set", () => {
  it.each([
    ["WaterGlassIcon", WaterGlassIcon],
    ["FruitIcon", FruitIcon],
    ["VegetableIcon", VegetableIcon],
    ["ForkKnifeIcon", ForkKnifeIcon],
  ])("%s draws an Svg at the given size and color, on the shared 24-point grid and stroke", async (_name, Icon) => {
    for (const size of [16, 20, 24]) {
      const tree = await render(createElement(Icon, { size, color: "#4FB3FF" }));
      const svg = tree.root.findAll((i) => i.type === "Svg")[0];
      expect(svg.props).toMatchObject({ width: size, height: size, viewBox: "0 0 24 24", accessible: false });
      const paths = tree.root.findAll((i) => i.type === "Path");
      expect(paths.length).toBeGreaterThanOrEqual(2);
      // Simple shapes: a few strokes each, never clip-art detail.
      expect(paths.length).toBeLessThanOrEqual(4);
      for (const path of paths) {
        expect(path.props).toMatchObject({ stroke: "#4FB3FF", strokeWidth: 1.75, strokeLinecap: "round", strokeLinejoin: "round" });
      }
      tree.unmount();
    }
  });

  it("puts an icon at 20 points on a 32-point circle of its color at about 18% opacity", async () => {
    const tree = await render(createElement(TintedIcon, { icon: FruitIcon, color: "#F9BA56" }));
    const circle = tree.root.findAll((i) => i.type === "View")[0];
    expect(circle.props.style).toMatchObject({ width: 32, height: 32, borderRadius: 16, backgroundColor: "#F9BA562E" });
    expect(circle.props.accessible).toBe(false);
    expect(tree.root.findAll((i) => i.type === "Svg")[0].props.width).toBe(20);
    tree.unmount();
  });

  it("keeps every highlight color at 3:1 or better on the Wrap and on the dark and light themes' cards", () => {
    const wrap_tile = "#232324"; // the Wrap's tile, white at about 9% over its near-black page
    for (const color of Object.values(HIGHLIGHT_DARK)) {
      for (const surface of [wrap_tile, DARK_COLORS.surface, DARK_COLORS.background]) {
        expect(contrast_ratio(color, surface)).toBeGreaterThanOrEqual(3);
      }
    }
    for (const color of Object.values(HIGHLIGHT_LIGHT)) {
      for (const surface of [LIGHT_COLORS.surface, LIGHT_COLORS.background]) {
        expect(contrast_ratio(color, surface)).toBeGreaterThanOrEqual(3);
      }
    }
    expect(HIGHLIGHT_DARK).toEqual({ water: "#4FB3FF", fruit: "#F9BA56", vegetables: "#7BD88F" });
    expect(highlight_colors(LIGHT_COLORS.surface)).toBe(HIGHLIGHT_LIGHT);
    expect(highlight_colors(DARK_COLORS.surface)).toBe(HIGHLIGHT_DARK);
    expect(highlight_colors(undefined)).toBe(HIGHLIGHT_DARK);
  });
});

const WRAP = { water_fl_oz: 48, fruit: 3, fruit_partial: false, veg: 2.5, veg_partial: true } as unknown as SundayWrap;

it("the Highlights tiles show the glass, apple and carrot in water blue, amber and green, and read their own labels", async () => {
  const tree = await render(createElement(HighlightTiles, { wrap: WRAP, progress: 1 }));
  expect(tree.root.findAll((i) => i.type === "Icon")).toHaveLength(0);
  const expected = [
    ["Water", WaterGlassIcon, "#4FB3FF", "Water, 48 fl oz"],
    ["Fruit", FruitIcon, "#F9BA56", "Fruit, 3 servings"],
    ["Vegetables", VegetableIcon, "#7BD88F", "Vegetables, at least 2.5 servings"],
  ] as const;
  for (const [label, icon, color, spoken] of expected) {
    const badge = tree.root.findAll((i) => i.type === TintedIcon && i.props.testID === `highlight-icon-${label}`)[0];
    expect(badge.props.icon).toBe(icon);
    expect(badge.props.color).toBe(color);
    expect(tree.root.findAll((i) => i.props.accessibilityLabel === spoken)).toHaveLength(1);
  }
  tree.unmount();
});

describe("What you had this week", () => {
  const recipe = (title: string) => ({ title, id: `id-${title}`, kind: "meal" as const });
  const tiles = (tree: Rendered) => tree.root.findAll((i) => i.type === "View" && i.props.testID === "wrap-gallery-tile");

  it("makes every tile the same size, half the page less the gap, whatever the name's length", async () => {
    const long = "a glass of orange juice and an apple with a slice of buttered toast";
    const tree = await render(createElement(RecipeGallery, { recipes: [recipe("Shakshuka")], foods: ["eggs", long] }));
    const sizes = tiles(tree).map((tile) => {
      const style = flat(tile.props.style);
      return { width: style.width, height: style.height };
    });
    expect(sizes).toHaveLength(3);
    expect(new Set(sizes.map((size) => JSON.stringify(size))).size).toBe(1);
    expect(sizes[0].width).toBe(Math.floor((400 - WRAP_PAGE_PADDING * 2 - GALLERY_GAP) / 2));
    expect(flat(tree.root.findAll((i) => i.props.testID === "wrap-gallery")[0].props.style)).toMatchObject({
      flexDirection: "row",
      flexWrap: "wrap",
    });
    // Every name stops at two lines with "…"; the tile reads the whole name.
    for (const title of tree.root.findAll((i) => i.type === "Text" && i.props.numberOfLines !== undefined)) {
      expect(title.props.numberOfLines).toBe(2);
      expect(title.props.ellipsizeMode).toBe("tail");
    }
    expect(tiles(tree)[2].props.accessibilityLabel).toBe("A glass of orange juice and an apple with a slice of buttered toast");
    tree.unmount();
  });

  it("gives larger text room for two lines while keeping the tiles equal", async () => {
    screen.font_scale = 1.5;
    const tree = await render(createElement(RecipeGallery, { recipes: [], foods: ["toast", "a very long typed breakfast name"] }));
    const heights = tiles(tree).map((tile) => flat(tile.props.style).height as number);
    expect(heights[0]).toBe(heights[1]);
    expect(heights[0]).toBe(8 * 2 + 72 + 8 + 60);
    screen.font_scale = 1;
    tree.unmount();
  });

  it("shows the photo for Relish recipes and a fork and knife or a glass for typed entries, in the same spot", async () => {
    const tree = await render(createElement(RecipeGallery, { recipes: [recipe("Negroni")], foods: ["toast", "iced coffee"] }));
    const [photo, food, drink] = tiles(tree);
    expect(photo.findAll((i) => i.type === "RecipeCover")).toHaveLength(1);
    expect(food.findAll((i) => i.type === TintedIcon)[0].props.icon).toBe(ForkKnifeIcon);
    expect(drink.findAll((i) => i.type === TintedIcon)[0].props.icon).toBe(WaterGlassIcon);
    expect(text_of(food)).toBe("Toast");
    expect(food.props.accessibilityLabel).toBe("Toast");
    tree.unmount();
  });

  it("capitalizes the first letter of typed names only", () => {
    expect(capitalize_first("a glass of orange juice")).toBe("A glass of orange juice");
    expect(capitalize_first("  oatmeal with BERRIES")).toBe("Oatmeal with BERRIES");
    expect(capitalize_first("")).toBe("");
  });

  it("caps the grid at six tiles, the sixth reading +N more for the rest", async () => {
    const foods = ["toast", "eggs", "apple", "rice", "soup", "salad", "pasta", "tea"];
    const tree = await render(createElement(RecipeGallery, { recipes: [recipe("Shakshuka")], foods }));
    const all = tiles(tree);
    expect(all).toHaveLength(6);
    const more = all[5];
    expect(text_of(more)).toContain("+4 more");
    expect(more.props.accessibilityLabel).toBe("4 more");
    expect(flat(more.props.style)).toEqual(flat(all[0].props.style));
    tree.unmount();
    // Six or fewer: all of them, no "more" tile.
    const six = await render(createElement(RecipeGallery, { recipes: [], foods: foods.slice(0, 6) }));
    expect(tiles(six)).toHaveLength(6);
    expect(JSON.stringify(six.toJSON())).not.toContain("more");
    six.unmount();
  });
});
