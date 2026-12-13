// One recipe card everywhere (C1-C4, 2026-12-13): the photo fills the card, the title (two lines at most) and one
// detail line sit in white on a dark shade at the bottom, badges are small dark pills on the photo's top-left corner
// (no strip under the photo), a recipe without a photo shows the app's art with the same words, and screen readers
// still hear everything.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { contrast_ratio } from "../src/ui/contrast";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
  findAllByProps: (p: Record<string, unknown>) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({ font_scale: 1 }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Image: "Image",
  Pressable: "Pressable",
  StyleSheet: { create: (v: unknown) => v, absoluteFill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } },
  useWindowDimensions: () => ({ width: 400, height: 800, fontScale: mocks.font_scale }),
}));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("../src/ui/theme", () => ({ fonts: { display: "Display" }, useTheme: () => ({ colors: {}, type: {} }) }));
vi.mock("../src/ui/RecipeCover", () => ({ RecipeCover: (props: object) => createElement("RecipeCover", props) }));
const { PhotoCard, PHOTO_SHADE, PHOTO_TEXT, PHOTO_DETAIL } = await import("../src/ui/PhotoCard");

const flat = (style: unknown): Record<string, unknown> =>
  Array.isArray(style)
    ? Object.assign({}, ...style.map(flat))
    : typeof style === "function"
      ? flat((style as (s: { pressed: boolean }) => unknown)({ pressed: false }))
      : ((style as Record<string, unknown>) ?? {});
async function card(props: Partial<Parameters<typeof PhotoCard>[0]> = {}) {
  let tree!: Rendered;
  await act(async () => {
    tree = create(
      createElement(PhotoCard, {
        title: "Harissa Salmon with Cucumber Yogurt",
        kind: "meal",
        minutes: 30,
        photoUri: null,
        photoSource: 7,
        width: 150,
        height: 180,
        onPress: vi.fn(),
        ...props,
      }),
    );
  });
  return tree;
}
const by_id = (tree: Rendered, id: string) => tree.root.findAll((i) => i.props.testID === id && typeof i.type === "string");

