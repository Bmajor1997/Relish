// Kitchen's Saved: the folder button on each card (the visible twin of holding a card), which follows Premium (the
// paywall for a free account), and loading, empty and "couldn't load" told apart, with Try again.
import { createRequire } from "node:module";
import { createElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import type { SavedRecipe } from "../src/recipes/types";

type Instance = { type: unknown; props: Record<string, unknown>; findAllByProps: (p: Record<string, unknown>) => Instance[] };
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  set_folder: vi.fn(),
  push: vi.fn(),
  navigate: vi.fn(),
  premium: true as boolean | undefined,
}));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return { useFocusEffect: (fn: () => void) => useEffect(fn, [fn]), router: { push: mocks.push, navigate: mocks.navigate } };
});
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("react-native", async () => {
  const { createElement: h } = await import("react");
  // FlatList's own prop names, read through a plain record.
  type ListProps = Record<string, unknown> & { data: SavedRecipe[] };
  return {
    Modal: "Modal",
    Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
    ScrollView: "ScrollView",
    View: "View",
    Text: "Text",
    Pressable: "Pressable",
    TextInput: "TextInput",
    Image: "Image",
    ActivityIndicator: "Spinner",
    Share: { share: vi.fn() },
    StyleSheet: { create: (v: unknown) => v, absoluteFill: {} },
    useWindowDimensions: () => ({ width: 320, height: 568 }),
    FlatList: (p: ListProps) => {
      const render_item = p["renderItem"] as (x: { item: SavedRecipe }) => ReactNode;
      const header = p["ListHeaderComponent"] as ReactNode;
      const empty = p["ListEmptyComponent"] as ReactNode;
      return h("List", null, header, p.data.length ? p.data.map((item) => render_item({ item })) : empty);
    },
  };
});
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: {}, type: {} }),
  useThemedStyles: (f: (c: object) => unknown) => f({}),
  fonts: {},
  Button: (props: { label: string }) => createElement("Button", props),
  Notice: (props: { children: string }) => createElement("Notice", null, props.children),
  Chip: (props: { label: string }) => createElement("Chip", props),
}));
vi.mock("../src/camera/CameraProvider", () => ({ useCamera: () => ({ open_camera: vi.fn() }) }));
vi.mock("../src/paywall/usePremium", () => ({
  usePremium: () => ({
    premium: mocks.premium,
    require_premium: async (reason: string) => {
      if (mocks.premium) return true;
      mocks.push({ pathname: "/upgrade", params: { reason } });
      return false;
    },
  }),
}));
// The bundled library (expo-asset) isn't needed: these recipes are all the account's own.
vi.mock("../src/recipes/bundled", () => ({
  bundled_photo_uri: async () => null,
  bundled_recipe: () => null,
  find_bundled_dish: () => null,
}));
vi.mock("../src/saved/FolderSheet", () => ({ FolderSheet: (props: { title: string }) => createElement("FolderSheet", props) }));
// The same objects every render, as the app's context gives them.
const app = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("../src/AppContext", () => ({ useApp: () => app.value }));
app.value = {
  saved: { list: mocks.list, set_folder: mocks.set_folder },
  saved_sync: null,
  api: { image_uri: (p: string) => p },
  set_current: vi.fn(),
};
const { SavedView } = await import("../src/saved/SavedView");

const recipe = (title: string, folder?: string): SavedRecipe =>
  ({
    id: title,
    kind: "meal",
    folder,
    saved_at: "2026-11-30T00:00:00.000Z",
    recipe: {
      title,
      description: "",
      servings: 2,
      prep_minutes: 5,
      cook_minutes: 10,
      ingredients: [],
      steps: ["Cook."],
      allergens: [],
      cocktail: null,
      note: "",
    },
  }) as unknown as SavedRecipe;

let tree: Rendered;
const shown = () => JSON.stringify(tree.toJSON());
const control = (label: string) => tree.root.findAllByProps({ accessibilityLabel: label }).find((n) => typeof n.type === "string");
const press = async (target: Instance | undefined) => {
  if (!target) throw new Error(`No control in ${shown()}`);
  await act(async () => {
    await (target.props.onPress as () => Promise<void> | void)();
  });
};
const render = async () =>
  act(async () => {
    tree = create(createElement(SavedView));
  });
beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockReset();
  mocks.set_folder.mockReset().mockResolvedValue(undefined);
  mocks.premium = true;
});

it("shows a folder button on every card that opens Move to folder, as holding the card does", async () => {
  mocks.list.mockResolvedValue([recipe("Curry"), recipe("Gimlet", "Weekend")]);
  await render();
  const button = control("Move Curry to a folder");
  expect(button?.props.accessibilityRole).toBe("button");
  expect(control("Move Gimlet from Weekend to another folder")).toBeTruthy();
  await press(button);
  expect(tree.root.findAllByProps({ title: "Curry" }).some((n) => n.type === "FolderSheet" || typeof n.type === "function")).toBe(true);
  // Holding the card still works the same way.
  await act(async () => tree.unmount());
  await render();
  const card = tree.root.findAllByProps({ accessibilityHint: "Hold to move it to a folder" }).find((n) => typeof n.type === "string")!;
  await act(async () => (card.props.onLongPress as () => void)());
  expect(tree.root.findAllByProps({ title: "Curry" }).length).toBeGreaterThan(0);
});

it("keeps folders part of Premium: a free account's folder button opens the paywall, not the sheet", async () => {
  mocks.premium = false;
  mocks.list.mockResolvedValue([recipe("Curry")]);
  await render();
  const button = control("Move Curry to a folder");
  expect(button?.props.accessibilityHint).toBe("Folders are part of Premium");
  await press(button);
  expect(mocks.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "folders" } });
  expect(JSON.stringify(tree.toJSON())).not.toContain("Move to folder");
  expect(tree.root.findAllByProps({ current: null })).toHaveLength(0);
});

