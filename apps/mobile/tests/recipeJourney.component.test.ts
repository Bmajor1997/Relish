/* eslint-disable @typescript-eslint/naming-convention -- test renderer and Expo mocks keep their library names (findAll, fromModule, canGoBack) */
import { create_recipe_requests } from "../src/recipes/recipeRequests";
import { createRequire } from "node:module";
import { createElement, useEffect, useState, type ComponentType, type ReactNode, type ReactElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import RecipeScreen from "../src/app/recipe";
import { AppProvider, type CurrentRecipe } from "../src/AppContext";
import { create_shopping_list, shopping_label } from "../src/planner/shoppingList";
import type { Recipe } from "../src/recipes/types";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  findByProps: (props: Record<string, unknown>) => Instance;
  findAll: (test: (node: Instance) => boolean) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement, options?: { createNodeMock: (node: ReactElement) => unknown }) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const mocks = vi.hoisted(() => ({
  recipe: vi.fn(),
  addition: vi.fn(),
  allowance: vi.fn(),
  push: vi.fn(),
  screen_reader: vi.fn(),
  focus: vi.fn(),
}));
vi.mock("../src/AppContext", async () => {
  const { createContext: create_context, useContext } = await import("react");
  const Context = create_context<unknown>(null);
  return { AppProvider: Context.Provider, useApp: () => useContext(Context) };
});
const TestProvider = AppProvider as unknown as ComponentType<{ value: unknown; children?: ReactNode }>;
vi.mock("expo-router", () => ({
  useFocusEffect: (fn: () => () => void) => useEffect(fn, [fn]),
  router: { push: mocks.push, back: vi.fn() },
}));
vi.mock("expo-sharing", () => ({ shareAsync: vi.fn() }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("react-native", () => ({
  AccessibilityInfo: { isScreenReaderEnabled: mocks.screen_reader, sendAccessibilityEvent: mocks.focus },
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Image: "Image",
  TextInput: "TextInput",
  Modal: "Modal",
  ActivityIndicator: "Spinner",
  Alert: { alert: vi.fn() },
  Share: { share: vi.fn() },
  Platform: { OS: "android" },
  StyleSheet: { create: (value: unknown) => value, absoluteFill: {}, hairlineWidth: 1 },
  useWindowDimensions: () => ({ width: 400, height: 800 }),
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/camera/CameraProvider", () => ({ useCamera: () => ({ photosLeft: undefined }) }));
vi.mock("../src/onboarding/OnboardingProvider", () => ({ useOnboarding: () => ({ values: { diets: [] } }) }));
vi.mock("../src/settings/PreferencesProvider", () => ({ usePreferences: () => ({ busy: false, error: null, values: {} }) }));
vi.mock("../src/recipes/collectionPhotos", () => ({ COLLECTION: [] }));
vi.mock("../src/recipes/bundled", () => ({ bundled_recipe: () => null, bundled_version: () => null }));
vi.mock("../src/recipes/useDishImage", () => ({ useDishImage: () => ({ uri: null, pending: false }) }));
vi.mock("../src/recipes/RateRecipe", () => ({ RateRecipe: () => null }));
vi.mock("../src/recipes/ReportRecipe", () => ({ ReportRecipe: () => null }));
vi.mock("../src/tips/TipsProvider", () => ({ useTips: () => ({ is_due: () => false, mark_seen: vi.fn() }) }));
vi.mock("../src/review/useStoreReviewPrompt", () => ({ useStoreReviewPrompt: () => vi.fn() }));

const base: Recipe = {
  title: "Chickpea salad",
  description: "A salad",
  servings: 2,
  prep_minutes: 10,
  cook_minutes: 0,
  ingredients: [
    { amount: "1", unit: "can", item: "chickpeas" },
    { amount: "50", unit: "g", item: "feta" },
  ],
  steps: ["Toss."],
  allergens: ["milk"],
  cocktail: null,
  note: "",
};
let tree: Rendered | undefined;
let shopping: ReturnType<typeof create_shopping_list>;
const pantry = { list: vi.fn() };
function Harness() {
  const [current, set_current] = useState<CurrentRecipe>({
    status: "ready",
    recipe: base,
    kind: "meal",
    guesses: [{ name: base.title, confidence: "high", image: { status: "unavailable", url: null } }],
    selected: 0,
    image: { status: "unavailable", url: null },
    picked: true,
    localPhoto: "file:///regular-chickpea-salad.jpg",
    savedId: null,
  });
  const [recipe_requests] = useState(create_recipe_requests);
  const value = {
    recipe_requests,
    current,
    set_current: (next: CurrentRecipe | null) => {
      recipe_requests.invalidate();
      set_current(next!);
    },
    api: { recipe: mocks.recipe, recipe_addition: mocks.addition, allowance: mocks.allowance },
    saved: { list: async () => [] },
    ratings: {},
    shopping,
    pantry,
  };
  return createElement(TestProvider, { value }, createElement(RecipeScreen));
}
async function press(label: string) {
  await act(async () => {
    await (tree!.root.findByProps({ label }).props.onPress as () => Promise<void>)();
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  const data = new Map<string, string>();
  shopping = create_shopping_list(
    {
      getItem: async (key) => data.get(key) ?? null,
      setItem: async (key, value) => void data.set(key, value),
      removeItem: async (key) => void data.delete(key),
    },
    "alice",
  );
  pantry.list.mockResolvedValue([]);
  mocks.screen_reader.mockResolvedValue(false);
  mocks.allowance.mockResolvedValue({ premium: true });
  mocks.addition.mockResolvedValue({ ...base, title: "Salad with chicken", ingredients: [{ amount: "1", unit: "lb", item: "chicken" }] });
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});

it("keeps the meat addition and its undo action after a replacement fails, then replaces it successfully", async () => {
  await act(async () => {
    tree = create(createElement(Harness));
  });
  await press("Add meat or seafood");
  expect(JSON.stringify(tree!.toJSON())).toContain("Salad with chicken");
  mocks.recipe.mockRejectedValueOnce(new Error("offline"));
  await press("vegan");
  expect(JSON.stringify(tree!.toJSON())).toContain("Couldn't load that version");
  expect(JSON.stringify(tree!.toJSON())).not.toContain("Already ");
  await press("Back to original recipe");
  expect(JSON.stringify(tree!.toJSON())).toContain("Chickpea salad");
  expect(mocks.addition).toHaveBeenCalledTimes(1);
  await press("Add meat or seafood");
  mocks.recipe.mockResolvedValueOnce({ recipe: base, image: { status: "unavailable" } });
  await press("vegan");
  expect(JSON.stringify(tree!.toJSON())).not.toContain("Adds meat or seafood that goes well with this dish");
  expect(JSON.stringify(tree!.toJSON())).toContain("Chickpea salad");
});

it("routes a free account to Premium before spending a recipe request", async () => {
  mocks.allowance.mockResolvedValue({ premium: false });
  await act(async () => {
    tree = create(createElement(Harness));
  });
  await press("Add meat or seafood");
  expect(mocks.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "versions" } });
  expect(mocks.addition).not.toHaveBeenCalled();
});

it("labels a reused cover with the regular recipe after switching versions", async () => {
  await act(async () => {
    tree = create(createElement(Harness));
  });
  expect(tree!.root.findByProps({ accessibilityLabel: "Photo of Chickpea salad" })).toBeDefined();
  await press("Add meat or seafood");
  expect(tree!.root.findByProps({ accessibilityLabel: "Photo of Chickpea salad" })).toBeDefined();
  expect(JSON.stringify(tree!.toJSON())).toContain("Photo shows the regular recipe");
});

it("jumps from the summary to the recipe's existing allergens section", async () => {
  const scroll_to = vi.fn();
  await act(async () => {
    tree = create(createElement(Harness), {
      createNodeMock: (node) => (node.type === ("ScrollView" as unknown) ? { scrollTo: scroll_to } : null),
    });
  });
  const section = tree!.root.findByProps({ nativeID: "recipe-allergens" });
  (section.props.onLayout as (event: unknown) => void)({ nativeEvent: { layout: { y: 640 } } });
  const link = tree!.root.findByProps({ accessibilityLabel: "Allergens", accessibilityRole: "link" });
  await act(async () => (link.props.onPress as () => void)());
  expect(scroll_to).toHaveBeenCalledWith({ y: 550, animated: true });
  expect(JSON.stringify(tree!.toJSON())).toContain("Contains milk.");
});

it("scrolls directly and moves screen-reader focus to the allergens heading", async () => {
  const scroll_to = vi.fn();
  const heading = {};
  mocks.screen_reader.mockResolvedValue(true);
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
    callback();
    return 1;
  });
  await act(async () => {
    tree = create(createElement(Harness), {
      createNodeMock: (node) => {
        if (node.type === ("ScrollView" as unknown)) return { scrollTo: scroll_to };
        return (node.props as { children?: unknown }).children === "Allergens" ? heading : null;
      },
    });
  });
  const section = tree!.root.findByProps({ nativeID: "recipe-allergens" });
  (section.props.onLayout as (event: unknown) => void)({ nativeEvent: { layout: { y: 640 } } });
  const link = tree!.root.findByProps({ accessibilityLabel: "Allergens", accessibilityRole: "link" });
  await act(async () => (link.props.onPress as () => void)());
  expect(scroll_to).toHaveBeenCalledWith({ y: 550, animated: false });
  expect(mocks.focus).toHaveBeenCalledWith(heading, "focus");
});

// "Choose ingredients" (2026-12-05): the person picks what goes on the list; nothing changes until they confirm.
const text = () => JSON.stringify(tree!.toJSON());
async function open_choices() {
  await act(async () => {
    await (
      tree!.root.findByProps({ accessibilityLabel: "Choose ingredients for your shopping list" }).props.onPress as () => Promise<void>
    )();
  });
}
const row = (label: string) =>
  tree!.root.findAll((n) => n.props.accessibilityRole === "checkbox" && String(n.props.accessibilityLabel).startsWith(label))[0];
async function toggle(label: string) {
  await act(async () => (row(label).props.onPress as () => void)());
}
const checked = (label: string) => (row(label).props.accessibilityState as { checked: boolean }).checked;

it("opens with what's missing ticked, at the servings on screen, and adds only after confirming", async () => {
  pantry.list.mockResolvedValue([{ name: "chickpeas" }]);
  await act(async () => {
    tree = create(createElement(Harness));
  });
  await press("More servings");
  await open_choices();
  expect(checked("1 1/2 can chickpeas")).toBe(false);
  expect(row("1 1/2 can chickpeas").props.accessibilityLabel).toContain("In your Pantry (chickpeas)");
  expect(checked("75 g feta")).toBe(true);
  expect(await shopping.list()).toEqual([]);
  await press("Add 1 ingredient");
  expect((await shopping.list()).map(shopping_label)).toEqual(["75 g feta"]);
  expect(text()).toContain("Added 1 ingredient: feta.");
  // Audit finding 4: the recipe screen says what the Pantry left out.
  expect(text()).toContain("Left out because your Pantry has them: chickpeas.");
  await press_link("Open shopping list");
  expect(mocks.push).toHaveBeenCalledWith("/shopping");
});

async function press_link(label: string) {
  const link = tree!.root.findAll(
    (n) => n.props.accessibilityRole === "button" && (n.props.children as { props?: { children?: unknown } })?.props?.children === label,
  )[0];
  await act(async () => (link.props.onPress as () => void)());
}

it("never doubles an ingredient already added from this recipe, and asks to check its amount", async () => {
  await act(async () => {
    tree = create(createElement(Harness));
  });
  await open_choices();
  await press("Add 2 ingredients");
  await press("More servings");
  await open_choices();
  expect(checked("1 1/2 can chickpeas")).toBe(false);
  expect(row("75 g feta").props.accessibilityLabel).toContain("Already on your shopping list for this recipe");
  await toggle("75 g feta");
  await press("Add 1 ingredient");
  expect((await shopping.list()).map(shopping_label)).toEqual(["1 can chickpeas", "50 g feta"]);
  expect(text()).toContain("Already on your shopping list, so not added again: feta. Check the amounts for your servings.");
});

it("lets the person choose one, several or all, and Cancel leaves the list alone", async () => {
  pantry.list.mockResolvedValue([{ name: "chickpeas" }, { name: "feta" }]);
  await act(async () => {
    tree = create(createElement(Harness));
  });
  await open_choices();
  const confirm = tree!.root.findByProps({ label: "Choose ingredients to add" });
  expect(confirm.props.disabled).toBe(true);
  await press_link("Select all");
  expect(tree!.root.findByProps({ label: "Add 2 ingredients" })).toBeDefined();
  await press_link("Clear all");
  await toggle("1 can chickpeas");
  expect(tree!.root.findByProps({ label: "Add 1 ingredient" })).toBeDefined();
  await press("Cancel");
  expect(await shopping.list()).toEqual([]);
  expect(tree!.root.findAll((n) => n.type === ("Modal" as unknown))).toHaveLength(0);
});

it("uses the existing Premium gate before opening", async () => {
  mocks.allowance.mockResolvedValueOnce({ premium: false });
  await act(async () => {
    tree = create(createElement(Harness));
  });
  await open_choices();
  expect(mocks.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "planner" } });
  expect(tree!.root.findAll((n) => n.type === ("Modal" as unknown))).toHaveLength(0);
});