describe("the recipe card", () => {
  it("C1: fills the card with the photo and writes a two-line title and one detail line in white over a dark shade", async () => {
    const tree = await card({ details: ["294 cal"] });
    const [photo] = by_id(tree, "photo-card-photo");
    expect(flat(photo.props.style)).toMatchObject({ position: "absolute", top: 0, bottom: 0 });
    const [footer] = by_id(tree, "photo-card-footer");
    expect(flat(footer.props.style).backgroundColor).toBe(`rgba(0, 0, 0, ${PHOTO_SHADE})`);
    const [title, detail] = footer.findAll((i) => i.type === "Text");
    expect(title.props.children).toBe("Harissa Salmon with Cucumber Yogurt");
    expect(title.props.numberOfLines).toBe(2);
    expect(flat(title.props.style).color).toBe(PHOTO_TEXT);
    expect(detail.props.children).toBe("30 min · 294 cal");
    expect(detail.props.numberOfLines).toBe(1);
    // A soft fade into the shade above the words.
    expect(tree.root.findAll((i) => i.props.testID === "photo-card-fade")).toHaveLength(1);
  });

  it("C1: keeps the words at 4.5:1 or more on any photo, even a white one", () => {
    // The worst case is a white photo under the shade.
    const under = Math.round(255 * (1 - PHOTO_SHADE));
    const hex = `#${under.toString(16).padStart(2, "0").repeat(3)}`;
    expect(contrast_ratio(PHOTO_TEXT, hex)).toBeGreaterThanOrEqual(4.5);
    expect(contrast_ratio(PHOTO_DETAIL, hex)).toBeGreaterThanOrEqual(4.5);
  });

  it("C1: lets the title wrap at large text sizes instead of cutting it off", async () => {
    mocks.font_scale = 2;
    const tree = await card();
    const [title] = by_id(tree, "photo-card-footer")[0].findAll((i) => i.type === "Text");
    expect(title.props.numberOfLines).toBeUndefined();
    mocks.font_scale = 1;
  });

  it("C2: puts badges on the photo's top-left corner as small dark pills, with no strip under the photo", async () => {
    const tree = await card({ badges: ["healthy-choice", "alcohol-free"] as never });
    const [badges] = by_id(tree, "card-badges");
    // Without a bookmark the pills may use the card's width; with one they stop short of it.
    expect(flat(badges.props.style)).toMatchObject({ position: "absolute", top: 8, left: 8, right: 8 });
    const pills = by_id(tree, "card-badge");
    expect(pills).toHaveLength(2);
    for (const pill of pills) {
      expect(flat(pill.props.style).backgroundColor).toBe(`rgba(0, 0, 0, ${PHOTO_SHADE})`);
      expect(flat(pill.findAll((i) => i.type === "Text")[0].props.style).color).toBe(PHOTO_TEXT);
    }
    // Badges are part of the card's spoken label, not read twice.
    expect(badges.props.accessibilityElementsHidden).toBe(true);
    const marked = await card({ badges: ["healthy-choice"] as never, children: createElement("View", { testID: "bookmark" }) });
    expect(flat(by_id(marked, "card-badges")[0].props.style)).toMatchObject({ right: 52 });
    // Nothing below the photo: the card's only children in flow are the photo layer, the badges and the words.
    expect(JSON.stringify(tree.toJSON())).not.toContain("strip");
  });

  it("C2: joins the drinks and pantry tags to the detail line, and every card in a row is the same height", async () => {
    const plain = await card();
    const tagged = await card({ kind: "cocktail", minutes: 3, details: ["1.5 drinks", "2 of 4 ✓"], badges: ["alcohol-free"] as never });
    expect(by_id(tagged, "photo-card-detail")[0].props.children).toBe("3 min · 1.5 drinks · 2 of 4 ✓");
    const height = (tree: Rendered) => flat(by_id(tree, "photo-card")[0].props.style).minHeight;
    expect(height(tagged)).toBe(height(plain));
    expect(height(plain)).toBe(180);
  });

  it("C3: shows the app's art filling the card when there is no photo, with the title written once", async () => {
    const tree = await card({ photoSource: null, title: "Grandma's Stew", cover_id: "mine-1" });
    const [cover] = tree.root.findAll((i) => i.type === "RecipeCover");
    expect(cover.props).toMatchObject({ id: "mine-1", width: 150 });
    const texts = tree.root.findAll((i) => i.type === "Text").map((t) => t.props.children);
    expect(texts.filter((t) => t === "Grandma's Stew")).toHaveLength(1);
  });

  it("C4: says the title, kind, badges, time and calories, or the caller's whole label", async () => {
    const tree = await card({ badges: ["healthy-choice"] as never, details: ["294 cal"] });
    expect(by_id(tree, "photo-card")[0].props.accessibilityLabel).toBe(
      "Harissa Salmon with Cucumber Yogurt. Meal, healthy choice. 30 min, 294 calories.",
    );
    const own = await card({ spoken: "Gimlet, Drink, 3 min, alcohol-free version, have 2 of 4" });
    expect(by_id(own, "photo-card")[0].props.accessibilityLabel).toBe("Gimlet, Drink, 3 min, alcohol-free version, have 2 of 4");
  });

  it("is the card on Home, Explore, Saved, See all, search, pantry matches and Related", () => {
    const read = (path: string) => readFileSync(join(__dirname, "..", "src", path), "utf8");
    for (const path of ["explore/ExploreCard.tsx", "saved/SavedCard.tsx", "recipes/RelatedRecipes.tsx", "app/(tabs)/index.tsx"])
      expect(read(path), path).toContain("<PhotoCard");
    // The old strip of outlined badges under a photo is gone from every card.
    for (const path of ["explore/ExploreCard.tsx", "saved/SavedCard.tsx", "ui/PhotoCard.tsx"])
      expect(read(path), path).not.toContain("CardBadges");
  });
});