it("tells loading, empty and couldn't-load apart, and Try again loads the recipes", async () => {
  let finish: (list: SavedRecipe[]) => void = () => undefined;
  mocks.list.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  await render();
  expect(tree.root.findAllByProps({ accessibilityLabel: "Loading your saved recipes" }).length).toBeGreaterThan(0);
  expect(shown()).not.toContain("No saved recipes yet");
  await act(async () => finish([]));
  expect(shown()).toContain("No saved recipes yet");
  await press(tree.root.findAllByProps({ label: "Browse recipes" })[0]);
  expect(mocks.navigate).toHaveBeenCalledWith({ pathname: "/explore", params: { open: expect.any(String) } });

  mocks.list.mockRejectedValueOnce(new Error("disk")).mockResolvedValue([recipe("Curry")]);
  await act(async () => tree.unmount());
  await render();
  expect(shown()).toContain("Couldn't load your saved recipes");
  expect(shown()).toContain("haven't been changed or removed");
  expect(shown()).not.toContain("No saved recipes yet");
  expect(mocks.set_folder).not.toHaveBeenCalled();
  await press(tree.root.findAllByProps({ label: "Try again" })[0]);
  expect(shown()).not.toContain("Couldn't load");
  expect(control("Move Curry to a folder")).toBeTruthy();
});

it("keeps the recipes on screen when a later refresh fails, with Try again", async () => {
  mocks.list
    .mockResolvedValueOnce([recipe("Curry")])
    .mockRejectedValueOnce(new Error("disk"))
    .mockResolvedValue([recipe("Curry")]);
  await render();
  await press(control("Kitchen actions and help"));
  expect(shown()).toContain("Tap the folder on a recipe, or hold it");
  await press(control("Close sheet"));
  // Moving reloads Saved; that reload fails.
  await press(control("Move Curry to a folder"));
  const sheet = tree.root.findAllByProps({ title: "Curry" }).find((n) => typeof n.props.on_choose === "function")!;
  await act(async () => (sheet.props.on_choose as (f: string) => void)("Weeknight"));
  await act(async () => new Promise((r) => setTimeout(r, 0)));
  expect(mocks.set_folder).toHaveBeenCalledWith("Curry", "Weeknight");
  expect(shown()).toContain("Couldn't refresh your saved recipes");
  expect(control("Move Curry to a folder")).toBeTruthy();
  expect(shown()).not.toContain("No saved recipes match");
  await press(tree.root.findAllByProps({ label: "Try again" })[0]);
  expect(shown()).not.toContain("Couldn't refresh");
});

it("offers Add your own and a My Recipes filter that shows only the person's own recipes", async () => {
  mocks.list.mockResolvedValue([recipe("Curry"), { ...recipe("Nana's Stew"), mine: true }]);
  await render();
  await press(control("Kitchen actions and help"));
  await press(control("Add your own recipe"));
  expect(mocks.push).toHaveBeenCalledWith("/my-recipe");
  const chip = tree.root.findAllByProps({ accessibilityLabel: "My Recipes, tab, 4 of 4" })[0];
  await press(chip);
  expect(shown()).toContain("Nana's Stew");
  expect(shown()).not.toContain('"Curry"');

  // With none of their own yet, the filter says how to add one.
  mocks.list.mockResolvedValue([recipe("Curry")]);
  await act(async () => tree.unmount());
  await render();
  await press(tree.root.findAllByProps({ accessibilityLabel: "My Recipes, tab, 4 of 4" })[0]);
  expect(shown()).toContain("Recipes you add yourself show here");
  await press(tree.root.findAllByProps({ title: "Add your own recipe" })[0]);
  expect(mocks.push).toHaveBeenLastCalledWith("/my-recipe");
});

it("shows no time on a personal recipe whose times were left blank, and never calls it no cooking", async () => {
  const blank = recipe("My Stew");
  mocks.list.mockResolvedValue([{ ...blank, mine: true, recipe: { ...blank.recipe, prep_minutes: 0, cook_minutes: 0, wait_minutes: 0 } }]);
  await render();
  expect(shown()).toContain("My Stew");
  expect(shown()).not.toContain("No cooking");
  // Nor an empty pause where the time would be, for a screen reader.
  expect(shown()).not.toMatch(/\. \.|\.\.|, ,| · "/);
});

it("uses the personal cover as a fallback after trying the user's own photo", async () => {
  const uri = "file:///kept/personal.jpg";
  mocks.list.mockResolvedValue([
    recipe("Curry"),
    { ...recipe("My Stew"), mine: true, photo_uri: null },
    { ...recipe("Test Hake Stew"), mine: true, photo_uri: uri },
  ]);
  await render();
  const names = () =>
    tree.root.findAllByProps({ testID: "own-recipe-cover-name" }).map((node) => String(node.props.children).replace(/\n/g, " "));
  expect(names()).toEqual(["My Stew"]);
  expect(tree.root.findAllByProps({ testID: "recipe-cover-icon" }).length).toBeGreaterThan(0);

  const photo = tree.root.findAllByProps({ resizeMode: "cover" }).find((node) => (node.props.source as { uri?: string })?.uri === uri);
  expect(photo).toBeTruthy();
  await act(async () => (photo!.props.onError as () => void)());
  expect(names()).toEqual(["My Stew", "Test Hake Stew"]);
  expect(tree.root.findAllByProps({ testID: "recipe-cover-icon" }).length).toBeGreaterThan(0);
});