it("shows Try again when the Pantry can't be read, without touching the list", async () => {
  pantry.list.mockRejectedValueOnce(new Error("Couldn't read Pantry"));
  await act(async () => {
    tree = create(createElement(Harness));
  });
  await open_choices();
  expect(text()).toContain("Couldn't check your Pantry and shopping list. Please try again.");
  expect(await shopping.list()).toEqual([]);
  await press("Try again");
  await press("Add 2 ingredients");
  expect((await shopping.list()).map(shopping_label)).toEqual(["1 can chickpeas", "50 g feta"]);
});

it("adds once however fast the button is tapped, and keeps the choices to retry after a failed save", async () => {
  await act(async () => {
    tree = create(createElement(Harness));
  });
  await open_choices();
  const real = shopping.add_missing;
  const spy = vi.fn(real);
  shopping.add_missing = spy;
  await act(async () => {
    const confirm = tree!.root.findByProps({ label: "Add 2 ingredients" }).props.onPress as () => void;
    confirm();
    confirm();
    confirm();
  });
  expect(spy).toHaveBeenCalledTimes(1);
  expect((await shopping.list()).map(shopping_label)).toEqual(["1 can chickpeas", "50 g feta"]);

  await act(async () => tree?.unmount());
  await act(async () => {
    tree = create(createElement(Harness));
  });
  shopping.add_missing = vi.fn().mockRejectedValueOnce(new Error("Your shopping list is full."));
  await open_choices();
  await toggle("1 can chickpeas");
  await press("Add 1 ingredient");
  expect(text()).toContain("Your shopping list is full.");
  expect(tree!.root.findByProps({ label: "Add 1 ingredient" })).toBeDefined();
  shopping.add_missing = real;
  await press("Add 1 ingredient");
  expect(text()).toContain("Already on your shopping list, so not added again: chickpeas.");
});

