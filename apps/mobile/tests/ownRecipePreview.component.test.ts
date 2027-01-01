// The small cover in Meal plan and on Pantry's matches: someone's own recipe shows their photo, or the recipe journal
// with its name; the app's own dishes and recipes made with AI keep their own covers.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { Candidate } from "../src/planner/pantryMatch";
import type { Recipe, SavedRecipe } from "../src/recipes/types";

type Instance = { type: unknown; props: Record<string, unknown>; findAllByProps: (p: Record<string, unknown>) => Instance[] };
type Rendered = { root: Instance; update: (node: ReactElement) => void; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock("react-native", () => ({ View: "View", Text: "Text", Image: "Image", StyleSheet: { create: (value: unknown) => value } }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
// eslint-disable-next-line @typescript-eslint/naming-convention -- Expo API
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
vi.mock("../src/ui/theme", () => ({ fonts: {}, useTheme: () => ({ colors: {}, type: {} }) }));
vi.mock("../src/AppContext", () => ({ useApp: () => ({ api: { image_uri: (path: string | null) => path } }) }));
const { RecipePreview } = await import("../src/planner/RecipePreview");
const { COLLECTION } = await import("../src/recipes/collectionPhotos");

const recipe = (title: string) => ({ title, servings: 2, ingredients: [], steps: [] }) as unknown as Recipe;
const own = (title: string, photo_uri: string | null): SavedRecipe =>
  ({ id: "own1", kind: "meal", recipe: recipe(title), photo_uri, mine: true }) as SavedRecipe;
let tree: Rendered | undefined;
const show = (candidate: Candidate, saved: SavedRecipe[], width = 64, height = 64) =>
  act(async () => {
    const node = createElement(RecipePreview, { candidate, saved, width, height });
    if (tree) tree.update(node);
    else tree = create(node);
  });
const engraved = () =>
  tree!.root.findAllByProps({ testID: "own-recipe-cover-name" }).map((node) => String(node.props.children).replace(/\n/g, " "));
const icons = () => tree!.root.findAllByProps({ testID: "recipe-cover-icon" }).length;
const images = () => tree!.root.findAllByProps({ resizeMode: "cover" }).filter((node) => node.type === "Image").length;
const photo = (uri: string) =>
  tree!.root.findAllByProps({ resizeMode: "cover" }).find((node) => (node.props.source as { uri?: string })?.uri === uri);
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
});

it("shows the journal for a personal recipe in Meal plan and Pantry, its photo once added, and the journal again once removed", async () => {
  const dish = COLLECTION.find((item) => item.kind === "meal")!;
  // Named like a dish in the library, which must not lend it its photo.
  const mine: Candidate = { kind: "meal", recipe: recipe(dish.name), mine: true, saved_id: "own1" };
  const first = "file:///kept/first.jpg";
  const second = "file:///kept/second.jpg";
  for (const [width, height] of [
    [64, 64],
    [212, 120],
  ]) {
    await show(mine, [own(dish.name, null)], width, height);
    expect(engraved()).toEqual([dish.name]);
    expect(icons()).toBe(0);
    // The journal is the only picture: every bundled photo is the same stand-in here, so they are counted.
    expect(images()).toBe(1);
  }
  await show(mine, [own(dish.name, first)]);
  expect(photo(first)).toBeTruthy();
  expect(engraved()).toEqual([]);
  // The file is gone from the phone: the journal, not a blank tile. A new photo is tried again.
  await act(async () => (photo(first)!.props.onError as () => void)());
  expect(engraved()).toEqual([dish.name]);
  await show(mine, [own(dish.name, second)]);
  expect(photo(second)).toBeTruthy();
  expect(engraved()).toEqual([]);
  await show(mine, [own(dish.name, null)]);
  expect(engraved()).toEqual([dish.name]);
});

it("never puts the journal on the app's own dishes or on a recipe made with AI", async () => {
  const dish = COLLECTION.find((item) => item.kind === "meal")!;
  await show({ kind: "meal", recipe: recipe(dish.name), bundled_id: dish.id }, []);
  expect(images()).toBe(1);
  expect(icons()).toBe(0);
  expect(engraved()).toEqual([]);
  const made = { id: "ai1", kind: "meal", recipe: recipe("Invented Bake"), photo_uri: null, ai: true } as SavedRecipe;
  await show({ kind: "meal", recipe: made.recipe, saved_id: "ai1" }, [made]);
  expect(engraved()).toEqual([]);
  expect(icons()).toBeGreaterThan(0);
});
