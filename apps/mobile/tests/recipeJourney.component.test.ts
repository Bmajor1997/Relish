import { create_recipe_requests } from "../src/recipes/recipeRequests";
import { createRequire } from "node:module";
import { createElement, useEffect, useState, type ComponentType, type ReactNode, type ReactElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import RecipeScreen from "../src/app/recipe";
import { AppProvider, type CurrentRecipe } from "../src/AppContext";
import { create_shopping_list, shopping_label } from "../src/planner/shoppingList";
import type { Recipe } from "../src/recipes/types";

type Instance = {
  props: Record<string, unknown>;
  findByProps: (props: Record<string, unknown>) => Instance;
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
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
  photos_left: null as number | null | undefined,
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
vi.mock("@expo/vector-icons/MaterialCommunityIcons", () => ({ default: "Icon" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("react-native", () => ({
  AccessibilityInfo: { isScreenReaderEnabled: mocks.screen_reader, sendAccessibilityEvent: mocks.focus },
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Image: "Image",
  TextInput: "TextInput",
  ActivityIndicator: "Spinner",
  Alert: { alert: vi.fn() },
  Share: { share: vi.fn() },
  Platform: { OS: "android" },
  StyleSheet: { create: (value: unknown) => value, absoluteFill: {}, hairlineWidth: 1 },
  useWindowDimensions: () => ({ width: 400, height: 800 }),
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/camera/CameraProvider", () => ({ useCamera: () => ({ photosLeft: mocks.photos_left }) }));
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
// The version chips live in the "Make it" row (testID make-it-<version>), and "Show the regular recipe" in the banner
// under the title, in place of the old "Recipe versions" chips and "Back to original recipe" button.
const MAKE_IT: Record<string, string> = {
  vegetarian: "make-it-vegetarian",
  vegan: "make-it-vegan",
  "non-alcoholic": "make-it-non-alcoholic",
  "low-carb": "make-it-low-carb",
  "dairy-free": "make-it-dairy-free",
  "gluten-free": "make-it-gluten-free",
  "nut-free": "make-it-nut-free",
  "Add meat or seafood": "make-it-non-vegetarian",
  "Add dairy or eggs": "make-it-non-vegan",
};
function control(label: string) {
  if (MAKE_IT[label]) return tree!.root.findByProps({ testID: MAKE_IT[label] });
  if (label === "Back to original recipe")
    return tree!.root.findAll((i) => i.props.accessibilityLabel === "Show the regular recipe" && typeof i.props.onPress === "function")[0];
  return tree!.root.findByProps({ label });
}
async function press(label: string) {
  await act(async () => {
    await (control(label).props.onPress as () => Promise<void>)();
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.photos_left = null;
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
  mocks.photos_left = undefined;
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

it("adds only ingredients missing from Pantry at the selected servings and never doubles them", async () => {
  pantry.list.mockResolvedValue([{ name: "chickpeas" }]);
  await act(async () => {
    tree = create(createElement(Harness));
  });
  await press("More servings");
  await press("Add missing to shopping list");
  expect((await shopping.list()).map(shopping_label)).toEqual(["75 g feta"]);
  expect(JSON.stringify(tree!.toJSON())).toContain("Added 1 ingredient to your shopping list.");
  await press("More servings");
  await press("Add missing to shopping list");
  expect((await shopping.list()).map(shopping_label)).toEqual(["75 g feta"]);
  expect(JSON.stringify(tree!.toJSON())).toContain(
    "These ingredients are already on your shopping list. Check the amounts for your servings.",
  );
});

it("lets free users add recipe ingredients while leaving pantry-aware shopping for Premium", async () => {
  mocks.photos_left = 3;
  mocks.allowance.mockResolvedValue({ premium: false });
  pantry.list.mockResolvedValue([{ name: "chickpeas" }]);
  await act(async () => {
    tree = create(createElement(Harness));
  });
  await press("Add ingredients to shopping list");
  expect(mocks.push).not.toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "planner" } });
  expect(pantry.list).not.toHaveBeenCalled();
  expect((await shopping.list()).map(shopping_label)).toEqual(["1 can chickpeas", "50 g feta"]);
});

it("leaves the shopping list alone when Pantry covers the recipe", async () => {
  pantry.list.mockResolvedValue([{ name: "chickpeas" }, { name: "feta" }]);
  await act(async () => {
    tree = create(createElement(Harness));
  });
  await press("Add missing to shopping list");
  expect(await shopping.list()).toEqual([]);
  expect(JSON.stringify(tree!.toJSON())).toContain("All shopping ingredients match your Pantry. Check that you have enough.");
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

it("preserves the list if Pantry storage can't be read and lets the shopper retry", async () => {
  pantry.list.mockRejectedValueOnce(new Error("Couldn't read Pantry"));
  await act(async () => {
    tree = create(createElement(Harness));
  });
  await press("Add missing to shopping list");
  expect(await shopping.list()).toEqual([]);
  expect(JSON.stringify(tree!.toJSON())).toContain("Couldn't read Pantry");
  await press("Add missing to shopping list");
  expect((await shopping.list()).map(shopping_label)).toEqual(["1 can chickpeas", "50 g feta"]);
});

it("asks users to check quantities when it adds some ingredients and keeps other amounts already on the list", async () => {
  pantry.list.mockResolvedValueOnce([{ name: "chickpeas" }]).mockResolvedValueOnce([]);
  await act(async () => {
    tree = create(createElement(Harness));
  });
  await press("Add missing to shopping list");
  await press("More servings");
  await press("Add missing to shopping list");
  expect((await shopping.list()).map(shopping_label)).toEqual(["50 g feta", "1 1/2 cans chickpeas"]);
  const text = JSON.stringify(tree!.toJSON());
  expect(text).toContain("Added 1 ingredient to your shopping list.");
  expect(text).toContain("Some ingredients were already on your shopping list. Check their amounts for your servings.");
});