// Personal copies (2026-12-05): any recipe can be copied to edit, free; the person's own recipe says it's theirs,
// that its labels come from their ingredients, and has no catalog versions or report.
it("opens a personal copy of the recipe on screen in the editor", async () => {
  const { editing_session } = await import("../src/recipes/editorSession");
  await act(async () => {
    tree = create(createElement(Harness));
  });
  await press("Make your own copy");
  expect(mocks.push).toHaveBeenCalledWith("/edit-recipe");
  expect(editing_session()).toMatchObject({ mode: "copy", kind: "meal", original: base });
});

it("shows a personal recipe as the person's own, with Edit recipe and no catalog versions", async () => {
  const { editing_session } = await import("../src/recipes/editorSession");
  function Personal() {
    const [current] = useState<CurrentRecipe>({
      status: "ready",
      recipe: { ...base, title: "My Chickpea salad" },
      kind: "meal",
      guesses: [],
      selected: 0,
      image: { status: "unavailable", url: null },
      localPhoto: null,
      savedId: "s1",
      personal: { origin: "copy", source_title: "Chickpea salad", edited: true },
    });
    const [recipe_requests] = useState(create_recipe_requests);
    const value = {
      recipe_requests,
      current,
      set_current: vi.fn(),
      api: { allowance: mocks.allowance },
      saved: { list: async () => [] },
      shopping,
      pantry,
    };
    return createElement(TestProvider, { value }, createElement(RecipeScreen));
  }
  await act(async () => {
    tree = create(createElement(Personal));
  });
  const shown = JSON.stringify(tree!.toJSON());
  expect(shown).toContain("Your recipe · Meal");
  expect(shown).toContain("Your own copy of Chickpea salad.");
  expect(shown).toContain("haven't been checked by Relish");
  expect(shown).not.toContain("Recipe versions");
  expect(shown).not.toContain("Add meat or seafood");
  await press("Edit recipe");
  expect(editing_session()).toMatchObject({ mode: "edit", saved_id: "s1", personal: { origin: "copy", edited: true } });
});
